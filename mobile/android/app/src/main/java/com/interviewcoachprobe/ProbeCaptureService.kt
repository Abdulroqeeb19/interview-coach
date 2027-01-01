package com.interviewcoachprobe

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Minimal foreground service with the mediaProjection type. Android 14+ needs one
 * before an app uses a MediaProjection consent result for audio playback capture.
 * Phase 0 probe only; the full app has its own listening service.
 */
class ProbeCaptureService : Service() {
  companion object {
    // Main thread only. Called after startForeground so the module can safely call
    // getMediaProjection with the consent result (Android 14+ requirement).
    var onForegroundStarted: (() -> Unit)? = null
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val channelId = "audio_capture"
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = getSystemService(NotificationManager::class.java)
        // Older builds used the probe_capture id. Delete it so no stale channel stays in Settings.
        manager.deleteNotificationChannel("probe_capture")
        if (manager.getNotificationChannel(channelId) == null) {
          manager.createNotificationChannel(
            NotificationChannel(channelId, "Interview Coach", NotificationManager.IMPORTANCE_LOW),
          )
        }
      }
      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(this, channelId)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(this)
      }
      val notification = builder
        .setContentTitle("Interview Coach")
        .setContentText("Capturing other-app audio while listening")
        .setSmallIcon(android.R.drawable.ic_btn_speak_now)
        .setOngoing(true)
        .build()
      try {
        startForeground(4301, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
      } catch (e: Exception) {
        // Do not signal readiness; the module reports the timeout error.
        stopSelf()
        return START_NOT_STICKY
      }
      val ready = onForegroundStarted
      onForegroundStarted = null
      ready?.invoke()
    }
    return START_NOT_STICKY
  }
}
