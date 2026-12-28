/** Tension and rivalry lines, only from published results and the table.
 *
 * There is no separate rivalry feature in the league data. A rivalry is named
 * only when two players have at least two published meetings and the series is
 * split, or both meetings went to a last leg.
 */

function clean(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function pairKey(a, b) {
  return [clean(a), clean(b)].sort().join("|");
}

function involves(match, name) {
  const key = clean(name);
  if (typeof match?.involves === "function") return match.involves(key);
  return key === clean(match?.home) || key === clean(match?.away);
}

export function publishedMeetings(played) {
  const pairs = new Map();
  for (const match of played || []) {
    const home = clean(match.home);
    const away = clean(match.away);
    if (!home || !away || home === "Bye" || away === "Bye") continue;
    const key = pairKey(home, away);
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(match);
  }
  return pairs;
}

export function rivalryForPair(played, a, b) {
  const left = clean(a);
  const right = clean(b);
  if (!left || !right || left === right) return null;
  const games = (played || []).filter((match) => involves(match, left) && involves(match, right));
  if (games.length < 2) return null;
  const wins = { [left]: 0, [right]: 0 };
  for (const match of games) {
    if (wins[match.winner] != null) wins[match.winner] += 1;
  }
  const split = wins[left] > 0 && wins[right] > 0;
  const bothClose = games.every((match) => match.decider);
  if (!split && !bothClose) return null;
  return {
    a: left,
    b: right,
    games,
    winsA: wins[left],
    winsB: wins[right],
    split,
    bothClose,
  };
}

export function featuredRivalry({ played, weekPlayed, rows, leaders }) {
  const names = (rows || []).map((row) => clean(row.name)).filter(Boolean);
  const top = new Set(names.slice(0, 4));
  const candidates = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const rivalry = rivalryForPair(played, names[i], names[j]);
      if (!rivalry) continue;
      const weekMatch = (weekPlayed || []).find((match) => involves(match, rivalry.a) && involves(match, rivalry.b));
      const bothTop = top.has(rivalry.a) && top.has(rivalry.b);
      const involvesLeader = (leaders || []).some((row) => rivalry.a === clean(row.name) || rivalry.b === clean(row.name));
      const leaderName = leaders?.length === 1 ? clean(leaders[0].name) : "";
      const chaserName = leaderName ? clean((rows || []).find((row) => clean(row.name) !== leaderName && num(row.played) > 0)?.name) : "";
      const leaderChase = Boolean(leaderName && chaserName && ((rivalry.a === leaderName && rivalry.b === chaserName) || (rivalry.a === chaserName && rivalry.b === leaderName)));
      if (!weekMatch && !bothTop && !involvesLeader) continue;
      let weight = rivalry.games.length;
      if (leaderChase) weight += 12;
      if (weekMatch) weight += 4;
      if (bothTop) weight += 5;
      if (involvesLeader) weight += 3;
      if (rivalry.split) weight += 2;
      candidates.push({ rivalry, weekMatch, weight });
    }
  }
  candidates.sort((a, b) => b.weight - a.weight || a.rivalry.a.localeCompare(b.rivalry.a));
  return candidates[0] || null;
}

export function rivalrySentence(feature) {
  if (!feature?.rivalry) return "";
  const { rivalry, weekMatch } = feature;
  const series = rivalry.split
    ? `${rivalry.a} and ${rivalry.b} have split their ${rivalry.games.length} published meetings, ${rivalry.winsA}–${rivalry.winsB}`
    : `${rivalry.a} and ${rivalry.b} have met ${rivalry.games.length} times, and both matches went to a last leg`;
  if (weekMatch) return `${series}. This week finished ${weekMatch.score}.`;
  return `${series}. That series is still sitting on the table.`;
}

export function tensionSentence({ rows, leaders, weekPlayed, calendar }) {
  const leaderRows = leaders || [];
  const table = rows || [];
  if (leaderRows.length > 1) {
    const names = leaderRows.map((row) => clean(row.name));
    if (calendar?.atBreak) return `${names.join(" and ")} are still sharing first place, with one week left after the holiday break.`;
    return `${names.join(" and ")} are still sharing first place. Somebody has to blink.`;
  }
  const leader = leaderRows[0];
  if (!leader) return "";
  const chaser = table.find((row) => clean(row.name) !== clean(leader.name) && num(row.played) > 0);
  if (!chaser) return "";
  const gap = num(leader.points) - num(chaser.points);
  const chaserWon = (weekPlayed || []).some((match) => match.winner === clean(chaser.name));
  const leaderClose = (weekPlayed || []).find((match) => match.involves(clean(leader.name)) && match.decider);
  if (gap > 0 && gap <= 4 && chaserWon) {
    return `${clean(chaser.name)} took the points this week and is still only ${gap === 1 ? "a point" : `${gap} points`} off ${clean(leader.name)}.`;
  }
  if (gap > 0 && gap <= 4 && calendar?.atBreak) {
    return `${clean(chaser.name)} is ${gap === 1 ? "a point" : `${gap} points`} behind, and only the final week remains after the break.`;
  }
  if (leaderClose && gap > 0 && gap <= 4) {
    return `${clean(leader.name)} needed a last leg to stay top. ${clean(chaser.name)} is close enough to notice.`;
  }
  if (leaderClose) {
    return `${clean(leader.name)} had to go to a last leg. The lead survived. The evening did not look comfortable.`;
  }
  return "";
}
