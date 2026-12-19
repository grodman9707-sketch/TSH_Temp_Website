function asNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function sameUser(a, b) {
  return String(a ?? "") === String(b ?? "");
}

export function turnRemaining(turn) {
  if (turn?.remaining_score != null && turn.remaining_score !== "") {
    const n = Number(turn.remaining_score);
    if (Number.isFinite(n)) return n;
  }
  if (turn?.remaining != null && turn.remaining !== "") {
    const n = Number(turn.remaining);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function matchUserFor(detail, dcUserId) {
  const users = Array.isArray(detail?.users) ? detail.users : [];
  return users.find((u) => sameUser(u?.user_id, dcUserId) || sameUser(u?.id, dcUserId)) || null;
}

function legPlayer(leg, dcUserId) {
  const users = Array.isArray(leg?.users) ? leg.users : [];
  const nested = users.find((u) => sameUser(u?.user_id, dcUserId) || sameUser(u?.id, dcUserId));
  if (nested) return nested;
  const turns = Array.isArray(leg?.turns) ? leg.turns : [];
  const mine = turns.filter((turn) => sameUser(turn?.match_user_id, dcUserId) || sameUser(turn?.user_id, dcUserId));
  if (!mine.length) return null;
  return { user_id: dcUserId, turns: mine };
}

function throwsForTurn(turn) {
  return Array.isArray(turn?.throws) ? turn.throws : [];
}

function dartCount(turn) {
  const throws = throwsForTurn(turn);
  return throws.length > 0 ? throws.length : 3;
}

export function emptyMatchStats() {
  return {
    oneEighties: 0,
    scores140: 0,
    scores100: 0,
    firstNineSum: 0,
    firstNineTurns: 0,
    firstNineAvg: 0,
    highestScore: 0,
    checkoutAttempts: 0,
    checkoutHits: 0,
    checkoutPercent: 0,
    checkoutValues: [],
    heatmap: {},
    legsWon: 0,
    totalScored: 0,
    dartsThrown: 0,
    threeDartAvg: 0,
  };
}

export function statsFromMatchDetail(detail, dcUserId) {
  const out = emptyMatchStats();
  const startScore = asNumber(detail?.settings?.start_score) || 501;
  const legs = Array.isArray(detail?.legs) ? detail.legs : [];

  for (const leg of legs) {
    const me = legPlayer(leg, dcUserId);
    if (!me) continue;

    out.legsWon += asNumber(me.legs_won);
    const turns = Array.isArray(me.turns) ? me.turns : [];
    let remainingBefore = startScore;

    for (let i = 0; i < turns.length; i += 1) {
      const turn = turns[i] || {};
      const total = asNumber(turn.total_score);
      const recordedRemaining = turnRemaining(turn);
      const remainingAfter = recordedRemaining != null ? recordedRemaining : remainingBefore - total;

      if (total === 180) out.oneEighties += 1;
      if (total >= 140) out.scores140 += 1;
      if (total >= 100) out.scores100 += 1;
      if (total > out.highestScore) out.highestScore = total;

      if (i < 3) {
        out.firstNineSum += total;
        out.firstNineTurns += 1;
      }

      if (remainingBefore > 0 && remainingBefore <= 170) {
        out.checkoutAttempts += 1;
        if (remainingAfter === 0) {
          out.checkoutHits += 1;
          out.checkoutValues.push(remainingBefore);
        }
      }

      for (const dart of throwsForTurn(turn)) {
        const number = asNumber(dart?.number);
        const multiplier = asNumber(dart?.multiplier) || 1;
        const key = `${number}_${multiplier}`;
        out.heatmap[key] = (out.heatmap[key] || 0) + 1;
      }

      out.totalScored += total;
      out.dartsThrown += dartCount(turn);
      remainingBefore = remainingAfter;
    }
  }

  out.firstNineAvg = out.firstNineTurns ? out.firstNineSum / out.firstNineTurns : 0;
  out.checkoutPercent = out.checkoutAttempts ? (out.checkoutHits / out.checkoutAttempts) * 100 : 0;
  out.threeDartAvg = out.dartsThrown ? (out.totalScored / out.dartsThrown) * 3 : 0;
  if (!out.legsWon) out.legsWon = legWinsFromDetail(detail, dcUserId);
  return out;
}

export function mergeMatchStats(into, piece) {
  const out = into && typeof into === "object" ? into : emptyMatchStats();
  const add = piece && typeof piece === "object" ? piece : emptyMatchStats();
  out.oneEighties += asNumber(add.oneEighties);
  out.scores140 += asNumber(add.scores140);
  out.scores100 += asNumber(add.scores100);
  out.firstNineSum += asNumber(add.firstNineSum);
  out.firstNineTurns += asNumber(add.firstNineTurns);
  out.highestScore = Math.max(asNumber(out.highestScore), asNumber(add.highestScore));
  out.checkoutAttempts += asNumber(add.checkoutAttempts);
  out.checkoutHits += asNumber(add.checkoutHits);
  out.checkoutValues = [...(out.checkoutValues || []), ...(add.checkoutValues || [])];
  out.heatmap = { ...(out.heatmap || {}) };
  for (const [key, count] of Object.entries(add.heatmap || {})) {
    out.heatmap[key] = (out.heatmap[key] || 0) + asNumber(count);
  }
  out.legsWon += asNumber(add.legsWon);
  out.totalScored += asNumber(add.totalScored);
  out.dartsThrown += asNumber(add.dartsThrown);
  out.firstNineAvg = out.firstNineTurns ? out.firstNineSum / out.firstNineTurns : 0;
  out.checkoutPercent = out.checkoutAttempts ? (out.checkoutHits / out.checkoutAttempts) * 100 : 0;
  out.threeDartAvg = out.dartsThrown ? (out.totalScored / out.dartsThrown) * 3 : 0;
  return out;
}

export function aggregateMatchStats(rows) {
  return (Array.isArray(rows) ? rows : []).reduce((acc, row) => mergeMatchStats(acc, row?.stats || row), emptyMatchStats());
}

export function roundStat(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function publicStats(stats) {
  const s = stats && typeof stats === "object" ? stats : emptyMatchStats();
  return {
    threeDartAvg: roundStat(s.threeDartAvg),
    firstNineAvg: roundStat(s.firstNineAvg),
    oneEighties: asNumber(s.oneEighties),
    scores140: asNumber(s.scores140),
    scores100: asNumber(s.scores100),
    checkoutPercent: roundStat(s.checkoutPercent, 1),
    checkoutHits: asNumber(s.checkoutHits),
    checkoutAttempts: asNumber(s.checkoutAttempts),
    highestScore: asNumber(s.highestScore),
    legsWon: asNumber(s.legsWon),
    matches: 0,
  };
}

export function legWinsFromDetail(detail, dcUserId) {
  const listed = matchUserFor(detail, dcUserId);
  if (listed && listed.total_score_legs != null && listed.total_score_legs !== "") {
    const scored = Number(listed.total_score_legs);
    if (Number.isFinite(scored)) return scored;
  }
  let wins = 0;
  const legs = Array.isArray(detail?.legs) ? detail.legs : [];
  for (const leg of legs) {
    const me = legPlayer(leg, dcUserId);
    if (leg?.winner_id != null && (sameUser(leg.winner_id, dcUserId) || sameUser(leg.winner_id, listed?.id) || sameUser(leg.winner_id, me?.id))) {
      wins += 1;
      continue;
    }
    if (asNumber(me?.legs_won) > 0) {
      wins += asNumber(me.legs_won);
      continue;
    }
    const turns = Array.isArray(me?.turns) ? me.turns : [];
    const last = turns[turns.length - 1];
    if (turnRemaining(last) === 0) wins += 1;
  }
  return wins;
}

export function publicSyncedMatch(row) {
  const stats = row?.stats || emptyMatchStats();
  return {
    dcMatchId: row?.dcMatchId ?? "",
    fixtureId: row?.fixtureId ?? null,
    agreedDate: row?.agreedDate || "",
    playedAt: row?.playedAt || "",
    homeName: row?.homeName || "",
    awayName: row?.awayName || "",
    score: row?.score || "",
    threeDartAvg: roundStat(stats.threeDartAvg),
    firstNineAvg: roundStat(stats.firstNineAvg),
    oneEighties: asNumber(stats.oneEighties),
    highestScore: asNumber(stats.highestScore),
    checkoutPercent: roundStat(stats.checkoutPercent, 1),
    legsWon: asNumber(stats.legsWon),
  };
}
