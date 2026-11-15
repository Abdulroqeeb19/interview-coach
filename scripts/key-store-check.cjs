// Self-check for the encrypted key store: npm run check:keys
const { app } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { initSettings, applyPatch, keyFor, publicSettings, hotkeyConfig, ensureProfileEncrypted } = require("../.tmp/main/store.js");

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

    const legacy = "Legacy plaintext background from an older build.";
    const legacyState = JSON.parse(fs.readFileSync(file, "utf8"));
    legacyState.profile = legacy;
    fs.writeFileSync(file, JSON.stringify(legacyState, null, 2));
    initSettings(file);
    assert((await publicSettings()).profile === legacy, "legacy profile did not load");
    await ensureProfileEncrypted();
    assert((await publicSettings()).profile === legacy, "migration changed the profile");
    assert(!fs.readFileSync(file, "utf8").includes(legacy), "legacy profile stayed in plaintext");
    initSettings(file);
    assert((await publicSettings()).profile === legacy, "migrated profile did not decrypt after reload");

    fs.rmSync(dir, { recursive: true, force: true });
    console.log("key-store check passed");
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
