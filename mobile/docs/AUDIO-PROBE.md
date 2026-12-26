# Phase 0 audio probe

Goal: find out on a real phone what Android allows before building the full app.

## Questions

1. **Mic to transcript:** can the phone microphone record, stream to Deepgram
   `nova-3` (language `en`, same keyterms as desktop), and show reliable transcript
   lines?
2. **Other-app audio:** does `AudioPlaybackCapture` capture another app's audio
   (video, music, meeting on speaker), or does Android or the app block it?
3. **Phone calls:** known limit. Android blocks capture of phone call audio. The
   probe does not request the voice-communication usage. Confirm that the UI says
   which source is recording.

## How the probe works

- `AudioProbeModule.kt` runs `AudioRecord` at 16 kHz, 16-bit, mono.
- The WebSocket to Deepgram lives in Kotlin (OkHttp). Audio frames go from the
  record loop to the socket. JS only receives events: state, level (dBFS), transcript.
- Deepgram URL (model, language, keyterms, endpointing and VAD settings) is built in
  TS by `src/probe/deepgram-url.ts` from the copied shared `transcription.ts`.
- Playback capture:
  - Runs `MediaProjectionManager.createScreenCaptureIntent()` for consent.
  - Starts a minimal foreground service with type `mediaProjection` (needed on
    Android 14+). The probe waits until the service has called `startForeground`
    before it calls `getMediaProjection` with the consent result.
  - Builds `AudioPlaybackCaptureConfiguration` with `USAGE_MEDIA`, `USAGE_GAME`,
    `USAGE_UNKNOWN`.
  - Builds `AudioRecord` with that config and starts the same stream.
  - Android 10 (API 29) is the minimum for this path.
- If a socket fails, the probe shows the error and stops. There is no reconnect in
  Phase 0. The full app reuses the desktop reconnect rules.

## Known limits

- Phone call audio cannot be captured on Android.
- Apps can opt out of playback capture (`allowAudioPlaybackCapture=false`), and
  some do. Meeting apps often capture voice communication, which is blocked.
- `setContentProtection` has no Android equivalent. This probe has no overlay.
- Phone manufacturer battery settings may stop apps in the background. The probe
  runs in the foreground only.
