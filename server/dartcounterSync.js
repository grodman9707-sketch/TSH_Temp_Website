import { decryptToken } from "./tokenCrypto.js";
import { notePublishedResult } from "./seatInherit.js";
import { getMatchDetail, listVerifiedMatches, matchListId, matchListPlayedAt } from "./dartcounterClient.js";
import { legWinsFromDetail, roundStat, statsFromMatchDetail } from "./dartcounterStats.js";

const LEAGUE_TZ = "Europe/London";
const DEFAULT_BATCH = 5;

export function ensureDartcounterCollections(db) {
  if (!Array.isArray(db.dartcounterConnections)) db.dartcounterConnections = [];
  if (!Array.isArray(db.dartcounterMatches)) db.dartcounterMatches = [];
  return db;
}

export function connectionForPlayer(db, playerId) {
  ensureDartcounterCollections(db);
  return db.dartcounterConnections.find((c) => Number(c.playerId) === Number(playerId)) || null;
}

export function publicDartcounter(db, playerId) {
  const c = connectionForPlayer(db, playerId);
  if (!c) {
    return { connected: false, status: "", dcUserId: null, lastSyncedAt: "", profileUrl: "" };
  }
  const dcUserId = c.dcUserId ?? null;
  return {
    connected: true,
    status: c.status || "active",
    dcUserId,
    lastSyncedAt: c.lastSyncedAt || "",
    profileUrl: dcUserId != null && dcUserId !== "" ? `https://dartcounter.app/profile/${dcUserId}` : "",
  };
}

export function normName(value) {
  return String(value || "").trim().toLowerCase();
}

export function namesMatch(dcName, leagueName) {
  const a = normName(dcName);
  const b = normName(leagueName);
  if (!a || !b) return false;
  if (a === b) return true;
  return b.startsWith(`${a} `) || a.startsWith(`${b} `);
}

export function calendarDay(value, timeZone = "UTC") {
  let date;
  if (typeof value === "number" || /^\d+$/.test(String(value || ""))) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return "";
    date = new Date(n < 1e12 ? n * 1000 : n);
  } else {
    date = new Date(value);
  }
  if (!Number.isFinite(date.getTime())) return "";
  let zone = timeZone || "UTC";
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: zone });
  } catch {
    zone = "UTC";
  }
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = {};
  for (const piece of dtf.formatToParts(date)) parts[piece.type] = piece.value;
  if (!parts.year || !parts.month || !parts.day) return "";
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftIsoDate(iso, days) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function isoDay(value) {
  const date = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
}

export function agreedDateOf(fixture) {
  const skipAccept = fixture?.skipVisitorAccept === true;
  const agreed = fixture?.scheduleStatus === "agreed" || skipAccept;
  if (!agreed) return "";
  const proposed = isoDay(fixture?.proposedDate);
  // Skip-accept matches can be played on the proposed day while fixture.date
  // is still the week start, because visitor accept never copies the date over.
  if (skipAccept && fixture?.scheduleStatus !== "agreed") return proposed;
  return isoDay(fixture?.date) || proposed;
}

function detailUsers(detail) {
  const listed = Array.isArray(detail?.users) ? detail.users.filter((u) => !u?.is_cpu) : [];
  if (listed.length) return listed;
  const ids = Array.isArray(detail?.user_ids) ? detail.user_ids : [];
  return ids.map((id) => ({ user_id: id, player_name: "" }));
}

export function sideMatches(users, dcId, leagueName) {
  const rows = Array.isArray(users) ? users : [];
  if (dcId != null && dcId !== "") return rows.some((u) => String(u.user_id) === String(dcId));
  return rows.some((u) => namesMatch(u.player_name, leagueName));
}

export function isLeagueFormat(detail) {
  const settings = detail?.settings || {};
  return Number(settings.start_score) === 501 && settings.is_best_of === true && settings.has_sets !== true && Number(settings.goal_amount) === 9;
}

