/** DartCounter sign-in stays hidden through the end of season 2.
 *
 * League results use the screenshot upload, opponent verify, and admin
 * approval path while this hold is on. Sign-in and automatic DartCounter
 * recording come back after every season 2 fixture is played, or as soon
 * as a later season is on the fixture list.
 */

export const DARTCOUNTER_HOLD_THROUGH_SEASON = 2;
export const DARTCOUNTER_HOLD_ERROR =
  "DartCounter sign-in is paused until the end of season 2. Upload both screenshots and the match stats instead.";

function seasonOf(fixture) {
  return Number(fixture?.season || 1) || 1;
}

export function currentLeagueSeason(db) {
  let season = 1;
  for (const fixture of db?.fixtures || []) {
    const value = seasonOf(fixture);
    if (value > season) season = value;
  }
  return season;
}

function seasonIsFinished(db, season) {
  const rows = (db?.fixtures || []).filter((fixture) => seasonOf(fixture) === season);
  if (!rows.length) return false;
  return rows.every((fixture) => fixture.status === "played");
}

/** True once season 2 is over and DartCounter sign-in can be shown again. */
export function dartcounterSignInOpen(db) {
  const season = currentLeagueSeason(db);
  if (season > DARTCOUNTER_HOLD_THROUGH_SEASON) return true;
  if (season < DARTCOUNTER_HOLD_THROUGH_SEASON) return false;
  return seasonIsFinished(db, DARTCOUNTER_HOLD_THROUGH_SEASON);
}

export function dartcounterHoldError(db) {
  return dartcounterSignInOpen(db) ? null : DARTCOUNTER_HOLD_ERROR;
}
