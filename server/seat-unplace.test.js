// A short placement that only borrows an open seat must not stay on that
// seat after the player is unplaced. Inherited results and awarded byes go
// back to the open seat.
// Run: `node server/seat-unplace.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { repairBorrowedDivisionFiveSeat } from "./seatInherit.js";
import { standingsForLeague } from "./standings.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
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

function leagueFixtures(overview, leagueId) {
  return (overview.data.fixtures || []).filter((f) => Number(f.leagueId) === Number(leagueId));
}

const liveDb = {
  users: [
    { id: 1, name: "Gordon Rodman", nickname: "Viking", leagueIds: [13] },
    { id: 80, name: "Daryl Hobbs", nickname: "", leagueIds: [] },
    { id: 19, name: "Adam Holloway", leagueIds: [14] },
    { id: 61, name: "Brett", leagueIds: [14] },
  ],
  vacantSlots: [
    {
      id: 1,
      leagueId: 14,
      userId: 1,
      name: "Viking",
      seats: [
        { fixtureId: 4, side: "away", played: true },
        { fixtureId: 38, side: "home", played: true },
        { fixtureId: 412, side: "away", played: false },
      ],
    },
  ],
  fixtures: [
    { id: 4, leagueId: 14, week: 1, status: "played", homeId: 19, awayId: 1, homeLegs: 5, awayLegs: 1, homeAvg: 38.51, awayAvg: 0, awayArchiveName: "Viking" },
    { id: 38, leagueId: 14, week: 10, status: "played", homeId: 1, awayId: 54, homeLegs: 0, awayLegs: 5, homeAvg: 0, awayAvg: 0, byeAwarded: true, homeArchiveName: "Viking" },
    { id: 412, leagueId: 14, week: 13, status: "bye", bye: true, homeId: 61, awayId: null },
    { id: 57, leagueId: 13, week: 1, status: "played", homeId: 1, awayId: 52, homeLegs: 0, awayLegs: 5, homeAvg: 40, awayAvg: 39 },
  ],
  leagues: [
    { id: 13, regionalId: 3, name: "Division 4" },
    { id: 14, regionalId: 3, name: "Division 5" },
  ],
};
check("live repair rewrites the borrowed Division 5 seat", repairBorrowedDivisionFiveSeat(liveDb) === true);
const repairedWeekOne = liveDb.fixtures.find((fixture) => fixture.id === 4);
const repairedBye = liveDb.fixtures.find((fixture) => fixture.id === 38);
const repairedOpen = liveDb.fixtures.find((fixture) => fixture.id === 412);
const repairedOwn = liveDb.fixtures.find((fixture) => fixture.id === 57);
const darylSlot = (liveDb.vacantSlots || []).find((slot) => Number(slot.userId) === 80 && Number(slot.leagueId) === 14);
check(
  "Division 5 week 1 goes back to Daryl Hobbs",
  repairedWeekOne?.awayId === 80 && repairedWeekOne?.homeId === 19 && repairedWeekOne?.awayArchiveName === "" && repairedWeekOne?.awayLegs === 1
);
check("the awarded bye shows as Bye again", repairedBye?.homeId == null && repairedBye?.awayId === 54 && repairedBye?.byeAwarded === true);
check("the open week stays a bye", repairedOpen?.homeId === 61 && repairedOpen?.awayId == null && repairedOpen?.status === "bye");
check("Gordon keeps his own Division 4 result", repairedOwn?.homeId === 1 && repairedOwn?.awayId === 52);
check(
  "the open seat belongs to Daryl again",
  darylSlot?.name === "Daryl Hobbs" &&
    (darylSlot?.seats || []).some((seat) => seat.fixtureId === 4 && seat.side === "away" && seat.played) &&
    (darylSlot?.seats || []).some((seat) => seat.fixtureId === 38 && seat.side === "home" && !seat.played) &&
    (darylSlot?.seats || []).some((seat) => seat.fixtureId === 412 && seat.side === "away" && !seat.played) &&
    !(liveDb.vacantSlots || []).some((slot) => Number(slot.userId) === 1 && Number(slot.leagueId) === 14)
);
const gordonTable = standingsForLeague(liveDb, 13).find((row) => row.playerId === 1);
check("Gordon's Division 4 table no longer counts the borrowed results", gordonTable?.played === 1 && gordonTable?.lost === 1 && gordonTable?.legsFor === 0);
check("a second live repair changes nothing", repairBorrowedDivisionFiveSeat(liveDb) === false);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-seat-unplace-"));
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
  const owner = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "GRodman9707@gmail.com", password: "Rodm@n85" },
  });
  check("owner login", owner.status === 200 && owner.data.token);
  const ownerTok = owner.data.token;

  async function addDivision(name) {
    const created = await api(port, "/api/admin/structure/leagues", {
      method: "POST",
      token: ownerTok,
      body: { regionalId: 3, name },
    });
    check(`division ${name} created`, created.status === 200 && created.data.league?.id);
    return created.data.league.id;
  }
  async function addPlayer(name) {
    const slug = name.toLowerCase().replace(/\s+/g, "-");
    const created = await api(port, "/api/auth/register", {
      method: "POST",
      body: {
        name,
        email: `${slug}-seat@test.com`,
        password: "pass1234",
        regional: "international",
        dartcounterName: `${slug}-dc`,
        avg: 42,
      },
    });
    check(`register ${name}`, created.status === 200 && created.data.user?.id && created.data.token);
    return { id: created.data.user.id, token: created.data.token, name };
  }
  async function place(userId, leagueId) {
    return api(port, "/api/admin/place-player", { method: "POST", token: ownerTok, body: { userId, leagueId } });
  }
  async function addFixture(leagueId, homeId, awayId, week, date) {
    return api(port, "/api/admin/fixtures", {
      method: "POST",
      token: ownerTok,
      body: { leagueId, homeId, awayId, week, date, season: 1 },
    });
  }

  const leagueId = await addDivision("Seat Borrow");
  const otherLeague = await addDivision("Seat Home");
  const ada = await addPlayer("Ada Borrow");
  const bea = await addPlayer("Bea Borrow");
  const cal = await addPlayer("Cal Borrow");
  const dee = await addPlayer("Dee Borrow");
  await place(ada.id, leagueId);
  await place(bea.id, leagueId);
  const played = await addFixture(leagueId, ada.id, bea.id, 1, "2027-01-04");
  const open = await addFixture(leagueId, ada.id, bea.id, 2, "2027-01-11");
  check("borrow fixtures created", played.status === 200 && open.status === 200);
  if (played.status !== 200 || open.status !== 200) {
    throw new Error(`fixture create failed: ${played.data.error || ""} ${open.data.error || ""}`);
  }
  const playedId = played.data.fixture.id;
  const openId = open.data.fixture.id;
  const scored = await api(port, `/api/admin/fixtures/${playedId}/result`, {
    method: "POST",
    token: ownerTok,
    body: { homeLegs: 5, awayLegs: 2, homeAvg: 61.2, awayAvg: 55.4, homeOneEighties: 1, awayOneEighties: 2 },
  });
  check("week 1 result is published", scored.status === 200 && scored.data.fixture?.status === "played");

  await api(port, "/api/admin/unplace-player", { method: "POST", token: ownerTok, body: { userId: ada.id, leagueId } });
  const awarded = leagueFixtures(await api(port, "/api/admin/overview", { token: ownerTok }), leagueId).find((f) => f.id === playedId);
  check("Ada stays on the played result after leaving", awarded?.homeId === ada.id && awarded?.homeName === "Ada Borrow");

  const borrowed = await place(cal.id, leagueId);
  check("Cal takes Ada's open seat", borrowed.status === 200 && borrowed.data.filledSeat?.replacedName === "Ada Borrow");
  const borrowedRows = leagueFixtures(await api(port, "/api/admin/overview", { token: ownerTok }), leagueId);
  check("Cal is listed on the inherited result", borrowedRows.find((f) => f.id === playedId)?.homeId === cal.id);

  const left = await api(port, "/api/admin/unplace-player", {
    method: "POST",
    token: ownerTok,
    body: { userId: cal.id, leagueId },
  });
  check("Cal can be unplaced", left.status === 200);
  const afterLeave = leagueFixtures(await api(port, "/api/admin/overview", { token: ownerTok }), leagueId);
  const restoredPlayed = afterLeave.find((f) => f.id === playedId);
  const restoredOpen = afterLeave.find((f) => f.id === openId);
  check(
    "the inherited result goes back to Ada",
    restoredPlayed?.homeId === ada.id &&
      restoredPlayed?.homeName === "Ada Borrow" &&
      restoredPlayed?.awayId === bea.id &&
      restoredPlayed?.homeLegs === 5 &&
      restoredPlayed?.awayLegs === 2 &&
      restoredPlayed?.awayAvg === 55.4
  );
  check(
    "the unplayed match is a bye again",
    restoredOpen?.bye === true && restoredOpen?.homeId == null && restoredOpen?.awayId === bea.id && restoredOpen?.homeName === "Bye"
  );
  const calMatches = await api(port, "/api/my-fixtures", { token: cal.token });
  check("Cal no longer has the borrowed fixtures", !(calMatches.data.fixtures || []).some((f) => f.id === playedId || f.id === openId));
  const adaPage = await api(port, `/api/player/${ada.id}`);
  check("Ada's page lists the restored result", (adaPage.data.fixtures || []).some((f) => f.id === playedId && f.homeId === ada.id));
  const seat = ((await api(port, "/api/admin/overview", { token: ownerTok })).data.openSeats || []).find((s) => s.leagueId === leagueId);
  check("the open seat is Ada's again", seat?.playerName === "Ada Borrow");

  const homePlace = await place(cal.id, otherLeague);
  check("Cal can be placed in another division", homePlace.status === 200);
  const homeTable = (await api(port, `/api/leagues/${otherLeague}`)).data.standings || [];
  const calRow = homeTable.find((row) => row.playerId === cal.id);
  check("Cal's new table does not keep the borrowed result", calRow?.played === 0 && calRow?.points === 0);

  const filled = await place(dee.id, leagueId);
  const deePlayed = leagueFixtures(await api(port, "/api/admin/overview", { token: ownerTok }), leagueId).find((f) => f.id === playedId);
  check(
    "the next player still inherits Ada's result",
    filled.data.filledSeat?.replacedName === "Ada Borrow" && deePlayed?.homeId === dee.id && deePlayed?.homeLegs === 5 && deePlayed?.awayLegs === 2
  );

  const byeLeague = await addDivision("Seat Bye");
  const eve = await addPlayer("Eve Borrow");
  const fay = await addPlayer("Fay Borrow");
  const gus = await addPlayer("Gus Borrow");
  await place(eve.id, byeLeague);
  await place(fay.id, byeLeague);
  const openMatch = await addFixture(byeLeague, eve.id, fay.id, 1, "2027-01-04");
  check("open match created", openMatch.status === 200 && openMatch.data.fixture?.id);
  const byeId = openMatch.data.fixture.id;
  await api(port, "/api/admin/unplace-player", { method: "POST", token: ownerTok, body: { userId: eve.id, leagueId: byeLeague } });
  const stored = JSON.parse(fs.readFileSync(path.join(dir, "db.json"), "utf8"));
  const storedBye = (stored.fixtures || []).find((fixture) => fixture.id === byeId);
  storedBye.date = "2026-12-06";
  storedBye.weekStart = "2026-12-06";
  fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify(stored));
  const awardedBye = ((await api(port, `/api/leagues/${byeLeague}`)).data.fixtures || []).find((f) => f.id === byeId);
  check("the open bye is awarded after Eve leaves", awardedBye?.byeAwarded === true && awardedBye?.homeName === "Bye" && awardedBye?.awayId === fay.id && awardedBye?.awayLegs === 5);
  const gusIn = await place(gus.id, byeLeague);
  const gusBye = ((await api(port, `/api/leagues/${byeLeague}`)).data.fixtures || []).find((f) => f.id === byeId);
  check("Gus takes the awarded bye", gusIn.status === 200 && gusBye?.homeId === gus.id && gusBye?.homeName === "Gus Borrow" && gusBye?.byeAwarded === true);
  await api(port, "/api/admin/unplace-player", { method: "POST", token: ownerTok, body: { userId: gus.id, leagueId: byeLeague } });
  const byeBack = ((await api(port, `/api/leagues/${byeLeague}`)).data.fixtures || []).find((f) => f.id === byeId);
  check(
    "unplacing Gus puts the awarded bye back to Bye",
    byeBack?.homeId == null && byeBack?.homeName === "Bye" && byeBack?.awayId === fay.id && byeBack?.byeAwarded === true && byeBack?.awayLegs === 5
  );
  const gusMatches = await api(port, "/api/my-fixtures", { token: gus.token });
  check("Gus no longer has the awarded bye", !(gusMatches.data.fixtures || []).some((f) => f.id === byeId));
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
console.log("\nAll seat unplace checks passed.");
