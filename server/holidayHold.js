/** Holiday pause for season matches.
 *
 * League play stops on December 20, 2026 and resumes January 4, 2027.
 * That covers the Sunday the next round would have been released, plus
 * two weekly rounds. Unplayed fixtures on or after December 20 move
 * forward so the next league week starts on the resume date and later
 * weeks stay in order. Played and in-review results stay on the dates
 * they were actually played. The first pass is stamped and run once.
 * A follow-up pass then catches any week or kickoff still sitting on
 * December 20, which the earlier December 21 hold left in place.
 *
 * The public notice stays up through January 4, then comes down on its own.
 */

import { addDays } from "./season.js";

export const HOLIDAY_HOLD_ID = "holiday-2026";
export const HOLIDAY_HOLD_START = "2026-12-20";
export const HOLIDAY_HOLD_RESUME = "2027-01-04";
export const HOLIDAY_HOLD_SHIFT_DAYS = 14;

export const HOLIDAY_HOLD_ERROR =
  "League matches are paused for the holidays. Play resumes January 4, 2027.";

const LOCKED = new Set(["played", "submitted", "pending_verify"]);

function isoDay(value) {
  const day = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
}

export function utcDay(now = new Date()) {
  if (now instanceof Date) {
    if (Number.isNaN(now.getTime())) return "";
    return now.toISOString().slice(0, 10);
  }
  return isoDay(now);
}

export function holidayShiftDays() {
  return HOLIDAY_HOLD_SHIFT_DAYS;
}

/** True for December 20, 2026 through January 3, 2027. January 4 is play again. */
export function isHolidayHoldDate(value) {
  const day = isoDay(value);
  return Boolean(day && day >= HOLIDAY_HOLD_START && day < HOLIDAY_HOLD_RESUME);
}

export function holidayHoldNotice(now = new Date()) {
  const today = utcDay(now);
  if (!today || today > HOLIDAY_HOLD_RESUME) return null;
  return {
    id: HOLIDAY_HOLD_ID,
    kicker: "Official notice",
    title: "Happy holidays — season matches are paused",
    active: today >= HOLIDAY_HOLD_START && today < HOLIDAY_HOLD_RESUME,
    start: HOLIDAY_HOLD_START,
    resume: HOLIDAY_HOLD_RESUME,
    paragraphs: [
      "Season matches are paused from December 20, 2026. Play resumes January 4, 2027.",
      "Wishing every player a happy and safe holiday. Enjoy the time off — we will see you back at the oche when league play resumes on January 4.",
      "Happy holidays from everyone at The Social Hub Darts League.",
    ],
  };
}

/** Block arranging or submitting a league match during the pause, or onto a paused date. */
export function holidayPlayError(now = new Date(), proposedDate = "") {
  const today = utcDay(now);
  if (today && today >= HOLIDAY_HOLD_START && today < HOLIDAY_HOLD_RESUME) return HOLIDAY_HOLD_ERROR;
  if (proposedDate && isHolidayHoldDate(proposedDate)) return HOLIDAY_HOLD_ERROR;
  return null;
}

/** If a generated week would open inside the pause, open it on the resume date instead. */
export function skipHolidayHoldDate(isoDate) {
  const day = isoDay(isoDate);
  if (!day) return String(isoDate || "");
  if (day >= HOLIDAY_HOLD_START && day < HOLIDAY_HOLD_RESUME) return HOLIDAY_HOLD_RESUME;
  return day;
}

function clearArrangement(fixture) {
  fixture.proposedDate = "";
  fixture.proposedTime = "";
  fixture.proposedBy = null;
  fixture.proposedAt = null;
  fixture.agreedAt = null;
  fixture.scheduleStatus = null;
  fixture.startAt = null;
  fixture.proposedTz = "";
  fixture.time = "";
}

function shiftedHolidayWeekStart(weekStart) {
  let next = addDays(weekStart, holidayShiftDays());
  if (next && next < HOLIDAY_HOLD_RESUME) next = HOLIDAY_HOLD_RESUME;
  return next;
}

function moveUnplayedWeek(fixture, weekStart) {
  fixture.weekStart = shiftedHolidayWeekStart(weekStart);
  fixture.date = fixture.weekStart;
  clearArrangement(fixture);
}

export function applyHolidayHold(fixtures) {
  const list = Array.isArray(fixtures) ? fixtures : [];
  const shift = holidayShiftDays();
  let changed = 0;
  for (const fixture of list) {
    if (!fixture || fixture.holidayHold === HOLIDAY_HOLD_ID) continue;
    const weekStart = isoDay(fixture.weekStart || fixture.date);
    const locked = LOCKED.has(String(fixture.status || ""));
    if (!locked && weekStart && weekStart >= HOLIDAY_HOLD_START && shift > 0) {
      moveUnplayedWeek(fixture, weekStart);
      changed += 1;
    } else if (!locked && (isHolidayHoldDate(fixture.date) || isHolidayHoldDate(fixture.proposedDate))) {
      clearArrangement(fixture);
      if (weekStart) fixture.date = weekStart;
      changed += 1;
    }
    fixture.holidayHold = HOLIDAY_HOLD_ID;
  }
  return changed;
}

/** Catch weeks and kickoffs the December 21 hold left on December 20. */
export function applyHolidayHoldCatchUp(fixtures) {
  const list = Array.isArray(fixtures) ? fixtures : [];
  let changed = 0;
  for (const fixture of list) {
    if (!fixture) continue;
    const weekStart = isoDay(fixture.weekStart || fixture.date);
    const locked = LOCKED.has(String(fixture.status || ""));
    if (!locked && weekStart && weekStart >= HOLIDAY_HOLD_START && weekStart < HOLIDAY_HOLD_RESUME) {
      moveUnplayedWeek(fixture, weekStart);
      fixture.holidayHold = HOLIDAY_HOLD_ID;
      changed += 1;
    } else if (!locked && (isHolidayHoldDate(fixture.date) || isHolidayHoldDate(fixture.proposedDate))) {
      clearArrangement(fixture);
      if (weekStart) fixture.date = weekStart;
      fixture.holidayHold = HOLIDAY_HOLD_ID;
      changed += 1;
    }
  }
  return changed;
}