export function detailMatchesFixture(detail, { homeDcId, awayDcId, homeName, awayName, agreedDate, timeZone } = {}) {
  if (!isLeagueFormat(detail)) return false;
  const users = detailUsers(detail);
  if (users.length !== 2) return false;
  if (!sideMatches(users, homeDcId, homeName)) return false;
  if (!sideMatches(users, awayDcId, awayName)) return false;
  const played = detail?.finished_at || detail?.started_at;
  return calendarDay(played, timeZone || LEAGUE_TZ) === String(agreedDate || "");
}

function userById(db, id) {
  return (db.users || []).find((u) => Number(u.id) === Number(id)) || null;
}

export function agreedFixturesForPlayer(db, playerId, now = new Date()) {
  return (db.fixtures || []).filter((fixture) => {
    const involved = Number(fixture.homeId) === Number(playerId) || Number(fixture.awayId) === Number(playerId);
    const agreedDate = agreedDateOf(fixture);
    if (!involved || !agreedDate) return false;
    if (
      fixture.status === "played" &&
      fixture.dartcounter?.flagged &&
      fixture.dartcounter.agreedDate === agreedDate &&
      fixture.dartcounter.matchId
    ) {
      return false;
    }
    const zone = fixture.proposedTz || LEAGUE_TZ;
    return agreedDate <= calendarDay(now, zone);
  });
}

function playedMs(value) {
  if (typeof value === "number" || /^\d+$/.test(String(value || ""))) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n < 1e12 ? n * 1000 : n;
  }
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function dcIdForSide(users, dcId, leagueName) {
  if (dcId != null && dcId !== "") {
    const hit = users.find((u) => String(u.user_id) === String(dcId));
    if (hit) return hit.user_id;
  }
  return users.find((u) => namesMatch(u.player_name, leagueName))?.user_id ?? null;
}

function playerSummary(detail, leagueUser, dcId) {
  const users = detailUsers(detail);
  const listed = users.find((u) => String(u.user_id) === String(dcId));
  const stats = statsFromMatchDetail(detail, dcId);
  return {
    playerId: leagueUser?.id ?? null,
    dcUserId: dcId ?? null,
    name: listed?.player_name || leagueUser?.dartcounterName || leagueUser?.name || "",
    result: listed?.result || "",
    legs: legWinsFromDetail(detail, dcId),
    threeDartAvg: roundStat(stats.threeDartAvg),
    oneEighties: stats.oneEighties,
    highestScore: stats.highestScore,
    checkoutPercent: roundStat(stats.checkoutPercent, 1),
    stats,
  };
}

function dropUnscopedMatches(db) {
  db.dartcounterMatches = (db.dartcounterMatches || []).filter((row) => row?.fixtureId != null && row.flagged);
}

function recordLeagueMatch(db, fixture, detail, homeUser, awayUser, homeDcId, awayDcId, nowIso) {
  const users = detailUsers(detail);
  const homeId = dcIdForSide(users, homeDcId, homeUser?.dartcounterName || homeUser?.name);
  const awayId = dcIdForSide(users, awayDcId, awayUser?.dartcounterName || awayUser?.name);
  const home = playerSummary(detail, homeUser, homeId);
  const away = playerSummary(detail, awayUser, awayId);
  const agreedDate = agreedDateOf(fixture);
  fixture.dartcounter = {
    flagged: true,
    matchId: String(detail.id ?? ""),
    agreedDate,
    recordedAt: nowIso,
    finishedAt: detail.finished_at || detail.started_at || "",
    home: { ...home, stats: undefined },
    away: { ...away, stats: undefined },
  };
  const row = {
    fixtureId: fixture.id,
    dcMatchId: String(detail.id ?? ""),
    playedAt: fixture.dartcounter.finishedAt,
    agreedDate,
    flagged: true,
    homeName: homeUser?.name || home.name,
    awayName: awayUser?.name || away.name,
    score: `${home.legs}-${away.legs}`,
    stats: home.stats,
    syncedAt: nowIso,
  };
  const existing = db.dartcounterMatches.find((m) => Number(m.fixtureId) === Number(fixture.id));
  applyDartcounterLeagueResult(fixture, home, away, agreedDate, nowIso);
  if (existing) {
    Object.assign(existing, row);
    return { updated: true };
  }
  db.dartcounterMatches.push(row);
  return { created: true };
}

