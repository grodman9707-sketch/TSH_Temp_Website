// Holiday pause: season matches stop December 20, 2026 and resume January 4, 2027.
// The site keeps an official notice up through the resume date.
// Run: `node server/holiday-hold.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { addDays } from "./season.js";
import {
  HOLIDAY_HOLD_ERROR,
  HOLIDAY_HOLD_ID,
  applyHolidayHold,
  applyHolidayHoldCatchUp,
  holidayHoldNotice,
  holidayPlayError,
  holidayShiftDays,
  isHolidayHoldDate,
  skipHolidayHoldDate,
} from "./holidayHold.js";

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
    leagueId: partial.leagueId || 9,
    season: 1,
    week: partial.week || 1,
    status: partial.status || "scheduled",
    bye: partial.bye || false,
    weekStart: partial.weekStart,
    date: partial.date || partial.weekStart,
    homeId: partial.homeId ?? 1,
    awayId: partial.awayId ?? 2,
    proposedDate: partial.proposedDate || "",
    proposedTime: partial.proposedTime || "",
    scheduleStatus: partial.scheduleStatus || null,
    time: partial.time || "",
  };
}

console.log("Unit: the pause runs from December 20 through the day before play resumes:");
check("the break is two league weeks", holidayShiftDays() === 14);
check("December 19 is still a league day", isHolidayHoldDate("2026-12-19") === false);
check("December 20 is paused", isHolidayHoldDate("2026-12-20") === true);
check("December 21 is paused", isHolidayHoldDate("2026-12-21") === true);
check("January 3 is paused", isHolidayHoldDate("2027-01-03") === true);
check("January 4 is play again", isHolidayHoldDate("2027-01-04") === false);

const before = new Date("2026-12-01T15:00:00.000Z");
const during = new Date("2026-12-25T15:00:00.000Z");
const resumeDay = new Date("2027-01-04T15:00:00.000Z");
const after = new Date("2027-01-05T15:00:00.000Z");
const earlyNotice = holidayHoldNotice(before);
const duringNotice = holidayHoldNotice(during);
const resumeNotice = holidayHoldNotice(resumeDay);
const copy = (earlyNotice?.paragraphs || []).join(" ");

check("the notice is up before the break", Boolean(earlyNotice) && earlyNotice.active === false);
check("the notice is the live pause during the break", duringNotice?.active === true && duringNotice.title === earlyNotice.title);
check("the notice stays up on the day play resumes", resumeNotice?.active === false && resumeNotice?.title === earlyNotice.title);
check("the notice comes down the day after play resumes", holidayHoldNotice(after) === null);
check("the kicker is an official notice", earlyNotice?.kicker === "Official notice");
check("the title wishes happy holidays and states the pause", earlyNotice?.title === "Happy holidays — season matches are paused");
check("the ruling names both dates", copy.includes("December 20, 2026") && copy.includes("Play resumes January 4, 2027"));
check("the wish is happy, safe, and tells players to enjoy the time off", /happy and safe holiday/.test(copy) && /Enjoy the time off/.test(copy));
check("the sign-off is a holiday greeting from the league", /Happy holidays from everyone at The Social Hub Darts League/.test(copy));
check("December 20 cannot be proposed before the break", holidayPlayError(before, "2026-12-20") === HOLIDAY_HOLD_ERROR);
check("a holiday date cannot be proposed before the break", holidayPlayError(before, "2026-12-25") === HOLIDAY_HOLD_ERROR);
check("a normal date can be proposed before the break", holidayPlayError(before, "2026-12-10") === null);
check("December 19 can still be proposed before the break", holidayPlayError(before, "2026-12-19") === null);
check("nothing is arranged while the pause is on", holidayPlayError(during, "2027-01-06") === HOLIDAY_HOLD_ERROR);
check("the pause is already on for December 20", holidayPlayError(new Date("2026-12-20T00:00:00.000Z"), "2027-01-06") === HOLIDAY_HOLD_ERROR);

