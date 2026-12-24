# Interview Coach: usage guide

How to set the app up, run it in a live call, and get better answers out of it.

## 1. First run (about 10 minutes)

1. Open **Settings** from the tray.
2. Paste a **Deepgram** key and a **Groq** key. Listening needs both; practice needs both.
3. Import **Your CV** — PDF, DOCX, TXT or MD — or paste it. An image-only PDF has no text layer,
   so the app reads its first eight pages with on-device OCR; if OCR finds nothing, paste the text.
4. Fill **Your background** only with what the CV doesn't cover (notice period, location,
   constraints, role preferences). It is fallback context, not a second CV.
5. Press **Test system audio** while a video is playing. It captures 2.5 s and reports the level;
   silence means the wrong playback device or a muted app.
6. Rebind any hotkey that another app already owns. Settings flags conflicts.
7. Run one **Preview an answer** to confirm Groq responds and to see the bullet style.

The 14-day trial starts at first launch. After that, paste a license under **License** — it is
checked offline.

## 2. Default hotkeys

| Keys | Action |
|---|---|
| `Ctrl+Shift+Space` | Show / hide overlay |
| `Ctrl+Shift+L` | Start / stop listening |
| `Ctrl+Shift+Enter` | Answer now (latest transcript line) |
| `Ctrl+Shift+M` | Toggle click-through (on by default) |
| `Ctrl+Shift+X` | Panic hide: hide, stop listening, clear transcript |

## 3. Before every call

- Start the call first, confirm the interviewer's audio comes through **this PC**, then press
  `Ctrl+Shift+L`. The app hears system audio only — never your microphone — so a phone call or
  in-person interviewer is invisible to it.
- Put the overlay on a second display or a screen corner, and confirm click-through is on so it
  doesn't eat clicks. Drag the panel to move it to another screen, or use **Reset position** in
  Settings → Overlay to put it at the top of the screen your mouse is on.
- Verify the panel is absent from the screen share in the meeting app you actually use. The overlay
  and Settings both use OS capture exclusion (Windows `WDA_EXCLUDEFROMCAPTURE`), but a camera, a
  hardware capture card or remote-control software with kernel access can still see them. If the
  panel appears, confirm you are on the current installed build — older installers predate the
  Settings-window protection.
- Set opacity, text size, width and height under Settings → **Overlay** before the call. Keep the
  text large enough to read at a glance and the panel small enough not to cover the interviewer.
- Have the CV open in Settings for a final skim: if a number or project isn't in the CV, the coach
  cannot use it.
- To have the coach already running before the call, turn on **Open at login** under **Startup**. It
  is off by default, starts in the tray with the overlay hidden, and the OS may ask you to approve it
  in its login-items settings. Show the overlay with `Ctrl+Shift+Space` or the tray icon.

## 4. During the call

- Questions are detected automatically after a 900 ms pause; three bullets stream in about 1.5 s, or
  3–4 s when **Research public facts** searches the web. If detection misses, press
  `Ctrl+Shift+Enter` — it uses the latest transcript line, so it still works after the interviewer
  stops talking.
- Treat bullets as **scaffolding, not a script**. Read the first one silently, then answer in your
  own words. Reading verbatim is the fastest way to sound unnatural.
- Behavioral question → answer in STAR: situation, task, action, result. The bullets usually cover
  action and result; you supply the context.
- A newer question replaces an answer still generating, so don't spam **Answer now**.
- If the overlay says **Reconnecting…**, keep talking — audio from the retry window is buffered and
  transcribed after reconnect.
- If someone walks in or you're sharing the wrong window, `Ctrl+Shift+X` hides everything and stops
  listening.

## 5. Making the answers effective

**CV is the ceiling on your own facts.** Write it as a fact bank, not prose:

- One line per achievement: action + scope + tool + number. "Cut checkout failures 40% by adding
  idempotent retries to a four-person payments service" beats "responsible for reliability."
- Include the exact stack, domain and seniority signals you want repeated back.
- Keep it under 6,000 characters — that's the hard cap. Cut duties, keep outcomes.
- Leave **Research public facts** on so the coach can add current, supported company and role detail
  you could not fit in the CV. It will not invent experience you have not written down.
- After any call where the answer felt generic, add the missing fact to the CV. That is the real
  improvement loop.

**Background** should only hold facts the CV lacks. Duplicating the CV wastes context.