function validBestOfNine(homeLegs, awayLegs) {
  const home = Number(homeLegs);
  const away = Number(awayLegs);
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) return false;
  if (home > 5 || away > 5 || home + away > 9) return false;
  if (home === 5 && away === 5) return false;
  return home === 5 || away === 5;
}

function highestCheckout(stats) {
  const values = Array.isArray(stats?.checkoutValues) ? stats.checkoutValues.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  return values.length ? Math.max(...values) : 0;
}

function applyDartcounterLeagueResult(fixture, home, away, agreedDate, nowIso) {
  if (!fixture || ["played", "submitted", "pending_verify"].includes(fixture.status)) return false;
  if (!validBestOfNine(home?.legs, away?.legs)) return false;
  fixture.homeLegs = Number(home.legs);
  fixture.awayLegs = Number(away.legs);
  fixture.homeAvg = Number(home.threeDartAvg) || 0;
  fixture.awayAvg = Number(away.threeDartAvg) || 0;
  fixture.homeCheckout = highestCheckout(home.stats);
  fixture.awayCheckout = highestCheckout(away.stats);
  fixture.topCheckout = Math.max(fixture.homeCheckout, fixture.awayCheckout);
  fixture.home180 = Number(home.oneEighties) || 0;
  fixture.away180 = Number(away.oneEighties) || 0;
  fixture.homeOneEighties = fixture.home180;
  fixture.awayOneEighties = fixture.away180;
  fixture.oneEighties = fixture.home180 + fixture.away180;
  if (agreedDate) fixture.date = agreedDate;
  if (fixture.proposedTime) fixture.time = fixture.proposedTime;
  fixture.status = "played";
  fixture.confirmedAt = nowIso;
  fixture.resultSource = "dartcounter";
  notePublishedResult(fixture, false);
  fixture.extractedStats = fixture.extractedStats ? { ...fixture.extractedStats, pending: false } : null;
  return true;
}

function markReconnect(connection) {
  connection.status = "needs_reconnect";
  connection.syncQueue = [];
}

function isUnauthorized(err) {
  return err?.code === "DC_UNAUTHORIZED" || err?.status === 401;
}

function emptySummary(extra = {}) {
  return { done: true, imported: 0, updated: 0, skipped: 0, remaining: 0, needsReconnect: false, error: "", message: "", ...extra };
}

