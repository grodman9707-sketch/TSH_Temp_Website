import crypto from "crypto";

const ALGO = "aes-256-gcm";
const KEY_HEX_LENGTH = 64;
const IV_BYTES = 12;

export const TOKEN_ENCRYPTION_KEY_HELP =
  "TOKEN_ENCRYPTION_KEY is missing or invalid. Set a 64-character hex string (32 bytes). Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"";

export function encryptionKeyConfigured(raw = process.env.TOKEN_ENCRYPTION_KEY) {
  return /^[0-9a-fA-F]{64}$/.test(String(raw || "").trim());
}

export function parseEncryptionKey(raw = process.env.TOKEN_ENCRYPTION_KEY) {
  const value = String(raw || "").trim();
  if (!encryptionKeyConfigured(value)) {
    const err = new Error(TOKEN_ENCRYPTION_KEY_HELP);
    err.code = "TOKEN_ENCRYPTION_KEY";
    throw err;
  }
  return Buffer.from(value, "hex");
}

export function assertEncryptionKeyOrExit({ onRailway = false } = {}) {
  if (encryptionKeyConfigured()) return;
  const localTestChild = String(process.env.HOST || "") === "127.0.0.1" && Boolean(process.env.DATA_DIR);
  if (localTestChild && !onRailway && process.env.NODE_ENV !== "production") {
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(KEY_HEX_LENGTH);
    return;
  }
  console.error(TOKEN_ENCRYPTION_KEY_HELP);
  process.exit(1);
}

export function encryptToken(plain, keyRaw) {
  const key = parseEncryptionKey(keyRaw);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plain ?? ""), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptToken(packed, keyRaw) {
  const key = parseEncryptionKey(keyRaw);
  const parts = String(packed || "").split(":");
  if (parts.length !== 3 || parts.some((p) => !p)) {
    throw new Error("Stored DartCounter token is invalid");
  }
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}
