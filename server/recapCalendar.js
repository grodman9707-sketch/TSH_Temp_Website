/** Season and holiday facts the recaps are allowed to use.
 *
 * The live season is 14 weeks. Week 13 opens on the December 14 grid.
 * Unplayed week 14 fixtures move to January 4, 2027, the holiday resume date.
 */

import { HOLIDAY_HOLD_RESUME, HOLIDAY_HOLD_START, utcDay } from "./holidayHold.js";

export const SEASON_WEEKS = 14;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function spokenDay(iso) {
  const day = String(iso || "").slice(0, 10);
  const match = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return "";
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

function weekStarts(fixtures, week) {
  return (fixtures || [])
    .filter((fixture) => Number(fixture.week) === week)
    .map((fixture) => String(fixture.weekStart || fixture.date || "").slice(0, 10))
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort();
}

export function recapCalendar({ fixtures = [], resultsWeek = 0, now = new Date() } = {}) {
  const weeks = (fixtures || []).map((fixture) => Number(fixture.week) || 0);
  const maxWeek = weeks.length ? Math.max(0, ...weeks) : 0;
  const seasonWeeks = Math.max(SEASON_WEEKS, maxWeek);
  const finalWeek = seasonWeeks;
  const weekBeforeFinal = finalWeek - 1;
  const today = utcDay(now);
  const holidayActive = Boolean(today && today >= HOLIDAY_HOLD_START && today < HOLIDAY_HOLD_RESUME);
  const resumeDate = HOLIDAY_HOLD_RESUME;
  const resumeSpoken = spokenDay(resumeDate);
  const focusWeek = Number(resultsWeek) || maxWeek;
  const beforeFinal = focusWeek === weekBeforeFinal || maxWeek === weekBeforeFinal;
  const finalWeekStarts = weekStarts(fixtures, finalWeek);
  const resumeFromFixtures = finalWeekStarts.find((day) => day >= resumeDate) || "";
  const atBreak = beforeFinal || (holidayActive && maxWeek >= weekBeforeFinal);
  const finalWeekOpen = maxWeek >= finalWeek;
  const seasonComplete = focusWeek >= finalWeek && !(fixtures || []).some((fixture) => Number(fixture.week) === finalWeek && fixture.status !== "played" && fixture.status !== "bye");

  let ahead = "";
  if (seasonComplete) {
    ahead = `That is the end of the ${seasonWeeks}-week season.`;
  } else if (focusWeek >= finalWeek) {
    ahead = `Week ${finalWeek} is the final week of the ${seasonWeeks}-week season.`;
  } else if (atBreak) {
    const when = resumeFromFixtures || (resumeDate ? resumeDate : "");
    const spoken = spokenDay(when);
    ahead = spoken
      ? `Play resumes after the holiday break for the final week, on ${spoken}.`
      : "Play resumes after the holiday break for the final week.";
  }

  return {
    today,
    seasonWeeks,
    finalWeek,
    weekBeforeFinal,
    maxWeek,
    focusWeek,
    holidayActive,
    resumeDate,
    resumeSpoken,
    beforeFinal,
    atBreak,
    finalWeekOpen,
    seasonComplete,
    ahead,
  };
}