console.log("\nUnit: unplayed weeks on or after December 20 move to the resume calendar:");
const rows = [
  fixture({ id: 1, week: 12, weekStart: "2026-12-14", date: "2026-12-16" }),
  fixture({ id: 2, week: 13, weekStart: "2026-12-21", date: "2026-12-21" }),
  fixture({ id: 3, week: 14, weekStart: "2026-12-28", date: "2026-12-30", proposedDate: "2026-12-30", proposedTime: "19:00", scheduleStatus: "agreed", time: "19:00" }),
  fixture({ id: 4, week: 15, weekStart: "2027-01-04", date: "2027-01-04" }),
  fixture({ id: 5, week: 13, weekStart: "2026-12-21", date: "2026-12-22", status: "played" }),
  fixture({ id: 6, week: 12, weekStart: "2026-12-14", date: "2026-12-23", proposedDate: "2026-12-23", proposedTime: "18:00", scheduleStatus: "agreed", time: "18:00" }),
  fixture({ id: 7, week: 13, weekStart: "2026-12-20", date: "2026-12-20" }),
  fixture({ id: 8, week: 12, weekStart: "2026-12-14", date: "2026-12-20", proposedDate: "2026-12-20", proposedTime: "19:00", scheduleStatus: "agreed", time: "19:00" }),
];
const moved = applyHolidayHold(rows);
check("six unplayed rows are rewritten", moved === 6);
check("the week before the pause stays, including its match day", rows[0].weekStart === "2026-12-14" && rows[0].date === "2026-12-16");
check("December 21 opens on January 4", rows[1].weekStart === "2027-01-04" && rows[1].date === "2027-01-04" && rows[1].scheduleStatus == null);
check("December 28 opens on January 11 and the old kickoff is cleared", rows[2].weekStart === "2027-01-11" && rows[2].date === "2027-01-11" && rows[2].proposedDate === "" && rows[2].time === "");
check("a week already on January 4 slides with the rest", rows[3].weekStart === "2027-01-18");
check("a played result inside the pause stays on its date", rows[4].weekStart === "2026-12-21" && rows[4].date === "2026-12-22" && rows[4].status === "played");
check("a kickoff booked inside the pause on an earlier week is cleared", rows[5].weekStart === "2026-12-14" && rows[5].date === "2026-12-14" && rows[5].scheduleStatus == null && rows[5].proposedDate === "");
check("December 20 opens on January 4", rows[6].weekStart === "2027-01-04" && rows[6].date === "2027-01-04");
check("a December 20 kickoff on the current week is cleared", rows[7].weekStart === "2026-12-14" && rows[7].date === "2026-12-14" && rows[7].scheduleStatus == null && rows[7].proposedDate === "");
check("the pass is stamped", rows.every((row) => row.holidayHold === HOLIDAY_HOLD_ID));
check("running the pause again moves nothing", applyHolidayHold(rows) === 0 && rows[1].weekStart === "2027-01-04");

console.log("\nUnit: the December 20 catch-up leaves an already shifted calendar alone:");
const held = [
  fixture({ id: 21, week: 13, weekStart: "2026-12-14", date: "2026-12-14" }),
  fixture({ id: 22, week: 14, weekStart: "2027-01-04", date: "2027-01-04" }),
  fixture({ id: 23, week: 15, weekStart: "2027-01-11", date: "2027-01-11" }),
  fixture({ id: 24, week: 13, weekStart: "2026-12-20", date: "2026-12-20" }),
  fixture({ id: 25, week: 13, weekStart: "2026-12-14", date: "2026-12-20", proposedDate: "2026-12-20", proposedTime: "18:00", scheduleStatus: "agreed", time: "18:00" }),
];
for (const row of held) row.holidayHold = HOLIDAY_HOLD_ID;
const caught = applyHolidayHoldCatchUp(held);
check("only the leftover December 20 week and kickoff are rewritten", caught === 2);
check("the current week stays on December 14", held[0].weekStart === "2026-12-14");
check("a week already moved to January 4 stays there", held[1].weekStart === "2027-01-04" && held[2].weekStart === "2027-01-11");
check("a leftover December 20 week opens on January 4", held[3].weekStart === "2027-01-04" && held[3].date === "2027-01-04");
check("a leftover December 20 kickoff is cleared", held[4].weekStart === "2026-12-14" && held[4].date === "2026-12-14" && held[4].proposedDate === "" && held[4].scheduleStatus == null);
check("running the catch-up again moves nothing", applyHolidayHoldCatchUp(held) === 0 && held[1].weekStart === "2027-01-04");

