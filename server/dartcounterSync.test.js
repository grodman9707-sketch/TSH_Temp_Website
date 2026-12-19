// League-fixture DartCounter sync. Run: `node server/dartcounterSync.test.js`
import { encryptToken } from "./tokenCrypto.js";
import { agreedDateOf, detailMatchesFixture, isLeagueFormat, syncAllConnectedPlayers, syncPlayerBatch } from "./dartcounterSync.js";

process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL - ${name}`);
  }
}

function leagueDetail({ id = "100", finished = "2026-04-01T18:30:00.000Z", homeId = 7, awayId = 8, homeName = "Home Player", awayName = "Away Player" } = {}) {
  return {
    id,
    finished_at: finished,
    started_at: finished,
    user_ids: [homeId, awayId],
    users: [
      { user_id: homeId, player_name: homeName, result: "won" },
      { user_id: awayId, player_name: awayName, result: "lost" },
    ],
    settings: { start_score: 501, is_best_of: true, has_sets: false, goal_amount: 9 },
    legs: [
      {
        users: [
          {
            user_id: homeId,
            turns: [
              { total_score: 180, remaining: 321, throws: [{ number: 20, multiplier: 3 }] },
              { total_score: 141, remaining: 0, throws: [{ number: 20, multiplier: 3 }, { number: 19, multiplier: 3 }, { number: 12, multiplier: 2 }] },
            ],
          },
          { user_id: awayId, turns: [{ total_score: 100, remaining: 401, throws: [] }] },
        ],
      },
    ],
  };
}

function baseDb(status = "active") {
  return {
    users: [
      { id: 1, name: "Home League", dartcounterName: "Home Player" },
      { id: 2, name: "Away League", dartcounterName: "Away Player" },
    ],
    fixtures: [
      {
        id: 4,
        homeId: 1,
        awayId: 2,
        status: "scheduled",
        scheduleStatus: "agreed",
        date: "2026-04-01",
        proposedTz: "Europe/London",
        startAt: "2026-04-01T18:00:00.000Z",
      },
    ],
    dartcounterConnections: [
      { playerId: 1, dcUserId: 7, tokenCipher: encryptToken("tok-1"), status, lastSyncedAt: "" },
      { playerId: 2, dcUserId: 8, tokenCipher: encryptToken("tok-2"), status: "active", lastSyncedAt: "" },
    ],
    dartcounterMatches: [],
  };
}

function mockFetch(plan) {
  return async (url, opts = {}) => {
    const hit = plan({ url: String(url), method: opts.method || "GET", headers: opts.headers || {} });
    return {
      status: hit.status || 200,
      ok: (hit.status || 200) >= 200 && (hit.status || 200) < 300,
      json: async () => hit.body,
    };
  };
}

const hit = leagueDetail();
check(
  "pair on the agreed London date matches",
  detailMatchesFixture(hit, { homeDcId: 7, awayDcId: 8, agreedDate: "2026-04-01", timeZone: "Europe/London" })
);
check(
  "a different day does not match",
  detailMatchesFixture(leagueDetail({ finished: "2026-04-02T18:30:00.000Z" }), {
    homeDcId: 7,
    awayDcId: 8,
    agreedDate: "2026-04-01",
    timeZone: "Europe/London",
  }) === false
);
check("501 best of 9 is the league format", isLeagueFormat(hit));
check(
  "a best of 7 game on the agreed date is not recorded",
  detailMatchesFixture(
    { ...hit, settings: { start_score: 501, is_best_of: true, has_sets: false, goal_amount: 7 } },
    { homeDcId: 7, awayDcId: 8, agreedDate: "2026-04-01", timeZone: "Europe/London" }
  ) === false
);
check(
  "best of 7 is not recorded",
  isLeagueFormat({ settings: { start_score: 501, is_best_of: true, has_sets: false, goal_amount: 7 } }) === false
);
check(
  "301 is not recorded",
  isLeagueFormat({ settings: { start_score: 301, is_best_of: true, has_sets: false, goal_amount: 9 } }) === false
);
check(
  "a third player does not match",
  detailMatchesFixture(leagueDetail({ awayId: 99 }), { homeDcId: 7, awayDcId: 8, agreedDate: "2026-04-01", timeZone: "Europe/London" }) === false
);

const listThenDetail = mockFetch(({ url }) => {
  if (/\/matches\/[^/?]+/.test(url)) return { status: 200, body: hit };
  return { status: 200, body: { data: [{ id: "100", created_at: "2026-04-01T18:30:00.000Z" }, { id: "other", created_at: "2026-04-01T12:00:00.000Z" }], last_page: 1 } };
});

const db = baseDb();
db.dartcounterMatches.push({ playerId: 1, dcMatchId: "old-personal", flagged: false });
const first = await syncPlayerBatch(db, 1, { fetchImpl: listThenDetail, now: new Date("2026-04-01T20:00:00.000Z"), batchSize: 5 });
check("records the agreed league match", first.imported === 1 && db.dartcounterMatches.length === 1 && db.dartcounterMatches[0].fixtureId === 4);
check("flags the fixture and keeps the leg score", db.fixtures[0].dartcounter.flagged === true && db.fixtures[0].dartcounter.home.legs === 1);
check("an incomplete mock score does not mark the fixture played", db.fixtures[0].status === "scheduled");
check("drops personal matches that are not league fixtures", db.dartcounterMatches.every((row) => row.flagged && row.fixtureId));

const second = await syncPlayerBatch(db, 1, { fetchImpl: listThenDetail, now: new Date("2026-04-02T20:00:00.000Z"), batchSize: 5 });
check("does not record the same fixture twice", second.imported === 0 && db.dartcounterMatches.length === 1);

delete db.fixtures[0].dartcounter;
const again = await syncPlayerBatch(db, 1, { fetchImpl: listThenDetail, now: new Date("2026-04-02T21:00:00.000Z"), batchSize: 5 });
check("re-sync updates the fixture row", again.updated === 1 && db.dartcounterMatches.length === 1);

const wrongDay = baseDb();
const wrongDayFetch = mockFetch(({ url }) => {
  if (/\/matches\/[^/?]+/.test(url)) return { status: 200, body: leagueDetail({ finished: "2026-03-30T18:30:00.000Z" }) };
  return { status: 200, body: { data: [{ id: "100", created_at: "2026-03-30T18:30:00.000Z" }], last_page: 1 } };
});
const missed = await syncPlayerBatch(wrongDay, 1, { fetchImpl: wrongDayFetch, now: new Date("2026-04-01T20:00:00.000Z") });
check("ignores a game that is not on the agreed date", missed.imported === 0 && !wrongDay.fixtures[0].dartcounter);

const proposed = baseDb();
proposed.fixtures[0].scheduleStatus = "proposed";
let proposedCalls = 0;
const proposedFetch = mockFetch(() => {
  proposedCalls += 1;
  return { status: 200, body: { data: [], last_page: 1 } };
});
const notAgreed = await syncPlayerBatch(proposed, 1, { fetchImpl: proposedFetch, now: new Date("2026-04-01T20:00:00.000Z") });
check("a proposed time is not checked", notAgreed.imported === 0 && proposedCalls === 0);

check(
  "skip-accept uses the proposed play date while fixture.date is still the week start",
  agreedDateOf({
    scheduleStatus: "proposed",
    skipVisitorAccept: true,
    date: "2026-12-14",
    proposedDate: "2026-12-18",
  }) === "2026-12-18"
);
check(
  "skip-accept without a proposed date is not treated as the week start",
  agreedDateOf({
    scheduleStatus: null,
    skipVisitorAccept: true,
    date: "2026-12-14",
    proposedDate: "",
  }) === ""
);
check(
  "an agreed fixture still uses the stored match date",
  agreedDateOf({
    scheduleStatus: "agreed",
    skipVisitorAccept: false,
    date: "2026-12-18",
    proposedDate: "2026-12-18",
  }) === "2026-12-18"
);

const skipAccept = baseDb();
skipAccept.fixtures[0] = {
  ...skipAccept.fixtures[0],
  scheduleStatus: "proposed",
  skipVisitorAccept: true,
  date: "2026-03-30",
  proposedDate: "2026-04-01",
  proposedTz: "America/New_York",
  startAt: "2026-04-02T00:00:00.000Z",
};
const skipHit = leagueDetail({ finished: "2026-04-02T00:30:00.000Z" });
let skipListedFrom = "";
const skipFetch = mockFetch(({ url }) => {
  if (/\/matches\/[^/?]+/.test(url)) return { status: 200, body: skipHit };
  skipListedFrom = new URL(url).searchParams.get("from_date") || "";
  return { status: 200, body: { data: [{ id: "100", created_at: "2026-04-02T00:30:00.000Z" }], last_page: 1 } };
});
const skipSynced = await syncPlayerBatch(skipAccept, 1, {
  fetchImpl: skipFetch,
  now: new Date("2026-04-02T01:00:00.000Z"),
});
check(
  "skip-accept sync looks up the proposed play date",
  skipListedFrom === "2026-03-31" && skipSynced.imported === 1 && skipAccept.fixtures[0].dartcounter?.agreedDate === "2026-04-01"
);

const named = baseDb();
named.dartcounterConnections = named.dartcounterConnections.filter((c) => c.playerId === 1);
const namedFetch = mockFetch(({ url }) => {
  if (/\/matches\/[^/?]+/.test(url)) return { status: 200, body: hit };
  return { status: 200, body: { data: [{ id: "100" }], last_page: 1 } };
});
const byName = await syncPlayerBatch(named, 1, { fetchImpl: namedFetch, now: new Date("2026-04-01T20:00:00.000Z") });
check("opponent can match by DartCounter name when they have not connected", byName.imported === 1);

const unauthorized = mockFetch(() => ({ status: 401, body: { message: "expired" } }));
const db401 = baseDb();
const expired = await syncPlayerBatch(db401, 1, { fetchImpl: unauthorized, now: new Date("2026-04-01T20:00:00.000Z") });
check("401 marks needs_reconnect", expired.needsReconnect === true && db401.dartcounterConnections[0].status === "needs_reconnect");

const mixed = baseDb();
mixed.dartcounterConnections[1].status = "needs_reconnect";
const all = await syncAllConnectedPlayers(mixed, { fetchImpl: listThenDetail, now: new Date("2026-04-01T20:00:00.000Z") });
check("cron skips players who need reconnect", all.length === 1 && all[0].playerId === 1 && all[0].imported === 1);

let listPages = 0;
const paged = mockFetch(({ url }) => {
  if (/\/matches\/[^/?]+/.test(url)) return { status: 200, body: hit };
  listPages += 1;
  const page = /page=2/.test(url) ? 2 : 1;
  return { status: 200, body: { data: [{ id: page === 1 ? "100" : "200" }], last_page: 2 } };
});
const dbPages = baseDb();
const pagedResult = await syncPlayerBatch(dbPages, 1, { fetchImpl: paged, now: new Date("2026-04-01T20:00:00.000Z"), batchSize: 5 });
check("lists every page in the agreed-date window", listPages === 2 && pagedResult.imported === 1);

function finishedLeg(winnerId, loserId) {
  return {
    winner_id: winnerId,
    users: [
      { user_id: winnerId, turns: [{ total_score: 40, remaining_score: 0, throws: [{ number: 20, multiplier: 2 }] }] },
      { user_id: loserId, turns: [{ total_score: 26, remaining_score: 475, throws: [] }] },
    ],
  };
}

const fullDetail = {
  ...leagueDetail(),
  users: [
    { id: 11, user_id: 7, player_name: "Home Player", result: "won", total_score_legs: 5 },
    { id: 12, user_id: 8, player_name: "Away Player", result: "lost", total_score_legs: 3 },
  ],
  legs: [
    finishedLeg(7, 8),
    finishedLeg(8, 7),
    finishedLeg(7, 8),
    finishedLeg(8, 7),
    finishedLeg(7, 8),
    finishedLeg(8, 7),
    finishedLeg(7, 8),
    finishedLeg(7, 8),
  ],
};
const fullFetch = mockFetch(({ url }) => {
  if (/\/matches\/[^/?]+/.test(url)) return { status: 200, body: fullDetail };
  return { status: 200, body: { data: [{ id: "100", created_at: "2026-04-01T18:30:00.000Z" }], last_page: 1 } };
});
const scored = baseDb();
const scoredResult = await syncPlayerBatch(scored, 1, { fetchImpl: fullFetch, now: new Date("2026-04-01T20:00:00.000Z") });
check(
  "a finished DartCounter match writes legs, marks played, and stores the table stats",
  scoredResult.imported === 1 &&
    scored.fixtures[0].status === "played" &&
    scored.fixtures[0].homeLegs === 5 &&
    scored.fixtures[0].awayLegs === 3 &&
    scored.fixtures[0].homeAvg > 0 &&
    scored.fixtures[0].date === "2026-04-01"
);

const repair = baseDb();
repair.fixtures[0].dartcounter = {
  flagged: true,
  matchId: "100",
  agreedDate: "2026-04-01",
  home: { legs: 0 },
  away: { legs: 0 },
};
repair.dartcounterMatches = [{ fixtureId: 4, dcMatchId: "100", flagged: true, score: "0-0" }];
const repaired = await syncPlayerBatch(repair, 1, { fetchImpl: fullFetch, now: new Date("2026-04-01T21:00:00.000Z") });
check(
  "a previously flagged 0-0 DartCounter match is repaired onto the table",
  repaired.updated === 1 && repair.fixtures[0].status === "played" && repair.fixtures[0].homeLegs === 5 && repair.fixtures[0].awayLegs === 3
);

if (failures) {
  console.error(`${failures} dartcounter sync test(s) failed`);
  process.exit(1);
}
console.log("dartcounter sync tests passed");
