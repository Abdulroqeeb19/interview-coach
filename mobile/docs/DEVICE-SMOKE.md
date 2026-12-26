# Android device smoke checklist

Use this checklist on a real phone. The app cannot be checked in an emulator
alone, because other-app audio capture and vendor behavior need a real device.

Record for each step: **Pass**, **Fail**, or **Blocked**, with the phone model,
Android version, and the exact message.

## 0. Before you start

- Phone with Android 10+ (API 29+). Android 13+ to check the notification
  permission. Android 14+ to check the playback capture start order.
- The APK installed: `adb install -r app-release.apk` (bundled JS, no Metro
  needed) or a debug APK with Metro running.
- A Deepgram API key with credit and a Groq API key with credit.
- Sound that can play speech: a video or music app, or a meeting app on speaker.
- The start-order fix and the new screens have passed the build, unit tests and
  CI, but they have not been run on a phone yet.

## 1. Settings and secure storage

1. Open the app and go to **Settings**.
2. Paste the Deepgram key, the Groq key, and a short CV text. Tap **Save settings**.
3. Expect **Saved.** Close the app fully and open it again.
4. Expect the keys (masked) and CV text to be there. The header shows the trial
   line, for example `Trial: 14 days left`.
5. Add one custom practice question and save. Expect it in the Practice list.

Result: ____

## 2. Coach mode (microphone)

1. Go to **Coach**, keep **Microphone (your voice)** selected, and tap
   **Start listening**. Allow the microphone and notification permissions.
2. Speak a question, for example "Tell me about a project you are proud of."
3. Expect state `listening`, a level reading, and transcript lines.
4. Expect three answer bullets from Groq after a question-shaped line. The
   bullets arrive together, not word by word.
5. Tap **Answer now**. Expect a new answer for the latest line.
6. Tap **Preview an answer**. Expect an answer to the built-in sample question.
7. While listening, stop touching the phone and wait past the screen timeout.
   Expect the screen to stay on. Tap **Stop**. Expect state `stopped`. After Stop
   the screen may sleep as usual.

Result: ____

## 3. Other-app audio (AudioPlaybackCapture)

1. Start playing speech in another app (video or music) through the phone
   speaker. Do not use a phone call: Android blocks phone call audio.
2. Return to the app and tap **Other-app audio (Android 10+)**.
3. Tap **Start listening** and accept the system screen-capture consent dialog.
4. Expect a state and a level reading. **Pass** means the level rises above
   -55 dBFS and transcript lines match the other app's audio.
5. Tap **Stop**. Then test a second app, for example a meeting app on speaker.
   Record which app worked and which did not.

Result: ____

If the level stays at -100 dBFS or the state shows an error, capture is blocked
for that app or device. Record the message. For a meeting on the phone, put it
on speaker and switch to **Microphone (your voice)**.

### Android 14+ watch items for this step

On Android 14+ watch for these:

1. After you accept consent, the **Interview Coach** notification must appear
   before capture starts. The app waits for that service start.
2. Expect state `listening` and a level reading. **Pass** means no error and the
   level rises above -55 dBFS.
3. The app waits up to 5 seconds for the service. If the state shows
   `The capture service did not start.` after about 5 seconds, the service did
   not call `startForeground` in time, or `startForeground` failed. Record the
   message.
4. If the state shows `Playback capture was blocked: ...` or
   `Playback capture failed: ...`, record the full message. On Android 14+ this
   can be a `SecurityException` from the mediaProjection service type or the
   consent result.
5. While capture runs, press Home, then run
   `adb logcat | grep -iE "MediaProjection|SecurityException|interviewcoachprobe"`
   and check for errors about mediaProjection or the foreground service.
6. If the notification does not show in the shade, allow notifications for the
   app and try again. Record if the service still starts without the
   notification.
7. Tap **Stop**, then confirm the **Interview Coach** service notification goes
   away, the screen can sleep again, and no error stays on screen.

Result (Android 14+ start order): ____

## 4. Consent denied

1. In **Coach** with **Other-app audio** selected, tap **Start listening**, then
   decline or close the consent dialog.
2. Expect an error that says the user declined. The app must not crash.
3. Check that no **Interview Coach** notification is left behind.

Result: ____

## 5. Practice

1. Go to **Practice** and pick a question, or type your own.
2. Tap **Record answer**. Allow the microphone permission if asked. Speak for
   20 to 30 seconds, then tap **Stop and score**.
3. While recording, the timer counts up and says `(over the 2-minute target)`
   after 2:00, and the screen stays on past the screen timeout.
4. Expect a transcript, then four scores (Clarity, Structure, Evidence, Brevity),
   one change to make, and a follow-up question.
5. Tap **Practice this follow-up**. Expect the follow-up as the new question and
   the screen reset.
6. Record an answer with silence or no speech. Expect a clear "No speech" or
   "Nothing recorded" error, not invented scores.

Result: ____

## 6. History

1. Go to **History**. Expect the saved sessions newest first, with scores, the
   improvement, the follow-up, the answer and the length.
2. Tap **Delete** on one session. Expect it to go away.
3. Tap **Clear all**. Expect an empty list.
4. Close and open the app. Expect the cleared list to stay empty.

Result: ____

## 7. License and trial

1. Open **License**. Expect `Trial: N days left` on a new install.
2. Paste a bad key such as `IC1.bad.bad` and tap **Activate license**. Expect
   `That license key is not valid or has expired.` and no crash.
3. If you have a real key, paste it and activate. Expect `Licensed: ...` in the
   header and the license card.
4. Expiry gate: with the phone clock set past the trial end (no key), expect the
   trial ended message and disabled answer/practice with an **Open License**
   button. Do not change a shared phone's clock for long.

Result: ____

## 8. Cleanup

1. Check the notification shade: no leftover "Interview Coach" notification after
   Stop.
2. Check the app does not show the key, transcript, or audio in logcat:
   `adb logcat | grep -i interviewcoachprobe` should show no key or transcript text.
3. Open **Settings** and replace the CV with a short text, then check the app
   still starts and loads settings after a force stop.

Result: ____
