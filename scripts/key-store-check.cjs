// Self-check for the encrypted key store: npm run check:keys
// Store only: it never imports the main process, so it cannot change OS login items.
const { app } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  initSettings,
  applyPatch,
  keyFor,
  publicSettings,
  hotkeyConfig,
  savePracticeSession,
  practiceHistory,
  deletePracticeSession,
  clearPracticeHistory,
} = require("../.tmp/main/store.js");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

app
  .whenReady()
  .then(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "interview-coach-store-"));
    const file = path.join(dir, "settings.json");
    initSettings(file);

    await applyPatch({ deepgramKey: "dg-test-secret", groqKey: "gsk-test-secret" });
    const raw = fs.readFileSync(file, "utf8");
    assert(!raw.includes("dg-test-secret"), "Deepgram key written in plaintext");
    assert(!raw.includes("gsk-test-secret"), "Groq key written in plaintext");
    assert((await keyFor("deepgram")) === "dg-test-secret", "Deepgram key did not round-trip");
    assert((await keyFor("groq")) === "gsk-test-secret", "Groq key did not round-trip");
    assert((await publicSettings()).hasDeepgramKey, "Deepgram public flag wrong");
    assert((await publicSettings()).hasGroqKey, "Groq public flag wrong");

    await applyPatch({ deepgramKey: null });
    assert((await keyFor("deepgram")) === "", "Deepgram key was not cleared");
    assert((await keyFor("groq")) === "gsk-test-secret", "Clearing Deepgram broke Groq");

    await applyPatch({ clickThrough: false });
    assert((await publicSettings()).clickThrough === false, "click-through did not persist");
    assert(JSON.parse(fs.readFileSync(file, "utf8")).clickThrough === false, "click-through not on disk");

    assert((await publicSettings()).webResearch === true, "web research is off by default");
    await applyPatch({ webResearch: false });
    assert((await publicSettings()).webResearch === false, "web research did not persist");
    initSettings(file);
    assert((await publicSettings()).webResearch === false, "web research did not survive reload");
    await applyPatch({ webResearch: true });

    await applyPatch({
      customQuestions: ["  Walk me through a migration. ", "Walk me through a migration.", ""],
    });
    assert(
      JSON.stringify((await publicSettings()).customQuestions) ===
        JSON.stringify(["Walk me through a migration."]),
      "custom practice questions did not round-trip",
    );
    initSettings(file);
    assert(
      (await publicSettings()).customQuestions[0] === "Walk me through a migration.",
      "custom practice questions did not survive reload",
    );

    await applyPatch({
      overlayOpacity: 0.8,
      overlayFontSize: 15,
      overlayWidth: 520,
      overlayHeight: 300,
    });
    const overlay = await publicSettings();
    assert(
      overlay.overlayOpacity === 0.8 &&
        overlay.overlayFontSize === 15 &&
        overlay.overlayWidth === 520 &&
        overlay.overlayHeight === 300,
      "overlay settings did not round-trip",
    );
    initSettings(file);
    const reloadedOverlay = await publicSettings();
    assert(
      reloadedOverlay.overlayOpacity === 0.8 &&
        reloadedOverlay.overlayFontSize === 15 &&
        reloadedOverlay.overlayWidth === 520 &&
        reloadedOverlay.overlayHeight === 300,
      "overlay settings did not survive reload",
    );
    await applyPatch({
      overlayOpacity: 2,
      overlayFontSize: 99,
      overlayWidth: 10,
      overlayHeight: 900,
    });
    const clampedOverlay = await publicSettings();
    assert(
      clampedOverlay.overlayOpacity === 1 &&
        clampedOverlay.overlayFontSize === 24 &&
        clampedOverlay.overlayWidth === 240 &&
        clampedOverlay.overlayHeight === 800,
      "overlay settings were not clamped",
    );

    assert((await publicSettings()).openAtLogin === false, "open-at-login is on by default");
    await applyPatch({ openAtLogin: true });
    assert((await publicSettings()).openAtLogin === true, "open-at-login did not persist");
    assert(JSON.parse(fs.readFileSync(file, "utf8")).openAtLogin === true, "open-at-login not on disk");
    initSettings(file);
    assert((await publicSettings()).openAtLogin === true, "open-at-login did not survive reload");
    let rejectedLogin = false;
    try {
      await applyPatch({ openAtLogin: "yes" });
    } catch {
      rejectedLogin = true;
    }
    assert(rejectedLogin, "invalid open-at-login was accepted");
    await applyPatch({ openAtLogin: false });
    assert(
      JSON.parse(fs.readFileSync(file, "utf8")).openAtLogin === false,
      "open-at-login was not cleared",
    );

    await applyPatch({ hotkeys: { listen: "shift+ctrl+k" } });
    assert(hotkeyConfig().listen === "Control+Shift+K", "hotkey did not normalize");
    assert(hotkeyConfig().toggle === "Control+Shift+Space", "default hotkey changed");
    assert(JSON.parse(fs.readFileSync(file, "utf8")).hotkeys.listen === "Control+Shift+K", "hotkey not on disk");

    let rejected = false;
    try {
      await applyPatch({ hotkeys: { listen: "not-a-shortcut" } });
    } catch {
      rejected = true;
    }
    assert(rejected, "invalid hotkey was accepted");
    rejected = false;
    try {
      await applyPatch({ hotkeys: { listen: "Control+Shift+Space" } });
    } catch {
      rejected = true;
    }
    assert(rejected, "duplicate hotkey was accepted");

    await applyPatch({ hotkeys: { listen: null } });
    assert(hotkeyConfig().listen === "Control+Shift+L", "hotkey did not reset");

    await applyPatch({ profile: "Six years as a backend engineer." });
    assert((await publicSettings()).profile === "Six years as a backend engineer.", "profile did not round-trip");
    assert(
      !JSON.parse(fs.readFileSync(file, "utf8")).profile.includes("backend engineer"),
      "profile written in plaintext",
    );
    await applyPatch({ profile: "x".repeat(2_500) });
    assert((await publicSettings()).profile.length === 2_000, "profile was not capped");
    const cappedProfile = JSON.parse(fs.readFileSync(file, "utf8")).profile;
    assert(cappedProfile.length > 0 && !cappedProfile.includes("xxxx"), "capped profile written in plaintext");

    const cvMarker = "CV marker: staff engineer at Acme, 2019 to 2024.";
    await applyPatch({ cv: cvMarker });
    assert((await publicSettings()).cv === cvMarker, "CV did not round-trip");
    assert(!fs.readFileSync(file, "utf8").includes("Acme"), "CV written in plaintext");
    await applyPatch({ cv: "z".repeat(6_500) });
    assert((await publicSettings()).cv.length === 6_000, "CV was not capped");
    const cappedCv = JSON.parse(fs.readFileSync(file, "utf8")).cv;
    assert(cappedCv.length > 0 && !cappedCv.includes("zzzz"), "capped CV written in plaintext");

    const legacy = "Legacy plaintext background from an older build.";
    const legacyState = JSON.parse(fs.readFileSync(file, "utf8"));
    legacyState.profile = legacy;
    fs.writeFileSync(file, JSON.stringify(legacyState, null, 2));
    initSettings(file);
    assert((await publicSettings()).profile === "", "plaintext profile was not discarded");
    assert(!fs.readFileSync(file, "utf8").includes(legacy), "plaintext profile stayed on disk");

    const answerText = "A unique practice answer marker 12345.";
    for (let index = 0; index < 55; index += 1) {
      await savePracticeSession({
        id: `s${index}`,
        question: "Tell me about yourself.",
        answer: `${answerText} ${index}`,
        feedback: {
          scores: { clarity: 4, structure: 4, evidence: 3, brevity: 5 },
          improvement: "Add one number to the result.",
        },
        durationMs: 30_000 + index,
        createdAt: 1_700_000_000_000 + index,
      });
    }
    assert((await practiceHistory()).length === 50, "practice history was not capped");
    assert((await practiceHistory())[0].id === "s54", "practice history is not newest first");
    const rawHistory = fs.readFileSync(file, "utf8");
    assert(!rawHistory.includes(answerText), "practice answer written in plaintext");
    assert(!rawHistory.includes("Add one number"), "practice feedback written in plaintext");
    initSettings(file);
    assert((await practiceHistory()).length === 50, "practice history did not survive reload");
    assert((await practiceHistory())[0].answer.includes("54"), "reloaded history lost the newest session");
    assert((await practiceHistory())[0].durationMs === 30_054, "reloaded history lost the duration");
    const afterDelete = await deletePracticeSession("s54");
    assert(afterDelete.length === 49 && afterDelete[0].id === "s53", "practice session delete failed");
    await clearPracticeHistory();
    assert((await practiceHistory()).length === 0, "practice history was not cleared");
    assert(!JSON.parse(fs.readFileSync(file, "utf8")).practice, "cleared history stayed on disk");

    fs.rmSync(dir, { recursive: true, force: true });
    console.log("key-store check passed");
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
