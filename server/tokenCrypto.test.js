// Unit tests for token encryption. Run: `node server/tokenCrypto.test.js`
import { decryptToken, encryptToken, parseEncryptionKey } from "./tokenCrypto.js";

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL - ${name}`);
  }
}

const key = "b".repeat(64);
const packed = encryptToken("secret-token", key);
check("packed form is iv:tag:cipher", packed.split(":").length === 3);
check("round-trip decrypts", decryptToken(packed, key) === "secret-token");
check("does not store the plaintext", !packed.includes("secret-token"));

const packed2 = encryptToken("secret-token", key);
check("iv is unique per encrypt", packed.split(":")[0] !== packed2.split(":")[0]);

try {
  parseEncryptionKey("short");
  check("rejects a short key", false);
} catch (err) {
  check("rejects a short key", /TOKEN_ENCRYPTION_KEY/.test(err.message));
}

try {
  decryptToken(packed, "c".repeat(64));
  check("wrong key fails closed", false);
} catch {
  check("wrong key fails closed", true);
}

if (failures) {
  console.error(`${failures} token crypto test(s) failed`);
  process.exit(1);
}
console.log("token crypto tests passed");