export async function syncPlayerBatch(db, playerId, { fetchImpl, now = new Date(), batchSize = DEFAULT_BATCH } = {}) {
  ensureDartcounterCollections(db);
  dropUnscopedMatches(db);
  const connection = connectionForPlayer(db, playerId);
  if (!connection) return emptySummary({ error: "DartCounter is not connected" });
  if (connection.status === "needs_reconnect") {
    return emptySummary({ needsReconnect: true, error: "Reconnect DartCounter" });
  }

  let token;
  try {
    token = decryptToken(connection.tokenCipher);
  } catch {
    markReconnect(connection);
    return emptySummary({ needsReconnect: true, error: "Reconnect DartCounter" });
  }

  try {
    const legacy = !Array.isArray(connection.syncQueue) || connection.syncQueue.some((item) => !item?.fixtureId);
    if (legacy || !connection.syncQueue.length) {
      connection.syncQueue = agreedFixturesForPlayer(db, playerId, now).map((fixture) => ({ fixtureId: fixture.id, offset: 0 }));
    }
    if (!connection.syncQueue.length) {
      connection.lastSyncedAt = now.toISOString();
      return emptySummary({
        message: "No agreed league match to check. A result is recorded only for a 501 best of 9 game between the two players on the agreed date.",
      });
    }

    const item = connection.syncQueue[0];
    const fixture = (db.fixtures || []).find((f) => Number(f.id) === Number(item.fixtureId));
    const agreedDate = fixture ? agreedDateOf(fixture) : "";
    if (!fixture || !agreedDate) {
      connection.syncQueue = connection.syncQueue.slice(1);
      return emptySummary({ done: connection.syncQueue.length === 0, skipped: 1, remaining: connection.syncQueue.length });
    }

    const homeUser = userById(db, fixture.homeId);
    const awayUser = userById(db, fixture.awayId);
    const homeConn = connectionForPlayer(db, fixture.homeId);
    const awayConn = connectionForPlayer(db, fixture.awayId);
    const zone = fixture.proposedTz || LEAGUE_TZ;
    const fromDate = shiftIsoDate(agreedDate, -1);
    const toDate = shiftIsoDate(agreedDate, 1);
    const listed = await listVerifiedMatches(token, { fromDate, toDate, fetchImpl });
    const startMs = playedMs(fixture.startAt);
    const ordered = listed
      .map((row) => ({ id: matchListId(row), playedAt: matchListPlayedAt(row) }))
      .filter((row) => row.id != null && row.id !== "")
      .sort((a, b) => Math.abs(playedMs(a.playedAt) - startMs) - Math.abs(playedMs(b.playedAt) - startMs));

    const limit = Math.max(1, batchSize);
    const offset = Number(item.offset) || 0;
    const slice = ordered.slice(offset, offset + limit);
    const nowIso = now.toISOString();
    const summary = emptySummary({ done: false, remaining: connection.syncQueue.length });
    let found = null;

    for (const candidate of slice) {
      try {
        const detail = await getMatchDetail(token, candidate.id, { fetchImpl });
        const matches = detailMatchesFixture(detail, {
          homeDcId: homeConn?.dcUserId,
          awayDcId: awayConn?.dcUserId,
          homeName: homeUser?.dartcounterName || homeUser?.name,
          awayName: awayUser?.dartcounterName || awayUser?.name,
          agreedDate,
          timeZone: zone,
        });
        if (matches) {
          found = detail;
          break;
        }
        summary.skipped += 1;
      } catch (err) {
        if (isUnauthorized(err)) throw err;
        summary.skipped += 1;
        console.error(`DartCounter match ${candidate.id} skipped for fixture ${fixture.id}: ${err?.code || err?.message || "error"}`);
      }
    }

    if (found) {
      const saved = recordLeagueMatch(db, fixture, found, homeUser, awayUser, homeConn?.dcUserId, awayConn?.dcUserId, nowIso);
      if (saved.created) summary.imported += 1;
      else summary.updated += 1;
      connection.syncQueue = connection.syncQueue.slice(1);
      summary.message = "League match recorded for the agreed date.";
    } else if (offset + slice.length >= ordered.length) {
      connection.syncQueue = connection.syncQueue.slice(1);
      summary.message = "No 501 best of 9 DartCounter game between these league players on the agreed date.";
    } else {
      item.offset = offset + slice.length;
      summary.message = "Checking DartCounter games from the agreed date…";
    }

    summary.remaining = connection.syncQueue.length;
    summary.done = connection.syncQueue.length === 0;
    if (summary.done) connection.lastSyncedAt = nowIso;
    return summary;
  } catch (err) {
    if (isUnauthorized(err)) {
      markReconnect(connection);
      return emptySummary({ needsReconnect: true, error: "Reconnect DartCounter" });
    }
    console.error(`DartCounter sync failed for player ${playerId}: ${err?.code || err?.message || "error"}`);
    return emptySummary({ error: "Could not reach DartCounter. Try again in a moment." });
  }
}

export async function syncAllConnectedPlayers(db, { fetchImpl, now = new Date(), batchSize = DEFAULT_BATCH } = {}) {
  ensureDartcounterCollections(db);
  const results = [];
  const players = db.dartcounterConnections.filter((c) => c.status === "active");
  for (const connection of players) {
    let guard = 0;
    const totals = { playerId: connection.playerId, imported: 0, updated: 0, skipped: 0, needsReconnect: false, error: "" };
    try {
      while (guard < 500) {
        guard += 1;
        const last = await syncPlayerBatch(db, connection.playerId, { fetchImpl, now, batchSize });
        totals.imported += last.imported || 0;
        totals.updated += last.updated || 0;
        totals.skipped += last.skipped || 0;
        totals.needsReconnect = Boolean(last.needsReconnect);
        totals.error = last.error || "";
        if (last.done) break;
      }
    } catch (err) {
      totals.error = "Could not reach DartCounter. Try again in a moment.";
      console.error(`DartCounter sync failed for player ${connection.playerId}: ${err?.code || err?.message || "error"}`);
    }
    results.push(totals);
  }
  return results;
}
