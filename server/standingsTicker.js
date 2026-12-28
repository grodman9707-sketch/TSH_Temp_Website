/** Top-three standings for each playable division, for the league ticker. */

import { standingsForLeague } from "./standings.js";

function clean(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

export function standingsTicker(db, { divisionName, compareLeagueOrder } = {}) {
  const nameOf = typeof divisionName === "function" ? divisionName : (league) => clean(league?.displayName || league?.name) || "Division";
  const sortLeagues = typeof compareLeagueOrder === "function" ? compareLeagueOrder : (a, b) => Number(a.id) - Number(b.id);
  const regionals = db?.regionals || [];
  const leagues = [...(db?.leagues || [])].sort(sortLeagues);
  const divisions = [];

  for (const league of leagues) {
    const regional = regionals.find((item) => Number(item.id) === Number(league.regionalId)) || null;
    if (regional?.comingSoon) continue;
    const rows = standingsForLeague(db, league.id);
    const top = rows.slice(0, 3).map((row, index) => ({
      rank: index + 1,
      playerId: row.playerId,
      name: clean(row.name) || "Player",
      nickname: clean(row.nickname),
      points: Number(row.points) || 0,
      hasAvatar: Boolean(row.hasAvatar),
      avatarUrl: row.hasAvatar ? `/api/users/${row.playerId}/avatar` : "",
    }));
    divisions.push({
      id: league.id,
      name: nameOf(league),
      href: regional ? `/regionals/${regional.slug}/leagues/${league.id}` : "",
      empty: top.length === 0,
      top,
    });
  }

  return { ok: true, divisions };
}