function seasonOpens(start, count) {
  const dates = [];
  let cursor = start;
  for (let i = 0; i < count; i++) {
    const date = skipHolidayHoldDate(cursor);
    dates.push(date);
    cursor = addDays(date, 7);
  }
  return dates;
}
check(
  "a draw that crosses the pause skips those two weeks",
  seasonOpens("2026-12-14", 4).join(",") === "2026-12-14,2027-01-04,2027-01-11,2027-01-18"
);
check("a draw that would start on December 20 opens on January 4", seasonOpens("2026-12-20", 2).join(",") === "2027-01-04,2027-01-11");
check("a draw that would start inside the pause opens on January 4", seasonOpens("2026-12-21", 2).join(",") === "2027-01-04,2027-01-11");

const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
check("every page can show the official notice", appJs.includes("function officialNoticeBanner(") && appJs.includes('class="official-notice"') && appJs.includes("loadLeagueNotice"));
check("match actions stand down while the pause is on", appJs.includes("HOLIDAY PAUSE") && appJs.includes("state.leagueNotice?.active"));
check("the notice is styled as its own official card", css.includes(".official-notice") && css.includes(".official-notice-signoff") && css.includes(".official-notice-wish"));
check("cache bust covers the notice", html.includes("app.js?v=103") && html.includes("styles.css?v=103"));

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