**Delivery beats content.** Aim for 60–90 seconds: headline answer in the first sentence, one
example, one result, stop. The model can only give you material; pacing and eye contact are yours.

**Accents, noise and role coverage.** Live and practice use Deepgram Nova-3 with general English plus
a fixed vocabulary boost for AI, virtual-assistant and remote-work tools (Zapier, HubSpot, ChatGPT,
prompt engineering, Paystack, NYSC, and similar). Deepgram publishes no Nigerian-English locale, so
this improves recognition of accented speech and jargon but cannot remove an accent. There is no
client-side noise filter on purpose: Deepgram's guidance says suppression clips quiet and accented
speech, and Nova-3 already handles noisy, far-field calls. If a question is misheard, press
`Ctrl+Shift+Enter` and answer the part you did hear. Practice includes AI, virtual-assistant and
remote-role questions; add company-specific questions under **Practice**.

## 6. Practice loop that actually moves scores

Settings → **Practice**, one question at a time from the built-in sixteen or questions you add:

1. Record a 60–90 second answer and stop.
2. Read the transcript first — it exposes filler and rambling better than the scores do.
3. Read the single improvement, then re-record the same question once. Two takes is enough; more
   becomes memorization.
4. Target 4s. A 5 usually means polished, not necessarily better; the scores are one model's
   opinion, not a hiring prediction.
5. Review older sessions in the history (newest 50, encrypted, local-only) to spot the same weakness
   repeating. Each row shows how long you spoke; the header shows your overall and per-axis averages
   for the newest five sessions with the change from the five before, plus your weakest axis. Delete
   sessions you don't need, or clear all.

Practice is disabled while listening, so a live answer is never overwritten.

## 7. Sync and privacy rules

- **Sync** copies only CV, background, click-through and hotkeys, encrypted with your passphrase.
  Keys and practice history never leave the device.
- The passphrase is not recoverable. Lose it and you delete `interview-coach-sync.json` and start
  again.
- What leaves the machine: system audio → Deepgram while listening; transcript + CV + background →
  Groq when an answer is generated; with research on, public search queries → Exa through Groq;
  practice audio → Deepgram once; practice transcript → Groq once.
- What stays: API keys, CV, background and practice history, encrypted at rest with DPAPI/Keychain.
  Practice audio is never written to disk. Practice questions you add are plain settings on this PC
  and are not synced.
- Don't paste confidential employer material into the CV or background — it will be sent to Groq.

## 8. Limits and don'ts

- It cannot hear a phone call, an in-person interviewer, or audio from another device.
- It won't invent experience. If the CV lacks a fact, you get a framework answer — correct
  behaviour, weaker output.
- Unsigned Windows build → SmartScreen warning. Unsigned macOS DMG → Gatekeeper blocks it until
  Apple credentials are added.
- macOS has not been run on real hardware yet: capture, permissions and the mic prompt are
  unverified.
- Check your employer's and interviewer's rules before using live assistance; using it where it's
  prohibited is on you.

## 9. Quick fixes

| Symptom | Fix |
|---|---|
| "Windows could not open system audio" | Correct default playback device, disable audio enhancements, retest |
| Audio test says no audio | Play something during the test; check the volume mixer isn't muting the app |
| Deepgram 401 | Fresh key with credit |
| Groq rejected / rate limited | Check key or wait and press Answer now; listening keeps running |
| Answers ignore your experience | CV missing the fact, or both CV and background empty |
| Answers miss a recent company fact | Research public facts off, or little public coverage |
| Practice: no speech | Mic connected and allowed, then re-record |
| CV import: no text | OCR found nothing; paste the text |
| CV import: "OCR failed: the native canvas library is missing from this build" | That installer was cross-built without the Windows canvas binary; use an installer built on Windows, or paste the text |
| Overlay appears in a screen share | Use the current installed build and verify in the actual meeting app; a camera, capture card or remote control can still see it |
| Overlay text too small or large | Settings → Overlay sliders |
| Trial ended | Paste a license; the check is offline |
| Reporting a bug | Settings → Support → Copy diagnostics (no keys or personal text) |

## Related docs

- [README.md](README.md) — build, features, troubleshooting.
- [RISKS.md](RISKS.md) — full risk register and status.
- [SKIPPED.md](SKIPPED.md) — what shipped, what is deferred.
- [LICENSING.md](LICENSING.md) — issuing, selling and activating license keys.
