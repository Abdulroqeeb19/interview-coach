// Self-check for folder sync: npm run check:sync
const { app } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { initSettings, applyPatch, publicSettings } = require("../.tmp/main/store.js");
const { enableSync, syncNow, disableSync, setSyncPublisher } = require("../.tmp/main/sync.js");
const { decryptSync, encryptSync } = require("../.tmp/main/sync-file.js");
const { SYNC_FILE } = require("../.tmp/shared/sync.js");

const PASSPHRASE = "correct horse battery";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

app
  .whenReady()
  .then(async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "interview-coach-sync-"));
    const cloud = path.join(root, "cloud");
    fs.mkdirSync(cloud);
    initSettings(path.join(root, "settings.json"));
    setSyncPublisher(() => {});

    await applyPatch({
      profile: "Local profile with six years of backend work.",
      cv: "Local CV with a unique marker.",
    });
    let status = await enableSync(cloud, PASSPHRASE);
    assert(status.enabled && !status.error, `sync did not start: ${status.error}`);

    const file = path.join(cloud, SYNC_FILE);
    const written = fs.readFileSync(file, "utf8");
    assert(!written.includes("backend work"), "sync file wrote the profile in plaintext");
    assert(!written.includes("unique marker"), "sync file wrote the CV in plaintext");
    assert(decryptSync(written, PASSPHRASE)?.profile.includes("backend work"), "sync file did not decrypt");
    assert(decryptSync(written, PASSPHRASE)?.cv.includes("unique marker"), "sync file lost the CV");

    // A remote edit is pulled while this device has nothing pending.
    const remote = decryptSync(written, PASSPHRASE);
    fs.writeFileSync(
      file,
      encryptSync({ ...remote, profile: "Remote profile", cv: "Remote CV marker" }, PASSPHRASE),
    );
    status = await syncNow();
    assert((await publicSettings()).profile === "Remote profile", "remote profile was not applied");
    assert((await publicSettings()).cv === "Remote CV marker", "remote CV was not applied");
    assert(status.state === "idle" && !status.conflict, `remote pull failed: ${status.error}`);

    // Both sides changed the same field: the conflict copy holds the local edit and the newer remote one wins.
    await applyPatch({ profile: "Local edit after sync" });
    const changed = decryptSync(fs.readFileSync(file, "utf8"), PASSPHRASE);
    fs.writeFileSync(
      file,
      encryptSync(
        {
          ...changed,
          profile: "Second remote profile",
          fields: { ...changed.fields, profile: Date.now() + 10_000 },
        },
        PASSPHRASE,
      ),
    );
    status = await syncNow();
    assert(status.conflict, "conflict copy was not reported");
    const conflicts = fs.readdirSync(cloud).filter((name) => name.includes(".conflict-"));
    assert(conflicts.length === 1, `expected one conflict copy, found ${conflicts.length}`);
    assert(
      decryptSync(fs.readFileSync(path.join(cloud, conflicts[0]), "utf8"), PASSPHRASE)?.profile ===
        "Local edit after sync",
      "conflict copy does not hold the local edit",
    );
    assert((await publicSettings()).profile === "Second remote profile", "remote profile did not win");

    // Different fields changed on each side: both edits survive the merge.
    await applyPatch({ cv: "Local CV after sync" });
    const current = decryptSync(fs.readFileSync(file, "utf8"), PASSPHRASE);
    fs.writeFileSync(
      file,
      encryptSync(
        {
          ...current,
          profile: "Remote profile kept",
          fields: { ...current.fields, profile: Date.now() + 20_000 },
        },
        PASSPHRASE,
      ),
    );
    status = await syncNow();
    const merged = await publicSettings();
    assert(merged.profile === "Remote profile kept", "newer remote profile was not applied");
    assert(merged.cv === "Local CV after sync", "local CV edit was lost during the merge");
    assert(status.state === "idle" && !status.error, `merge failed: ${status.error}`);

    // A second device with the wrong passphrase must not overwrite the file.
    let rejected = false;
    try {
      await enableSync(cloud, "a different passphrase");
    } catch {
      rejected = true;
    }
    assert(rejected, "a wrong passphrase was accepted for an existing sync file");

    status = await disableSync();
    assert(!status.enabled, "sync did not turn off");

    fs.rmSync(root, { recursive: true, force: true });
    console.log("sync check passed");
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
