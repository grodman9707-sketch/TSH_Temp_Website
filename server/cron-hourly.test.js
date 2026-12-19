// Hourly Railway cron auth + URL checks.
// Run: `node server/cron-hourly.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import {
  cronSecretFrom,
  cronSecretValid,
  normalizeSyncUrl,
  summarizeSyncResults,
} from "./cronHourly.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL - ${name}`);
  }
}

check(
  "adds https when SYNC_URL has no protocol",
  normalizeSyncUrl("tshdartsleague.up.railway.app/api/cron/dartcounter-sync") ===
    "https://tshdartsleague.up.railway.app/api/cron/dartcounter-sync"
);
check(
  "keeps a full https SYNC_URL",
  normalizeSyncUrl("https://tshdartsleague.up.railway.app/api/cron/dartcounter-sync") ===
    "https://tshdartsleague.up.railway.app/api/cron/dartcounter-sync"
);

let missingUrl = "";
try {
  normalizeSyncUrl("");
} catch (err) {
  missingUrl = err.message;
}
check("rejects a missing SYNC_URL", /SYNC_URL is missing/.test(missingUrl));

check(
  "reads a Bearer cron secret",
  cronSecretFrom({ headers: { authorization: "Bearer hourly-secret" } }) === "hourly-secret"
);
check("accepts the matching cron secret", cronSecretValid("hourly-secret", "hourly-secret"));
check("rejects a wrong cron secret", !cronSecretValid("nope", "hourly-secret"));
check(
  "summarizes player sync totals",
  JSON.stringify(summarizeSyncResults([{ imported: 2, updated: 1, skipped: 3, needsReconnect: true }, { imported: 1 }])) ===
    JSON.stringify({ players: 2, imported: 3, updated: 1, skipped: 3, needsReconnect: 1 })
);

async function waitHealth(port, child) {
  const deadline = Date.now() + 15000;
  let lastErr;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error(`server exited early with ${child.exitCode}`);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw lastErr || new Error("server did not become healthy");
}

async function api(port, pathname, { method = "GET", headers: extra } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: { Accept: "application/json", ...extra },
  });
  const text = await res.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, text };
}

function startServer(port, dir, extraEnv = {}) {
  const child = spawn(process.execPath, [path.join(root, "server/index.js")], {
    cwd: root,
    env: { ...process.env, DATA_DIR: dir, PORT: String(port), HOST: "127.0.0.1", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", () => {});
  return child;
}

const secret = "hourly-cron-secret";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-cron-"));
const port = 19000 + Math.floor(Math.random() * 2000);
const child = startServer(port, dir, { CRON_SECRET: secret });

const bareDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-cron-bare-"));
const barePort = port + 1;
const bare = startServer(barePort, bareDir, { CRON_SECRET: "" });

try {
  await waitHealth(port, child);
  await waitHealth(barePort, bare);

  const getDenied = await api(port, "/api/cron/dartcounter-sync");
  check("GET cron sync is rejected", getDenied.status === 405);

  const noSecret = await api(port, "/api/cron/dartcounter-sync", { method: "POST" });
  check("cron sync without a secret is blocked", noSecret.status === 401);

  const wrong = await api(port, "/api/cron/dartcounter-sync", {
    method: "POST",
    headers: { Authorization: "Bearer wrong-secret" },
  });
  check("cron sync with the wrong secret is blocked", wrong.status === 401);

  const ok = await api(port, "/api/cron/dartcounter-sync", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
  check("cron sync with the shared secret succeeds", ok.status === 200 && ok.data.ok === true && ok.data.players === 0 && ok.data.paused === true);

  const headerOk = await api(port, "/api/cron/dartcounter-sync", {
    method: "POST",
    headers: { "X-Cron-Secret": secret },
  });
  check("cron sync accepts X-Cron-Secret", headerOk.status === 200 && headerOk.data.ok === true);

  const unconfigured = await api(barePort, "/api/cron/dartcounter-sync", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
  check("cron sync is unavailable when CRON_SECRET is unset", unconfigured.status === 503);

  const localScript = spawn(process.execPath, [path.join(root, "scripts/cron-hourly.js")], {
    cwd: root,
    env: {
      ...process.env,
      CRON_SECRET: secret,
      SYNC_URL: `http://127.0.0.1:${port}/api/cron/dartcounter-sync`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let localOut = "";
  localScript.stdout.on("data", (buf) => {
    localOut += buf.toString();
  });
  const localCode = await new Promise((resolve) => localScript.on("close", resolve));
  check("cron script succeeds against the local website", localCode === 0 && /"ok":true/.test(localOut));
} catch (err) {
  failures += 1;
  console.error(err);
} finally {
  child.kill();
  bare.kill();
}

if (failures) {
  console.error(`cron-hourly tests failed: ${failures}`);
  process.exit(1);
}
console.log("cron-hourly tests passed");
