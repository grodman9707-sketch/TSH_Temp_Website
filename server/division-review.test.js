// Division reviews are rebuilt from published results. Run: `node server/division-review.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { divisionReview } from "./divisionReview.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

const division4 = {
  divisionName: "Division 4",
  standings: [
    { name: "James Dixon", played: 2, won: 2, lost: 0, points: 14, legsFor: 10, diff: 8, oneEighties: 1 },
    { name: "Bobby Barnes", played: 2, won: 1, lost: 1, points: 11, legsFor: 9, diff: 2 },
    { name: "Terry Thompson", played: 2, won: 1, lost: 1, points: 10, legsFor: 8, diff: 1 },
    { name: "Riaan Roux", played: 2, won: 1, lost: 1, points: 9, legsFor: 7, diff: 0 },
    { name: "Kieren Hutton", played: 2, won: 1, lost: 1, points: 9, legsFor: 7, diff: 0 },
    { name: "Ben Ward", played: 2, won: 1, lost: 1, points: 7, legsFor: 5, diff: -2 },
    { name: "Stuart Barton", played: 2, won: 0, lost: 2, points: 7, legsFor: 7, diff: -2 },
    { name: "Carl Langridge", played: 2, won: 1, lost: 1, points: 7, legsFor: 5, diff: -4 },
  ],
  fixtures: [
    { week: 2, status: "played", homeName: "Carl Langridge", awayName: "Stuart Barton", homeLegs: 5, awayLegs: 4, homeAvg: 37.75, awayAvg: 36.47, homeCheckout: 40, awayCheckout: 32 },
    { week: 2, status: "played", homeName: "Terry Thompson", awayName: "Riaan Roux", homeLegs: 5, awayLegs: 2, homeAvg: 44.46, awayAvg: 42.78, homeCheckout: 65, awayCheckout: 16 },
    { week: 2, status: "played", homeName: "James Dixon", awayName: "Ben Ward", homeLegs: 5, awayLegs: 0, homeAvg: 52.55, awayAvg: 41.49, home180: 1, away180: 0, homeCheckout: 69, awayCheckout: 0 },
    { week: 2, status: "played", homeName: "Kieren Hutton", awayName: "Bobby Barnes", homeLegs: 5, awayLegs: 4, homeAvg: 46.97, awayAvg: 45.45, homeCheckout: 48, awayCheckout: 120 },
    { week: 3, status: "scheduled", homeName: "Stuart Barton", awayName: "Terry Thompson" },
    { week: 3, status: "scheduled", homeName: "Carl Langridge", awayName: "James Dixon" },
    { week: 3, status: "scheduled", homeName: "Riaan Roux", awayName: "Kieren Hutton" },
    { week: 3, status: "scheduled", homeName: "Ben Ward", awayName: "Bobby Barnes" },
  ],
};

console.log("Division 4 review:");
const review = divisionReview(division4);
for (const paragraph of review.paragraphs) console.log(`  ${paragraph}`);
const text = review.paragraphs.join(" ");
check("title is a headline from the division story", review.title === "DIVISION 4: JAMES DIXON IS TOP, AND BOBBY BARNES IS CLOSE");
check("the recap reads like a column, not a sports desk", !text.includes("From the desk") && !text.includes("desk recap") && text.includes("At 2–0, James Dixon is top"));
check("the division recap uses short paragraphs", review.paragraphs.length >= 6 && review.paragraphs.every((paragraph) => paragraph.length < 280));
check("leader record uses the whole season", text.includes("James Dixon is top after two wins from two"));
check("latest week is the story", text.includes("In week 2 James Dixon put Ben Ward away 5–0"));
check("best average and 180 are only mentioned when saved", text.includes("best average in the division and a 180"));
check("small checkout is the needle", text.includes("A 69 checkout closed it"));
check("last-leg loss can still own the finish", text.includes("Bobby Barnes still left with a 120 checkout") && text.includes("The points went one way. The finish did not."));
check("a close win still gets a line", text.includes("Carl Langridge edged Stuart Barton 5–4"));
check("a routine win still gets a line", text.includes("Terry Thompson beat Riaan Roux 5–2"));
check("the chase is close enough to feel", text.includes("Bobby Barnes is sitting at 1–1, 3 points back"));
check("the close looks ahead without inventing drama", text.includes("Those matches can still rearrange the table") && !text.includes("That's the recap from the desk"));
check("the division recap is more detailed than a one-line result", text.includes("averaging 37.75") && text.includes("A 40 checkout closed it"));
check("the division recap does not reuse the league stock close", !text.includes("The table might look familiar today") && !text.includes("That is a clean sheet, and the table noticed"));
check("next public week is the hook", text.includes("Coming up next: Week 3"));
check("bottom player gets the leader", text.includes("Carl, fresh off that scrape, gets James") && text.includes("direct shot at the leader"));
check("whitewash gets an answer", text.includes("Ben Ward gets Bobby Barnes in second") && text.includes("answer the 5–0"));
check("winless player is named", text.includes("Stuart Barton, still looking for a first win, plays Terry Thompson"));
check("a single meeting is not turned into a rivalry", !text.toLowerCase().includes("rivalry") && !text.includes("split their"));

