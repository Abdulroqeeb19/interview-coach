package com.interviewcoachprobe

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.ArrayDeque
import java.util.concurrent.TimeUnit
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sqrt
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONObject

/**
 * Phase 0 audio probe. Records PCM 16 kHz mono with AudioRecord and streams it straight
 * to Deepgram from Kotlin. Audio never crosses the JS bridge; JS only gets state,
 * transcript and level events.
 *
 * Sources:
 *  - "mic": the phone microphone.
 *  - "playback": AudioPlaybackCapture (Android 10+) after the user accepts the
 *    MediaProjection consent dialog. Call audio (USAGE_VOICE_COMMUNICATION) is never
 *    requested; Android blocks it.
 */
class AudioProbeModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  private val sampleRate = 16_000
  private val chunkBytes = 3_200 // 100 ms of 16 kHz mono PCM 16-bit
  private val maxQueuedChunks = 300 // 30 s pre-open buffer
  private val requestCode = 4301

  private val client = OkHttpClient.Builder().pingInterval(20, TimeUnit.SECONDS).build()
  private val lock = Any()
  private val queue = ArrayDeque<ByteArray>()

  private var socket: WebSocket? = null
  @Volatile private var socketOpen = false
  @Volatile private var running = false
  private var recorder: AudioRecord? = null
  private var captureThread: Thread? = null
  private var projection: MediaProjection? = null
  private var source: String = ""
  private var pendingPlayback: Promise? = null
  private var pendingUrl: String = ""
  private var pendingKey: String = ""
  private var pendingResultCode = 0
  private var pendingResultData: Intent? = null
  private val mainHandler = Handler(Looper.getMainLooper())
  private var readyTimeout: Runnable? = null

  // Level window (emits about twice a second).
  private var sumSquares = 0.0
  private var sampleCount = 0L
  private var levelWindowStart = 0L

  init {
    reactContext.addActivityEventListener(this)
  }

  override fun getName(): String = "AudioProbe"

  @ReactMethod
  fun addListener(eventName: String) {
    // Required by NativeEventEmitter. No-op.
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required by NativeEventEmitter. No-op.
  }

  @ReactMethod
  fun startMic(url: String, apiKey: String, promise: Promise) {
    if (!hasMicPermission()) {
      emitState("mic", "error", "RECORD_AUDIO permission was not granted.")
      promise.reject("no-permission", "RECORD_AUDIO permission was not granted.")
      return
    }
    stopInternal("mic")
    source = "mic"
    try {
      val rec = buildMicRecorder()
      if (rec == null) {
        emitState("mic", "error", "The microphone did not start on this device.")
        promise.reject("mic-failed", "The microphone did not start on this device.")
        return
      }
      rec.startRecording()
      if (rec.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
        rec.release()
        emitState("mic", "error", "The microphone did not start recording.")
        promise.reject("mic-failed", "The microphone did not start recording.")
        return
      }
      setKeepScreenOn(true)
      openSocket(url, apiKey, "mic")
      recorder = rec
      running = true
      startCaptureThread(rec)
      promise.resolve(true)
    } catch (e: SecurityException) {
      emitState("mic", "error", "Microphone access was blocked: ${e.message ?: "SecurityException"}")
      promise.reject("mic-failed", e.message, e)
    } catch (e: Exception) {
      emitState("mic", "error", "Microphone failed: ${e.message ?: "unknown error"}")
      promise.reject("mic-failed", e.message, e)
    }
  }

  @ReactMethod
  fun startPlayback(url: String, apiKey: String, promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      emitState("playback", "error", "Other-app audio capture needs Android 10 or newer.")
      promise.reject("unsupported", "Other-app audio capture needs Android 10 or newer.")
      return
    }
    if (!hasMicPermission()) {
      emitState("playback", "error", "RECORD_AUDIO permission was not granted.")
      promise.reject("no-permission", "RECORD_AUDIO permission was not granted.")
      return
    }
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      emitState("playback", "error", "The app screen is not in front, so consent cannot be shown.")
      promise.reject("no-activity", "The app screen is not in front, so consent cannot be shown.")
      return
    }
    stopInternal("playback")
    source = "playback"
    pendingUrl = url
    pendingKey = apiKey
    pendingPlayback?.reject("cancelled", "Replaced by a new request.")
    pendingPlayback = promise
    emitState("playback", "connecting", "Waiting for screen-capture consent.")
    try {
      val manager = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      activity.startActivityForResult(manager.createScreenCaptureIntent(), requestCode)
    } catch (e: Exception) {
      pendingPlayback = null
      emitState("playback", "error", "Could not open the consent dialog: ${e.message ?: "unknown error"}")
      promise.reject("consent-failed", e.message, e)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    stopInternal(source)
    emitState(if (source == "playback") "playback" else "mic", "stopped")
    promise.resolve(true)
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != this.requestCode) return
    val promise = pendingPlayback
    pendingPlayback = null
    if (resultCode != Activity.RESULT_OK || data == null) {
      source = ""
      emitState("playback", "error", "The user declined the capture consent dialog.")
      promise?.reject("consent-denied", "The user declined the capture consent dialog.")
      return
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      promise?.reject("unsupported", "Other-app audio capture needs Android 10 or newer.")
      return
    }
    pendingResultCode = resultCode
    pendingResultData = data
    // Android 14+ requires the mediaProjection foreground service to be running
    // before getMediaProjection is called. Wait until the service has called
    // startForeground, then call getMediaProjection from continuePlaybackStart().
    ProbeCaptureService.onForegroundStarted = { continuePlaybackStart() }
    val context = reactApplicationContext
    try {
      ContextCompat.startForegroundService(context, Intent(context, ProbeCaptureService::class.java))
      scheduleServiceTimeout()
    } catch (e: Exception) {
      clearPendingServiceWait()
      pendingResultData = null
      pendingPlayback = null
      emitState("playback", "error", "Could not start the capture service: ${e.message ?: "unknown error"}")
      promise?.reject("capture-failed", e.message, e)
    }
  }

  private fun scheduleServiceTimeout() {
    readyTimeout?.let { mainHandler.removeCallbacks(it) }
    val timeout = Runnable {
      readyTimeout = null
      ProbeCaptureService.onForegroundStarted = null
      pendingResultData = null
      val promise = pendingPlayback
      pendingPlayback = null
      cleanupAfterFailure()
      emitState("playback", "error", "The capture service did not start.")
      promise?.reject("capture-failed", "The capture service did not start.")
    }
    readyTimeout = timeout
    mainHandler.postDelayed(timeout, 5000)
  }

  private fun clearPendingServiceWait() {
    ProbeCaptureService.onForegroundStarted = null
    readyTimeout?.let { mainHandler.removeCallbacks(it) }
    readyTimeout = null
  }

  private fun continuePlaybackStart() {
    val promise = pendingPlayback
    val data = pendingResultData
    val code = pendingResultCode
    clearPendingServiceWait()
    pendingPlayback = null
    pendingResultData = null
    pendingResultCode = 0
    if (promise == null || data == null) return
    try {
      val manager = reactApplicationContext.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      val mp = manager.getMediaProjection(code, data)
        ?: throw IllegalStateException("MediaProjection was not created.")
      projection = mp
      mp.registerCallback(object : MediaProjection.Callback() {
        override fun onStop() {
          if (source == "playback") {
            stopInternal("playback")
            emitState("playback", "stopped", "Screen capture was stopped by the system.")
          }
        }
      }, Handler(Looper.getMainLooper()))

      // Media and game usage only. Voice communication (calls) is excluded by Android.
      val config = AudioPlaybackCaptureConfiguration.Builder(mp)
        .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
        .addMatchingUsage(AudioAttributes.USAGE_GAME)
        .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
        .build()
      val format = AudioFormat.Builder()
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(sampleRate)
        .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
        .build()
      val minBuffer = AudioRecord.getMinBufferSize(
        sampleRate,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
      )
      val bufferBytes = max(minBuffer * 2, chunkBytes * 4)
      val rec = AudioRecord.Builder()
        .setAudioFormat(format)
        .setBufferSizeInBytes(bufferBytes)
        .setAudioPlaybackCaptureConfig(config)
        .build()
      if (rec.state != AudioRecord.STATE_INITIALIZED) {
        rec.release()
        cleanupAfterFailure()
        emitState("playback", "error", "Playback capture did not start. Another app or this device blocked it.")
        promise.reject("capture-failed", "Playback capture did not start. Another app or this device blocked it.")
        return
      }
      rec.startRecording()
      setKeepScreenOn(true)
      openSocket(pendingUrl, pendingKey, "playback")
      recorder = rec
      running = true
      startCaptureThread(rec)
      source = "playback"
      pendingKey = ""
      pendingUrl = ""
      promise.resolve(true)
    } catch (e: SecurityException) {
      cleanupAfterFailure()
      emitState("playback", "error", "Playback capture was blocked: ${e.message ?: "SecurityException"}")
      promise.reject("capture-blocked", e.message, e)
    } catch (e: Exception) {
      cleanupAfterFailure()
      emitState("playback", "error", "Playback capture failed: ${e.message ?: "unknown error"}")
      promise.reject("capture-failed", e.message, e)
    }
  }

  override fun onNewIntent(intent: Intent) {
    // Not needed for the probe.
  }

  private fun hasMicPermission(): Boolean =
    ContextCompat.checkSelfPermission(reactApplicationContext, android.Manifest.permission.RECORD_AUDIO) ==
      PackageManager.PERMISSION_GRANTED

  private fun buildMicRecorder(): AudioRecord? {
    val format = AudioFormat.Builder()
      .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
      .setSampleRate(sampleRate)
      .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
      .build()
    val minBuffer = AudioRecord.getMinBufferSize(
      sampleRate,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT,
    )
    val rec = AudioRecord.Builder()
      .setAudioSource(MediaRecorder.AudioSource.MIC)
      .setAudioFormat(format)
      .setBufferSizeInBytes(max(minBuffer * 2, chunkBytes * 4))
      .build()
    if (rec.state != AudioRecord.STATE_INITIALIZED) {
      rec.release()
      return null
    }
    return rec
  }

  private fun openSocket(url: String, apiKey: String, sourceName: String) {
    synchronized(lock) {
      queue.clear()
      socketOpen = false
      levelWindowStart = System.currentTimeMillis()
      sumSquares = 0.0
      sampleCount = 0
    }
    emitState(sourceName, "connecting")
    val request = Request.Builder()
      .url(url)
      .header("Authorization", "Token $apiKey")
      .build()
    val ws = client.newWebSocket(request, object : WebSocketListener() {
      override fun onOpen(webSocket: WebSocket, response: Response) {
        socketOpen = true
        val pending = synchronized(lock) {
          val copy = queue.toList()
          queue.clear()
          copy
        }
        for (chunk in pending) webSocket.send(ByteString.of(*chunk))
        emitState(sourceName, "listening")
      }

      override fun onMessage(webSocket: WebSocket, text: String) {
        handleMessage(text, sourceName)
      }

      override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
        if (socket !== webSocket) return
        socketOpen = false
        if (running) {
          // Stop the microphone or playback capture too. A dead socket must not leave
          // the recorder running and queuing audio.
          stopInternal(sourceName)
          emitState(sourceName, "error", "Deepgram connection failed: ${t.message ?: "network error"}")
        }
      }

      override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
        if (socket !== webSocket) return
        socketOpen = false
        if (running) {
          stopInternal(sourceName)
          emitState(sourceName, "stopped", "Deepgram closed the connection ($code).")
        }
      }
    })
    socket = ws
  }

  private fun handleMessage(raw: String, sourceName: String) {
    val message = try {
      JSONObject(raw)
    } catch (e: Exception) {
      return
    }
    when (message.optString("type")) {
      "Results" -> {
        val alternatives = message.optJSONObject("channel")?.optJSONArray("alternatives")
        val text = alternatives?.optJSONObject(0)?.optString("transcript")?.trim().orEmpty()
        if (text.isNotEmpty()) {
          emitTranscript(sourceName, text, message.optBoolean("is_final", false))
        }
      }
      "Error" -> {
        val description = message.optString("description").ifEmpty { "Deepgram reported an error." }
        emitState(sourceName, "error", description)
      }
    }
  }

  private fun startCaptureThread(rec: AudioRecord) {
    val thread = Thread {
      val buffer = ByteArray(chunkBytes)
      while (running) {
        val read = try {
          rec.read(buffer, 0, buffer.size)
        } catch (e: Exception) {
          break
        }
        if (read <= 0) {
          if (read < 0) break
          continue
        }
        val chunk = buffer.copyOf(read)
        measureLevel(chunk)
        val ws = socket
        if (ws != null && socketOpen) {
          ws.send(ByteString.of(*chunk))
        } else {
          synchronized(lock) {
            queue.addLast(chunk)
            while (queue.size > maxQueuedChunks) queue.removeFirst()
          }
        }
      }
    }
    thread.name = "AudioProbeCapture"
    captureThread = thread
    thread.start()
  }

  private fun measureLevel(chunk: ByteArray) {
    var i = 0
    while (i + 1 < chunk.size) {
      val sample = ((chunk[i].toInt() and 0xFF) or (chunk[i + 1].toInt() shl 8)).toShort() / 32768.0
      sumSquares += sample * sample
      sampleCount += 1
      i += 2
    }
    val now = System.currentTimeMillis()
    if (now - levelWindowStart >= 500) {
      val rms = if (sampleCount > 0) sqrt(sumSquares / sampleCount) else 0.0
      val db = if (sampleCount > 0) max(-100.0, 20.0 * log10(rms)) else -100.0
      sumSquares = 0.0
      sampleCount = 0
      levelWindowStart = now
      emitLevel(if (source.isEmpty()) "mic" else source, db)
    }
  }

  private fun stopInternal(which: String) {
    clearPendingServiceWait()
    pendingResultData = null
    pendingResultCode = 0
    pendingPlayback?.let { promise ->
      try {
        promise.reject("cancelled", "Stopped before capture started.")
      } catch (_: Exception) {
      }
    }
    pendingPlayback = null
    running = false
    socketOpen = false
    val ws = socket
    socket = null
    if (ws != null) {
      try {
        ws.send("{\"type\":\"CloseStream\"}")
      } catch (_: Exception) {
      }
      ws.close(1000, "stop")
    }
    val rec = recorder
    recorder = null
    if (rec != null) {
      try {
        if (rec.recordingState == AudioRecord.RECORDSTATE_RECORDING) rec.stop()
      } catch (_: Exception) {
      }
      rec.release()
    }
    val thread = captureThread
    captureThread = null
    if (thread != null && thread !== Thread.currentThread()) {
      try {
        thread.join(300)
      } catch (_: InterruptedException) {
      }
    }
    val mp = projection
    projection = null
    if (mp != null) {
      try {
        mp.stop()
      } catch (_: Exception) {
      }
    }
    if (which == "playback") {
      try {
        reactApplicationContext.stopService(Intent(reactApplicationContext, ProbeCaptureService::class.java))
      } catch (_: Exception) {
      }
    }
    setKeepScreenOn(false)
    synchronized(lock) { queue.clear() }
  }

  /** Keeps the phone screen on while the app listens or records; cleared on stop. */
  private fun setKeepScreenOn(enabled: Boolean) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread {
      val window = activity.window ?: return@runOnUiThread
      if (enabled) {
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      } else {
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }
  }

  private fun cleanupAfterFailure() {
    stopInternal("playback")
  }

  private fun emitState(sourceName: String, state: String, message: String? = null) {
    val map = Arguments.createMap()
    map.putString("type", "state")
    map.putString("source", sourceName)
    map.putString("state", state)
    if (message != null) map.putString("message", message)
    emit(map)
  }

  private fun emitTranscript(sourceName: String, text: String, final: Boolean) {
    val map = Arguments.createMap()
    map.putString("type", "transcript")
    map.putString("source", sourceName)
    map.putString("text", text)
    map.putBoolean("final", final)
    emit(map)
  }

  private fun emitLevel(sourceName: String, levelDb: Double) {
    val map = Arguments.createMap()
    map.putString("type", "level")
    map.putString("source", sourceName)
    map.putDouble("levelDb", levelDb)
    emit(map)
  }

  private fun emit(map: com.facebook.react.bridge.WritableMap) {
    try {
      reactApplicationContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("AudioProbeEvent", map)
    } catch (_: Exception) {
      // JS is not attached; nothing to report to.
    }
  }

  override fun invalidate() {
    stopInternal(source)
    super.invalidate()
  }
}
