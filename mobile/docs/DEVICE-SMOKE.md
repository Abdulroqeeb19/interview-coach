# Android device smoke checklist

Use this checklist on a real phone. The probe cannot be checked in an emulator
alone, because other-app audio capture and vendor behavior need a real device.

Record for each step: **Pass**, **Fail**, or **Blocked**, with the phone model,
Android version, and the exact message.

## 0. Before you start

- Phone with Android 10+ (Android 13+ to check the notification permission).
- The probe APK installed: `adb install -r app-release.apk` (bundled JS, no Metro
  needed) or a debug APK with Metro running.
- A Deepgram API key with credit.
- Sound that can play speech: a video or music app, or a meeting app on speaker.

## 1. Microphone to transcript

1. Open the app and paste the Deepgram key.
2. Tap **Test microphone**. Allow the microphone permission.
3. Speak one or two sentences. Watch the state line and the transcript.
4. Expect state `listening (microphone)`, the level above -55 dBFS while you speak,
   and final transcript lines that match your words.
5. Tap **Stop**. Expect state `stopped`.

Result: ____

## 2. Other-app audio (AudioPlaybackCapture)

1. Start playing speech in another app (video or music) through the phone speaker.
   Do not use a phone call: Android blocks phone call audio.
2. Return to the probe and tap **Test other-app audio**.
3. Accept the system screen-capture consent dialog.
4. Expect state `listening (other-app audio)` and a level reading.
   **Pass** means the level rises above -55 dBFS and transcript lines match the
   other app's audio.
5. Tap **Stop**. Then test a second app, for example a meeting app on speaker.
   Record which app worked and which did not.

Result: ____

If the level stays at -100 dBFS or the state shows an error, capture is blocked for
that app or device. Record the message.

## 3. Consent denied

1. Tap **Test other-app audio**, then decline or close the consent dialog.
2. Expect an error state that says the user declined. The app must not crash.

Result: ____

## 4. Cleanup

1. Check the notification shade: no leftover "Interview Coach probe" notification
   after Stop.
2. Check the app does not show the key, transcript, or audio in logcat:
   `adb logcat | grep -i interviewcoachprobe` should show no key or transcript text.

Result: ____