const hidden = divisionReview({
  ...division4,
  fixtures: division4.fixtures.filter((fixture) => fixture.week === 2),
});
check("an unreleased next week is not named", !hidden.paragraphs.join(" ").includes("Week 3") && hidden.paragraphs.join(" ").includes("Next week is not on the board yet"));

const pending = divisionReview({
  divisionName: "Division 2",
  standings: [
    { name: "Allan Sargent", played: 1, won: 1, lost: 0, points: 7, legsFor: 5, diff: 5 },
    { name: "Danny Robbins", played: 0, won: 0, lost: 0, points: 0, legsFor: 0, diff: 0 },
  ],
  fixtures: [
    { week: 2, status: "played", homeName: "Allan Sargent", awayName: "Ryan morris", homeLegs: 5, awayLegs: 0, homeAvg: 67.7, awayAvg: 54.7, homeCheckout: 66 },
    { week: 2, status: "submitted", homeName: "Danny Robbins", awayName: "Dave akers", homeLegs: 5, awayLegs: 4, homeCheckout: 101, awayCheckout: 80 },
  ],
});
const pendingText = pending.paragraphs.join(" ");
check("unapproved stats are not quoted", !pendingText.includes("5–4") && !pendingText.includes("101") && pendingText.includes("Danny Robbins against Dave akers has not landed yet"));
check("published result still leads", pendingText.includes("Allan Sargent is top after one win from one") && pendingText.includes("put Ryan morris away 5–0"));

const after = divisionReview({
  divisionName: "Division 2",
  standings: [
    { name: "Allan Sargent", played: 2, won: 2, lost: 0, points: 14, legsFor: 10, diff: 8 },
    { name: "Danny Robbins", played: 1, won: 1, lost: 0, points: 7, legsFor: 5, diff: 1 },
  ],
  fixtures: [
    { week: 1, status: "played", homeName: "Allan Sargent", awayName: "Danny Robbins", homeLegs: 5, awayLegs: 3, homeCheckout: 40 },
    { week: 2, status: "played", homeName: "Allan Sargent", awayName: "Ryan morris", homeLegs: 5, awayLegs: 0, homeAvg: 67.7, homeCheckout: 66 },
    { week: 2, status: "played", homeName: "Danny Robbins", awayName: "Dave akers", homeLegs: 5, awayLegs: 4, homeCheckout: 101, awayCheckout: 50 },
  ],
});
const afterText = after.paragraphs.join(" ");
check("a newly published result joins the old record", afterText.includes("Allan Sargent is top after two wins from two"));
check("the story follows the latest published week", afterText.includes("This week Allan Sargent put Ryan morris away 5–0") && !afterText.includes("Danny Robbins 5–3"));

const empty = divisionReview({ divisionName: "Division 6", standings: [], fixtures: [] });
check("a division with no results stays quiet", empty.paragraphs[0].includes("Nothing is on the table yet"));

