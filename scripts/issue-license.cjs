// Issues an offline license key: node scripts/issue-license.cjs <email> [days|lifetime] [private-key-path]
const { createPrivateKey, sign } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const [email, term = "365", keyPath] = process.argv.slice(2);
const days = term === "lifetime" ? null : Number(term);
const privateKeyPath = keyPath || path.join(os.homedir(), ".interview-coach-license", "private.pem");

if (!email || !email.includes("@") || (days !== null && (!Number.isFinite(days) || days <= 0))) {
  console.error("Usage: node scripts/issue-license.cjs <email> [days|lifetime] [private-key-path]");
  process.exit(1);
}

const issued = Date.now();
const payload = {
  v: 1,
  email,
  plan: "pro",
  issued,
  expires: days === null ? null : issued + days * 86_400_000,
};
const signed = Buffer.from(JSON.stringify(payload));
const signature = sign(null, signed, createPrivateKey(fs.readFileSync(privateKeyPath)));

console.log(`IC1.${signed.toString("base64url")}.${signature.toString("base64url")}`);
