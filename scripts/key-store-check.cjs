// Self-check for the encrypted key store: npm run check:keys
const { app } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { initSettings, applyPatch, keyFor, publicSettings } = require("../.tmp/main/store.js");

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

    fs.rmSync(dir, { recursive: true, force: true });
    console.log("key-store check passed");
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