const noCurrentRows = divisionReview({
  divisionName: "Division X",
  standings: [],
  fixtures: [{ week: 1, status: "played", homeName: "Former Home", awayName: "Former Away", homeLegs: 5, awayLegs: 3 }],
});
const noCurrentRowsText = noCurrentRows.paragraphs.join(" ");
check(
  "a published result without current standings rows still renders",
  noCurrentRows.title === "DIVISION X: AFTER THE LATEST PUBLISHED RESULTS" &&
    noCurrentRowsText.includes("This week Former Home beat Former Away 5–3") &&
    !noCurrentRowsText.includes("undefined")
);

const holidayDivision = divisionReview({
  divisionName: "Division 1",
  now: new Date("2026-12-28T12:00:00.000Z"),
  standings: [
    { name: "Danny Robbins", played: 13, won: 13, lost: 0, points: 91, legsFor: 65, diff: 40 },
    { name: "Tony duggan", played: 13, won: 8, lost: 5, points: 71, legsFor: 50, diff: 10 },
    { name: "Ryan morris", played: 13, won: 7, lost: 6, points: 64, legsFor: 48, diff: 4 },
  ],
  fixtures: [
    { week: 13, weekStart: "2026-12-14", status: "played", homeName: "Danny Robbins", awayName: "Ryan morris", homeLegs: 5, awayLegs: 4, homeAvg: 63.82, awayAvg: 61.1, homeCheckout: 40 },
    { week: 13, weekStart: "2026-12-14", status: "played", homeName: "Tony duggan", awayName: "Guy ashton", homeLegs: 5, awayLegs: 2, homeAvg: 62.3, homeCheckout: 73 },
  ],
});
const holidayDivisionText = holidayDivision.paragraphs.join(" ");
console.log("Holiday division recap:");
for (const paragraph of holidayDivision.paragraphs) console.log(`  ${paragraph}`);
check("the holiday division recap looks ahead to the final week", holidayDivisionText.includes("Play resumes after the holiday break for the final week"));
check("the holiday division recap uses the real resume date", holidayDivisionText.includes("January 4, 2027"));
check("the holiday division recap still quotes the published week", holidayDivisionText.includes("Danny Robbins edged Ryan morris 5–4") && holidayDivisionText.includes("averaging 63.82"));
check("the holiday division recap does not pretend next week is already open", !holidayDivisionText.includes("Next week is not on the board yet"));
check("a last-leg win at the top still carries tension", holidayDivisionText.includes("Danny Robbins had to go to a last leg"));

const rivalryReview = divisionReview({
  divisionName: "Division 4",
  now: new Date("2026-12-16T12:00:00.000Z"),
  standings: [
    { name: "Nathan Wilson", played: 13, won: 9, lost: 4, points: 75, legsFor: 50, diff: 8 },
    { name: "Charlie", played: 12, won: 9, lost: 3, points: 72, legsFor: 48, diff: 10 },
    { name: "jamie hyde", played: 13, won: 9, lost: 4, points: 72, legsFor: 47, diff: 4 },
  ],
  fixtures: [
    { week: 2, status: "played", homeName: "Charlie", awayName: "Nathan Wilson", homeLegs: 5, awayLegs: 4, homeCheckout: 40 },
    { week: 9, status: "played", homeName: "Nathan Wilson", awayName: "Charlie", homeLegs: 5, awayLegs: 3, homeCheckout: 56 },
    { week: 13, weekStart: "2026-12-14", status: "played", homeName: "Nathan Wilson", awayName: "Josh Wells", homeLegs: 5, awayLegs: 2, homeAvg: 36.7, homeCheckout: 50 },
    { week: 13, weekStart: "2026-12-14", status: "played", homeName: "Valerie Smith", awayName: "jamie hyde", homeLegs: 5, awayLegs: 4, homeAvg: 47.78, homeCheckout: 60 },
  ],
});
const rivalryText = rivalryReview.paragraphs.join(" ");
console.log("Rivalry division recap:");
for (const paragraph of rivalryReview.paragraphs) console.log(`  ${paragraph}`);
check("a split head-to-head is named from the published meetings", rivalryText.includes("Nathan Wilson and Charlie have split their 2 published meetings"));
check("the tight chase before the final week carries tension", rivalryText.includes("Charlie is 3 points behind, and only the final week remains after the break") || rivalryText.includes("3 points back"));

