// Generates the Ed25519 keypair used to issue offline licenses.
// Run once: node scripts/make-license-key.cjs [private-key-path]
// Keep the private key out of the repository and back it up; rotating it needs an app update.
const { generateKeyPairSync } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const target =
  process.argv[2] ||
  path.join(os.homedir(), ".interview-coach-license", "private.pem");

if (fs.existsSync(target)) {
  console.error(`Refusing to overwrite ${target}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(target), { recursive: true });
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
fs.writeFileSync(target, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });

console.log(`Private key: ${target}`);
console.log("Public key (embed in src/main/license.ts):");
console.log(publicKey.export({ type: "spki", format: "pem" }).trim());