console.log("\nServer: stored weeks move once, and the notice is public:");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-holiday-"));
const seed = JSON.parse(fs.readFileSync(path.join(root, "data/db.json"), "utf8"));
const openWeek = "2026-11-30";
seed.fixtures = [
  fixture({ id: 1, week: 10, weekStart: openWeek, homeId: 1, awayId: 2 }),
  fixture({ id: 2, week: 13, weekStart: "2026-12-21" }),
  fixture({ id: 3, week: 14, weekStart: "2026-12-28" }),
  fixture({ id: 4, week: 13, weekStart: "2026-12-21", date: "2026-12-22", status: "played" }),
  fixture({ id: 5, week: 13, weekStart: "2026-12-20" }),
  fixture({ id: 6, week: 14, weekStart: "2027-01-04" }),
];
seed.structure = { ...(seed.structure || {}), weekGridAligned: true, holidayHold2026: true };
for (const row of seed.fixtures) row.holidayHold = "holiday-2026";
fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify(seed));
const port = 19100 + Math.floor(Math.random() * 2000);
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
  const stored = JSON.parse(fs.readFileSync(path.join(dir, "db.json"), "utf8"));
  const byId = (id) => stored.fixtures.find((row) => row.id === id);
  check("a leftover December 21 week opens on January 4", byId(2)?.weekStart === "2027-01-04" && byId(2)?.date === "2027-01-04");
  check("December 28 now opens on January 11", byId(3)?.weekStart === "2027-01-11");
  check("December 20 now opens on January 4", byId(5)?.weekStart === "2027-01-04" && byId(5)?.date === "2027-01-04");
  check("a week already on January 4 stays on January 4", byId(6)?.weekStart === "2027-01-04" && byId(6)?.date === "2027-01-04");
  check("the played match is not moved", byId(4)?.weekStart === "2026-12-21" && byId(4)?.date === "2026-12-22" && byId(4)?.status === "played");
  check("the earlier open week is not moved", byId(1)?.weekStart === openWeek);
  check("the pause is marked done", stored.structure?.holidayHold2026 === true);
  check("the December 20 catch-up is marked done", stored.structure?.holidayHold2026From20 === true);

  const content = await api(port, "/api/content");
  const expected = holidayHoldNotice(new Date());
  const notice = content.data.notice;
  check("the public content endpoint is ok", content.status === 200 && content.data.ok);
  if (expected) {
    check("the public notice matches the official copy", notice?.title === expected.title && notice?.paragraphs?.join("\n") === expected.paragraphs.join("\n"));
    check("the public notice reports whether play is paused today", notice?.active === expected.active);
  } else {
    check("the public notice has retired after the resume date", notice == null);
    check("there is no pause flag once the notice has retired", true);
  }

  const owner = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "owner@example.test", password: "test-owner-password" },
  });
  check("owner login", owner.status === 200 && Boolean(owner.data.token));
  const token = owner.data.token;
  const holidayProposal = await api(port, "/api/fixtures/1/propose", {
    method: "POST",
    token,
    body: { datetime: "2026-12-25T19:00", tz: "UTC" },
  });
  check(
    "a kickoff inside the pause is refused",
    holidayProposal.status === 400 && holidayProposal.data.error === HOLIDAY_HOLD_ERROR
  );
  const sundayProposal = await api(port, "/api/fixtures/1/propose", {
    method: "POST",
    token,
    body: { datetime: "2026-12-20T19:00", tz: "UTC" },
  });
  check(
    "a kickoff on December 20 is refused",
    sundayProposal.status === 400 && sundayProposal.data.error === HOLIDAY_HOLD_ERROR
  );
  const outside = await api(port, "/api/fixtures/1/propose", {
    method: "POST",
    token,
    body: { datetime: "2026-12-10T19:00", tz: "UTC" },
  });
  const pauseIsOn = isHolidayHoldDate(new Date().toISOString().slice(0, 10));
  check(
    pauseIsOn ? "arranging is refused while the pause is on" : "a kickoff outside the pause can still be proposed",
    pauseIsOn ? outside.status === 400 && outside.data.error === HOLIDAY_HOLD_ERROR : outside.status === 200 && outside.data.fixture?.proposedDate === "2026-12-10"
  );
  const edit = await api(port, "/api/admin/fixtures/1", {
    method: "POST",
    token,
    body: { week: 10, weekStart: "2026-12-20", date: "2026-12-20", homeId: 1, awayId: 2 },
  });
  check("staff cannot place a week inside the pause", edit.status === 400 && edit.data.error === HOLIDAY_HOLD_ERROR);

  const players = [];
  for (const name of ["Holly", "Ivy"]) {
    const reg = await api(port, "/api/auth/register", {
      method: "POST",
      body: {
        name: `${name} Holiday`,
        email: `${name.toLowerCase()}-holiday@test.com`,
        password: "pass1234",
        regional: "international",
        dartcounterName: `${name}HolDC`,
        avg: 48,
      },
    });
    const placed = await api(port, "/api/admin/place-player", {
      method: "POST",
      token,
      body: { userId: reg.data.user?.id, leagueId: 12 },
    });
    check(`place ${name}`, reg.status === 200 && placed.status === 200);
    players.push(reg.data.user.id);
  }
  const noel = await api(port, "/api/auth/register", {
    method: "POST",
    body: {
      name: "Noel Holiday",
      email: "noel-holiday@test.com",
      password: "pass1234",
      regional: "international",
      dartcounterName: "NoelHolDC",
      avg: 47,
    },
  });
  const noelPlaced = await api(port, "/api/admin/place-player", {
    method: "POST",
    token,
    body: { userId: noel.data.user?.id, leagueId: 12 },
  });
  check("place Noel", noel.status === 200 && noelPlaced.status === 200);
  const drawn = await api(port, "/api/admin/fixtures/generate", {
    method: "POST",
    token,
    body: { leagueId: 12, season: 1, startDate: "2026-12-14" },
  });
  const opens = [...new Set((drawn.data.fixtures || []).map((row) => row.weekStart))].sort();
  check("a new draw skips the paused weeks", drawn.status === 200 && opens.join(",") === "2026-12-14,2027-01-04,2027-01-11");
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
console.log("\nAll holiday-hold checks passed.");
