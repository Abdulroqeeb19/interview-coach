# Windows packaged smoke checklist

Run these checks on the **installed** Windows build before a release. They cover CV import
(including an image-only PDF), reconnect and the zero-pixel capture test.

The `SMOKE_*` environment hooks in `src/main/index.ts` work only in development builds: `smoke()`
returns nothing when `app.isPackaged` is true. The installed app ignores them, so do every step below
by hand.

## Before you start

- A Windows 10 or 11 x64 machine with Node and npm.
- Build on that machine: `npm ci`, then `npm run package`. The `afterPack` hook
  `scripts/check-canvas.cjs` stops the build if the packaged app has no `skia.win32-x64-msvc.node`.
  Do not ship an installer that skipped this check.
- The installer is in `release/`. It is unsigned, so SmartScreen warns: **More info** → **Run anyway**.
- Keys in Settings: Deepgram and Groq.
- Speakers or headphones that can play speech, and a way to turn the network off (Airplane mode).
- Two CV files: a normal text PDF or DOCX, and an image-only PDF. To make an image-only PDF, take a
  screenshot of a text CV, put the picture in a one-page document and print it to
  **Microsoft Print to PDF**. Check that you cannot select text in it.

## 1. Install and start

1. Run the installer and start **Interview Coach**.
2. Expect the overlay and the tray icon. Open **Settings** from the tray.
3. Check that `resources\tesseract\eng.traineddata.gz` sits in the folder with
   `Interview Coach.exe` (the OCR language data).

## 2. CV import

**A. Text CV**

1. Settings → **Your CV** → **Import CV**, then pick the text PDF or DOCX.
2. Expect the notice `Imported <file name>. Review and save.` and the text box filled with the CV
   text.

**B. Image-only PDF (OCR)**

1. Import the image-only PDF.
2. Expect `Imported <file name>. Review and save.` after a few seconds and the text box filled with
   the words from the CV. Read the text to check it is correct enough to edit.
3. Expect no message about the canvas library and no request to paste the text.
4. Check that `%APPDATA%\interview-coach\ocr` was created (OCR data is copied there on first use).
5. Click **Save**. Close Settings, open it again, and check the CV is still shown.

**C. Failure path**

1. Import an image-only PDF with nothing readable in it (for example a photo of a blank page).
2. Expect `No text was found in that file, even with OCR; paste the text instead.`
3. On an older installer built on Linux or macOS, the same import shows `OCR failed: the native
   canvas library is missing from this build. Paste the text instead.` That installer is bad. Use
   one built on Windows.

## 3. Reconnect

1. Play speech through the speakers (a video or a second device playing a call).
2. Press `Ctrl+Shift+L` (or Settings → **Start listening**).
3. Expect transcript lines to appear in the overlay.
4. Turn **Airplane mode** on for about 3 seconds, then turn it off.
5. Expect the overlay to show `Reconnecting…` and the app to keep capturing.
6. Wait for the network to return. Expect new speech to show as transcript lines again. Speech from
   the gap is transcribed after the socket reopens, in order.
7. **Bounded error:** turn Airplane mode on again and keep it on for about 15–20 seconds. The app
   retries three times (1 s, 2 s, 4 s). After that, expect `Reconnecting…` to stop and Settings to
   show an error with the hint `Check your internet connection, then start again.`
8. Turn Airplane mode off and press **Start listening**. Expect listening to work again.

## 4. Zero-pixel capture (A/B)

The overlay and the Settings window use Windows `WDA_EXCLUDEFROMCAPTURE`
(`setContentProtection(true)`). A screen capture must show no pixels from either window.

**A/B test**

1. Put a static window on screen, for example Notepad with a few lines and no clock.
2. Press `Ctrl+Shift+Space` to hide the overlay. Take a full-screen capture with Snipping Tool (or
   with the meeting app you use). Save it as **A**.
3. Press `Ctrl+Shift+Space` to show the overlay. Move it over the same part of Notepad. Take the
   same capture again. Save it as **B**.
4. Compare A and B (for example paste both into Paint, or use any pixel-difference tool). Expect
   **zero overlay pixels**: the area under the panel is the same in A and B. If any part of the
   panel shows in B, record which capture tool was used and stop.
5. Open **Settings** and capture again. The Settings window must also be absent from that capture.

**Check in your meeting app**

1. Start a screen share preview in the meeting app you use, with the overlay visible.
2. Expect the panel not to appear in the preview. Some apps re-capture the screen in their own way,
   so check the app itself.

**Known limit:** a camera pointed at the screen, a capture card, a mirror driver or remote-control
software can still see the panel. This test cannot check those.

## Record the result

Note the commit, the installer version, the Windows edition and the date. For each section list
**Pass** or **Fail**, and on a fail add the exact message or the tool that captured the panel.