console.log("\nApproved result updates the public division review:");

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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-division-review-"));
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
  const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  const adminAt = appJs.indexOf("THE ADMIN");
  const reviewAt = appJs.indexOf("d.review");
  check("the review sits under the division admin box", adminAt !== -1 && reviewAt > adminAt && appJs.includes("review.paragraphs") && appJs.includes("Division column") && !appJs.includes("Division desk recap"));

  const owner = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "GRodman9707@gmail.com", password: "Rodm@n85" },
  });
  check("owner login", owner.status === 200 && owner.data.token);
  const ownerTok = owner.data.token;
  const created = await api(port, "/api/admin/structure/leagues", {
    method: "POST",
    token: ownerTok,
    body: { regionalId: 3, name: "Review Division" },
  });
  const leagueId = created.data.league?.id;
  check("division created", created.status === 200 && leagueId);

  async function addPlayer(name) {
    const slug = name.toLowerCase().replace(/\s+/g, "-");
    const res = await api(port, "/api/auth/register", {
      method: "POST",
      body: { name, email: `${slug}-review@test.com`, password: "pass1234", regional: "international", dartcounterName: `${slug}-review`, avg: 50 },
    });
    check(`register ${name}`, res.status === 200 && res.data.user?.id);
    const placed = await api(port, "/api/admin/place-player", {
      method: "POST",
      token: ownerTok,
      body: { userId: res.data.user.id, leagueId },
    });
    check(`placed ${name}`, placed.status === 200);
    return res.data.user.id;
  }
  const anna = await addPlayer("Anna Review");
  const ben = await addPlayer("Ben Review");
  const cara = await addPlayer("Cara Review");
  const dan = await addPlayer("Dan Review");

  async function addFixture(homeId, awayId, week, date) {
    const made = await api(port, "/api/admin/fixtures", {
      method: "POST",
      token: ownerTok,
      body: { leagueId, homeId, awayId, week, date, season: 1 },
    });
    check(`fixture week ${week}`, made.status === 200 && made.data.fixture?.id);
    return made.data.fixture.id;
  }
  const first = await addFixture(anna, ben, 2, "2026-09-28");
  const second = await addFixture(cara, dan, 2, "2026-09-29");
  await addFixture(ben, anna, 3, "2026-10-05");
  const hiddenId = await addFixture(anna, cara, 4, "2026-10-12");
  check("later week fixture exists", Boolean(hiddenId));

  const before = await api(port, `/api/leagues/${leagueId}`);
  check("no published result yet", (before.data.review?.paragraphs || []).join(" ").includes("Nothing is on the table yet"));

  const approved = await api(port, `/api/admin/fixtures/${first}/result`, {
    method: "POST",
    token: ownerTok,
    body: { homeLegs: 5, awayLegs: 0, homeAvg: 61.2, awayAvg: 44, homeCheckout: 69, homeOneEighties: 1 },
  });
  check("first result published", approved.status === 200 && approved.data.fixture?.status === "played");
  const mid = await api(port, `/api/leagues/${leagueId}`);
  const midText = (mid.data.review?.paragraphs || []).join(" ");
  check("published result appears in the review", midText.includes("Anna Review is top after one win from one") && midText.includes("put Ben Review away 5–0"));
  check("the unpublished score stays out", !midText.includes("Cara Review") || midText.includes("has not landed yet"));
  check("the unreleased week is absent", !midText.includes("week 4") && !midText.includes("Week 4"));

  const secondApproved = await api(port, `/api/admin/fixtures/${second}/result`, {
    method: "POST",
    token: ownerTok,
    body: { homeLegs: 5, awayLegs: 4, homeCheckout: 48, awayCheckout: 120 },
  });
  check("second result published", secondApproved.status === 200);
  const later = await api(port, `/api/leagues/${leagueId}`);
  const laterText = (later.data.review?.paragraphs || []).join(" ");
  check("the new result is added to the review", laterText.includes("120 checkout") && laterText.includes("Cara Review"));
  check("the first published win is still part of the record", laterText.includes("Anna Review is top after one win from one") || laterText.includes("joint top"));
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
console.log("\nAll division review checks passed.");
