// DartCounter sign-in stays hidden until season 2 is finished.
// Screenshot upload remains the result path while the hold is on.
// Run: `node server/dartcounter-hold.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import {
  DARTCOUNTER_HOLD_ERROR,
  currentLeagueSeason,
  dartcounterHoldError,
  dartcounterSignInOpen,
} from "./dartcounterHold.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

function fixture(partial) {
  return {
    id: partial.id,
    leagueId: 10,
    season: partial.season || 1,
    week: partial.week || 1,
    status: partial.status || "scheduled",
    weekStart: "2026-12-14",
    date: "2026-12-14",
    homeId: 1,
    awayId: 2,
  };
}

console.log("Unit: sign-in stays closed through season 2:");
check("an empty fixture list is still season 1", currentLeagueSeason({ fixtures: [] }) === 1);
check("season 1 keeps sign-in closed", dartcounterSignInOpen({ fixtures: [fixture({ id: 1, season: 1, status: "played" })] }) === false);
check(
  "an unfinished season 2 keeps sign-in closed",
  dartcounterSignInOpen({
    fixtures: [fixture({ id: 1, season: 2, status: "played" }), fixture({ id: 2, season: 2, status: "scheduled" })],
  }) === false
);
check(
  "a finished season 2 opens sign-in",
  dartcounterSignInOpen({
    fixtures: [fixture({ id: 1, season: 2, status: "played" }), fixture({ id: 2, season: 2, status: "played" })],
  }) === true
);
check("season 3 opens sign-in", dartcounterSignInOpen({ fixtures: [fixture({ id: 1, season: 3 })] }) === true);
check("the hold error names screenshot upload", /screenshots/i.test(dartcounterHoldError({ fixtures: [] }) || "") && dartcounterHoldError({ fixtures: [] }) === DARTCOUNTER_HOLD_ERROR);
check("a finished season 2 has no hold error", dartcounterHoldError({ fixtures: [fixture({ id: 1, season: 2, status: "played" })] }) === null);

const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
check("the DartCounter nav link follows the sign-in flag", appJs.includes('state.dartcounterSignIn') && appJs.includes('["/dartcounter", "DartCounter"]'));
check("the dashboard connect card follows the sign-in flag", appJs.includes("CONNECT DARTCOUNTER") && appJs.includes("state.dartcounterSignIn"));
check("a hidden DartCounter page sends players to My Matches", appJs.includes('route[0] === "dartcounter"') && appJs.includes('go("/my-matches")'));
check("cache bust covers the hidden sign-in", html.includes("app.js?v=103") && html.includes("styles.css?v=103"));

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

async function api(port, pathname, { method = "GET", token, body, headers } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(headers || {}) },
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function startServer(port, dir, extraEnv = {}) {
  return spawn(process.execPath, [path.join(root, "server/index.js")], {
    cwd: root,
    env: { ...process.env, DATA_DIR: dir, PORT: String(port), HOST: "127.0.0.1", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function stop(child) {
  if (!child || child.exitCode != null) return;
  child.kill("SIGTERM");
  await new Promise((r) => {
    const t = setTimeout(r, 2000);
    child.on("exit", () => {
      clearTimeout(t);
      r();
    });
  });
}

console.log("\nServer: season 1 hides sign-in and keeps screenshot upload:");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-dc-hold-"));
const seed = JSON.parse(fs.readFileSync(path.join(root, "data/db.json"), "utf8"));
seed.fixtures = [fixture({ id: 1, season: 1, status: "scheduled" })];
fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify(seed));
const port = 19200 + Math.floor(Math.random() * 1500);
const child = startServer(port, dir, { CRON_SECRET: "hold-secret" });
let stderr = "";
child.stderr.on("data", (buf) => {
  stderr += buf.toString();
});

const openDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-dc-open-"));
const openSeed = JSON.parse(fs.readFileSync(path.join(root, "data/db.json"), "utf8"));
openSeed.fixtures = [fixture({ id: 1, season: 2, status: "played" })];
fs.writeFileSync(path.join(openDir, "db.json"), JSON.stringify(openSeed));
const openPort = port + 1;
const openChild = startServer(openPort, openDir, { CRON_SECRET: "hold-secret" });

try {
  await waitHealth(port, child);
  await waitHealth(openPort, openChild);

  const content = await api(port, "/api/content");
  check("season 1 reports DartCounter sign-in closed", content.status === 200 && content.data.dartcounterSignIn === false);

  const login = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "owner@example.test", password: "test-owner-password" },
  });
  check("owner login", login.status === 200 && Boolean(login.data.token));
  const token = login.data.token;

  const connect = await api(port, "/api/dartcounter/connect", {
    method: "POST",
    token,
    body: { email: "player@example.com", password: "secret" },
  });
  check("connect is refused while the hold is on", connect.status === 403 && connect.data.error === DARTCOUNTER_HOLD_ERROR);

  const sync = await api(port, "/api/dartcounter/sync", { method: "POST", token, body: {} });
  check("manual sync is refused while the hold is on", sync.status === 403 && sync.data.error === DARTCOUNTER_HOLD_ERROR);

  const cron = await api(port, "/api/cron/dartcounter-sync", {
    method: "POST",
    headers: { Authorization: "Bearer hold-secret" },
  });
  check("hourly sync stays paused while the hold is on", cron.status === 200 && cron.data.ok === true && cron.data.paused === true && cron.data.players === 0);

  const openContent = await api(openPort, "/api/content");
  check("a finished season 2 reports DartCounter sign-in open", openContent.status === 200 && openContent.data.dartcounterSignIn === true);
  const openLogin = await api(openPort, "/api/auth/login", {
    method: "POST",
    body: { email: "owner@example.test", password: "test-owner-password" },
  });
  const openConnect = await api(openPort, "/api/dartcounter/connect", {
    method: "POST",
    token: openLogin.data.token,
    body: { email: "", password: "" },
  });
  check("connect is accepted again after season 2", openConnect.status === 400 && /email and password/i.test(openConnect.data.error || ""));
} catch (err) {
  failures++;
  console.error("  FAIL - suite error:", err.message);
  if (stderr) console.error(stderr);
} finally {
  await stop(child);
  await stop(openChild);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(openDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll DartCounter hold checks passed.");
