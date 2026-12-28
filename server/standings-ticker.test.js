// League standings ticker: top 3 per division, names, avatars, points.
// Run: `node server/standings-ticker.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { standingsTicker } from "./standingsTicker.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

const sample = standingsTicker(
  {
    regionals: [
      { id: 3, slug: "international", comingSoon: false },
      { id: 1, slug: "europe", comingSoon: true },
    ],
    leagues: [
      { id: 10, regionalId: 3, name: "League 2" },
      { id: 11, regionalId: 3, name: "League 3" },
      { id: 99, regionalId: 1, name: "Europe 1" },
    ],
    users: [
      { id: 1, name: "Ada Ticker", nickname: "Ace", leagueIds: [10], avatarFile: "ada.png" },
      { id: 2, name: "Bo Ticker", leagueIds: [10] },
      { id: 3, name: "Cara Ticker", leagueIds: [10] },
      { id: 4, name: "Dan Ticker", leagueIds: [10] },
    ],
    fixtures: [
      { leagueId: 10, status: "played", homeId: 1, awayId: 2, homeLegs: 5, awayLegs: 1 },
      { leagueId: 10, status: "played", homeId: 3, awayId: 4, homeLegs: 5, awayLegs: 3 },
      { leagueId: 10, status: "played", homeId: 1, awayId: 3, homeLegs: 5, awayLegs: 2 },
    ],
  },
  { divisionName: (league) => (league.id === 10 ? "Division 2" : league.id === 11 ? "Division 3" : "Europe 1") }
);

check("coming-soon regionals stay off the ticker", sample.divisions.every((division) => division.name !== "Europe 1"));
const division2 = sample.divisions.find((division) => division.name === "Division 2");
const division3 = sample.divisions.find((division) => division.name === "Division 3");
check("each playable division is listed", Boolean(division2 && division3));
check("top 3 only", division2?.top?.length === 3 && division2.top.every((row, index) => row.rank === index + 1));
check("leader has name, points, and avatar flag", division2?.top?.[0]?.name === "Ada Ticker" && division2.top[0].points > 0 && division2.top[0].hasAvatar === true);
check("missing avatar stays graceful", division2?.top?.some((row) => row.hasAvatar === false && row.avatarUrl === ""));
check("empty division is marked empty", division3?.empty === true && Array.isArray(division3.top) && division3.top.length === 0);

async function api(port, pathname, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-standings-ticker-"));
const port = 18000 + Math.floor(Math.random() * 2000);
const child = spawn(process.execPath, [path.join(root, "server/index.js")], {
  cwd: root,
  env: { ...process.env, DATA_DIR: dir, PORT: String(port), HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let stderr = "";
child.stderr.on("data", (buf) => {
  stderr += buf.toString();
});

try {
  await waitHealth(port, child);
  const res = await fetch(`http://127.0.0.1:${port}/api/standings-ticker`);
  const data = await res.json();
  check("ticker API is public", res.ok && data.ok && Array.isArray(data.divisions));
  check("live ticker lists International divisions", data.divisions.length >= 6);
  check(
    "each live division has at most three places",
    data.divisions.every((division) => Array.isArray(division.top) && division.top.length <= 3)
  );
  check(
    "empty live divisions stay marked empty",
    data.divisions.every((division) => division.empty === ((division.top || []).length === 0))
  );
  const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
  check("the site renders a league standings ticker", appJs.includes("leagueStandingsTicker") && appJs.includes("/api/standings-ticker") && css.includes(".league-ticker"));
  check("empty divisions and missing avatars are handled", appJs.includes("No table yet") && appJs.includes("avatarImg"));

  const owner = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "GRodman9707@gmail.com", password: "Rodm@n85" },
  });
  check("owner login", owner.status === 200 && owner.data.token);
  const ownerTok = owner.data.token;
  const created = await api(port, "/api/admin/structure/leagues", {
    method: "POST",
    token: ownerTok,
    body: { regionalId: 3, name: "Ticker Division" },
  });
  const leagueId = created.data.league?.id;
  async function addPlayer(name) {
    const slug = name.toLowerCase().replace(/\s+/g, "-");
    const res = await api(port, "/api/auth/register", {
      method: "POST",
      body: { name, email: `${slug}-tick@test.com`, password: "pass1234", regional: "international", dartcounterName: `${slug}-tick`, avg: 48 },
    });
    await api(port, "/api/admin/place-player", { method: "POST", token: ownerTok, body: { userId: res.data.user.id, leagueId } });
    return res.data.user.id;
  }
  const ada = await addPlayer("Ada Ticker");
  const bo = await addPlayer("Bo Ticker");
  const cara = await addPlayer("Cara Ticker");
  const dan = await addPlayer("Dan Ticker");
  const first = await api(port, "/api/admin/fixtures", {
    method: "POST",
    token: ownerTok,
    body: { leagueId, homeId: ada, awayId: bo, week: 1, date: "2026-09-21", season: 1 },
  });
  const second = await api(port, "/api/admin/fixtures", {
    method: "POST",
    token: ownerTok,
    body: { leagueId, homeId: cara, awayId: dan, week: 1, date: "2026-09-22", season: 1 },
  });
  await api(port, `/api/admin/fixtures/${first.data.fixture.id}/result`, {
    method: "POST",
    token: ownerTok,
    body: { homeLegs: 5, awayLegs: 1, homeAvg: 60, awayAvg: 40, homeCheckout: 40 },
  });
  await api(port, `/api/admin/fixtures/${second.data.fixture.id}/result`, {
    method: "POST",
    token: ownerTok,
    body: { homeLegs: 5, awayLegs: 3, homeAvg: 55, awayAvg: 44, homeCheckout: 32 },
  });
  const after = await api(port, "/api/standings-ticker");
  const tickerDiv = (after.data.divisions || []).find((division) => Number(division.id) === Number(leagueId));
  check("published results fill the ticker", tickerDiv && tickerDiv.empty === false && tickerDiv.top.length === 3);
  check("ticker places keep names and points", tickerDiv?.top?.[0]?.name && Number(tickerDiv.top[0].points) > 0);
  check("ticker still caps at top 3", tickerDiv?.top?.length === 3 && tickerDiv.top.every((row) => row.rank >= 1 && row.rank <= 3));
} catch (err) {
  failures++;
  console.error("  FAIL - suite error:", err.message);
  if (stderr) console.error(stderr);
} finally {
  if (child.exitCode == null) {
    child.kill("SIGTERM");
    await new Promise((r) => {
      const t = setTimeout(r, 2000);
      child.on("exit", () => {
        clearTimeout(t);
        r();
      });
    });
  }
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll standings ticker checks passed.");
