/** One home-page highlight across every division, from published results only. */

import { recapCalendar } from "./recapCalendar.js";
import { featuredRivalry, rivalrySentence, tensionSentence } from "./recapDrama.js";

function clean(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

function firstName(name) {
  const token = clean(name).split(" ")[0];
  return token && token.length > 1 ? token : clean(name);
}

function nameList(names) {
  const list = names.filter(Boolean);
  if (list.length <= 1) return list[0] || "";
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}`;
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function text(value) {
  return { text: String(value) };
}

function heading(label, href) {
  return { text: String(label), href: href || "", heading: true };
}

function link(label, href) {
  return { text: label, href: href || "" };
}

function isBye(fixture) {
  const home = clean(fixture?.homeName);
  const away = clean(fixture?.awayName);
  return Boolean(fixture?.bye) || fixture?.status === "bye" || !home || home === "Bye" || !away || away === "Bye";
}

function isPlayed(fixture) {
  return fixture?.status === "played" && Number.isFinite(Number(fixture.homeLegs)) && Number.isFinite(Number(fixture.awayLegs));
}

function describe(fixture, division) {
  const home = clean(fixture.homeName);
  const away = clean(fixture.awayName);
  const homeLegs = Number(fixture.homeLegs);
  const awayLegs = Number(fixture.awayLegs);
  const homeWon = homeLegs > awayLegs;
  const winnerLegs = Math.max(homeLegs, awayLegs);
  const loserLegs = Math.min(homeLegs, awayLegs);
  return {
    division,
    fixture,
    week: Number(fixture.week) || 0,
    home,
    away,
    winner: homeWon ? home : away,
    loser: homeWon ? away : home,
    score: `${winnerLegs}–${loserLegs}`,
    decider: winnerLegs - loserLegs === 1,
    whitewash: loserLegs === 0 && winnerLegs >= 4,
    involves(name) {
      const key = clean(name);
      return key === home || key === away;
    },
    side(name) {
      return clean(name) === home ? "home" : "away";
    },
    avg(name) {
      return num(fixture[`${this.side(name)}Avg`]);
    },
    checkout(name) {
      return Math.round(num(fixture[`${this.side(name)}Checkout`]));
    },
  };
}

function ordered(standings) {
  return [...(standings || [])].sort(
    (a, b) => num(b.points) - num(a.points) || num(b.diff) - num(a.diff) || num(b.legsFor) - num(a.legsFor) || clean(a.name).localeCompare(clean(b.name))
  );
}

function leadersOf(rows) {
  if (!rows.length || (num(rows[0].played) === 0 && num(rows[0].points) === 0)) return [];
  const top = num(rows[0].points);
  return rows.filter((row) => num(row.points) === top && num(row.played) > 0);
}

function recordOf(row) {
  const won = num(row.won);
  const lost = row.lost != null ? num(row.lost) : Math.max(0, num(row.played) - won);
  return `${won}–${lost}`;
}

function chaserOf(rows, leaders) {
  if (!leaders.length || leaders.length > 1) return null;
  const leader = leaders[0];
  return rows.find((row) => clean(row.name) !== clean(leader.name) && num(row.played) > 0) || null;
}

function storyOf(division) {
  const leaders = leadersOf(division.rows);
  const chaser = chaserOf(division.rows, leaders);
  const gap = chaser && leaders[0] ? num(leaders[0].points) - num(chaser.points) : null;
  return { leaders, chaser, gap, shared: leaders.length > 1, tight: gap != null && gap > 0 && gap <= 4, clear: leaders.length === 1 && (gap == null || gap > 4) };
}

function pick(lines, index) {
  return lines[index % lines.length];
}

export function leagueHighlights(divisions, { now = new Date() } = {}) {
  const boards = (divisions || [])
    .map((division) => ({
      name: clean(division.name),
      href: division.href || "",
      comingSoon: Boolean(division.comingSoon),
      rows: ordered(division.standings),
      fixtures: (division.fixtures || []).filter((fixture) => !isBye(fixture)),
    }))
    .filter((division) => division.name);

  const played = [];
  const fixtures = [];
  for (const division of boards) {
    for (const fixture of division.fixtures) {
      fixtures.push(fixture);
      if (isPlayed(fixture)) played.push(describe(fixture, division));
    }
  }
  if (!played.length) return null;

  const focusWeek = played.reduce((max, match) => Math.max(max, match.week), 0);
  const week = played.filter((match) => match.week === focusWeek);
  const calendar = recapCalendar({ fixtures, resultsWeek: focusWeek, now });
  for (const division of boards) {
    division.played = played.filter((match) => match.division === division || match.division.name === division.name);
  }
  const sections = boards
    .filter((division) => division.fixtures.some(isPlayed) || (!division.comingSoon && division.rows.some((row) => num(row.played) > 0)))
    .filter((division) => !division.comingSoon || division.fixtures.some(isPlayed));

  const paragraphs = [];
  paragraphs.push(...introParagraphs(sections, week, calendar));
  sections.forEach((division, index) => {
    paragraphs.push([heading(sectionHeadline(division, index), division.href)]);
    paragraphs.push(...sectionBody(division, week.filter((match) => match.division === division || match.division.name === division.name), index, calendar));
  });
  paragraphs.push([heading("Around the league")]);
  paragraphs.push(...closingParagraphs(sections, week, calendar));

  return {
    title: leagueHeadline(sections, week),
    paragraphs: paragraphs.filter((parts) => parts.length),
  };
}

function leagueHeadline(sections, week) {
  const beats = [];
  if (sections.some((division) => storyOf(division).shared)) beats.push("shared leads");
  if (sections.some((division) => storyOf(division).tight)) beats.push("a tight chase");
  if (sections.some((division) => storyOf(division).clear)) beats.push("a clear leader");
  if (week.some((match) => match.whitewash)) beats.push("a clean sheet");
  if (!beats.length) beats.push("the latest published results");
  const joined = beats.length === 1 ? beats[0] : `${beats.slice(0, -1).join(", ")}, and ${beats[beats.length - 1]}`;
  return `TSH League Roundup: ${joined.charAt(0).toUpperCase()}${joined.slice(1)}`;
}

function introParagraphs(sections, week, calendar) {
  const shared = sections.find((division) => storyOf(division).shared);
  const tight = sections.find((division) => storyOf(division).tight);
  const clear = sections.find((division) => storyOf(division).clear);
  const lines = [];
  if (calendar.atBreak) {
    lines.push([text(`Week ${calendar.weekBeforeFinal} is on the board. The ${calendar.seasonWeeks}-week season then pauses.`)]);
  } else if (calendar.focusWeek >= calendar.finalWeek) {
    lines.push([text(`The published results are from week ${calendar.finalWeek}, the last week of a ${calendar.seasonWeeks}-week season.`)]);
  } else {
    lines.push([text(`Week ${calendar.focusWeek} is in the book. A few tables moved, and a few refused to.`)]);
  }
  if (tight && storyOf(tight).chaser && storyOf(tight).leaders[0]) {
    const tension = tensionSentence({
      rows: tight.rows,
      leaders: storyOf(tight).leaders,
      weekPlayed: week.filter((match) => match.division === tight || match.division.name === tight.name),
      calendar,
    });
    lines.push([
      text(tension || `${clean(storyOf(tight).chaser.name)} is still close enough to ${clean(storyOf(tight).leaders[0].name)} that `),
      ...(tension ? [] : [link(tight.name, tight.href), text(" has not gone quiet.")]),
    ]);
  } else if (shared) {
    const names = storyOf(shared).leaders.map((row) => clean(row.name));
    lines.push([text(`${nameList(names)} are still sharing first place in `), link(shared.name, shared.href), text(".")]);
  } else if (clear && storyOf(clear).leaders[0]) {
    lines.push([text(`${clean(storyOf(clear).leaders[0].name)} still has daylight in `), link(clear.name, clear.href), text(".")]);
  } else if (week[0]) {
    lines.push([text(`${week[0].winner} is among the names that moved a table.`)]);
  }
  return lines;
}

function sectionHeadline(division, index) {
  const story = storyOf(division);
  const label = division.name.toUpperCase();
  if (story.shared) return pick([`${label}: NOBODY HAS TAKEN FIRST PLACE YET`, `${label}: FIRST PLACE IS STILL A CROWDED ROOM`], index);
  if (story.tight && story.leaders[0] && story.chaser) {
    return `${label}: ${clean(story.leaders[0].name).toUpperCase()} IS TOP, AND ${clean(story.chaser.name).toUpperCase()} IS CLOSE`;
  }
  if (story.leaders[0]) return pick([`${label}: ${clean(story.leaders[0].name).toUpperCase()} IS SETTING THE PACE`, `${label}: ${clean(story.leaders[0].name).toUpperCase()} STILL HAS THE CHAIR`], index);
  return `${label}: THE FIRST RESULTS ARE IN`;
}

function notableMatches(weekMatches) {
  if (weekMatches.length <= 2) return weekMatches;
  const ranked = [...weekMatches].sort((a, b) => scoreWeight(b) - scoreWeight(a));
  const picked = [];
  for (const match of ranked) {
    if (picked.length >= 2) break;
    picked.push(match);
  }
  return weekMatches.filter((match) => picked.includes(match));
}

function scoreWeight(match) {
  let weight = 0;
  if (match.whitewash) weight += 5;
  if (match.decider) weight += 4;
  if (Math.max(match.checkout(match.winner), match.checkout(match.loser)) >= 100) weight += 3;
  if (match.avg(match.winner) >= 60) weight += 2;
  return weight;
}

function sectionBody(division, weekMatches, index, calendar) {
  const story = storyOf(division);
  const lines = [];
  if (story.shared) {
    const bits = story.leaders.map((row) => `${clean(row.name)} is ${recordOf(row)}`);
    lines.push([text(`${bits.join(". ")}. ${pick(["They are still sharing the top.", "Nobody has taken the chair on their own."], index)}`)]);
  } else if (story.leaders[0]) {
    const leader = story.leaders[0];
    let line = `${clean(leader.name)} is ${recordOf(leader)} and top of ${division.name}.`;
    if (story.chaser && story.gap != null) {
      const gap = story.gap === 1 ? "a single point" : `${story.gap} points`;
      if (story.tight) line += ` ${clean(story.chaser.name)} is ${recordOf(story.chaser)}, ${gap} back.`;
      else line += ` ${clean(story.chaser.name)} is next, ${gap} back.`;
    }
    lines.push([text(line)]);
  }
  const featured = notableMatches(weekMatches);
  featured.forEach((match, matchIndex) => {
    lines.push([text(resultLine(match, index + matchIndex))]);
  });
  if (!weekMatches.length) lines.push([text(pick(["No new published result landed here.", "This table is waiting on a published score."], index))]);
  const rivalry = featuredRivalry({ played: division.played, weekPlayed: weekMatches, rows: division.rows, leaders: story.leaders });
  if (rivalry?.weekMatch) lines.push([text(rivalrySentence(rivalry))]);
  return lines;
}

function resultLine(match, index) {
  const verb = match.whitewash ? `put ${match.loser} away ${match.score}` : match.decider ? `edged ${match.loser} ${match.score}` : `beat ${match.loser} ${match.score}`;
  const avg = match.avg(match.winner);
  const checkout = Math.max(match.checkout(match.winner), match.checkout(match.loser));
  let line = `${match.winner} ${verb}`;
  if (avg) line += `, averaging ${avg}`;
  line += ".";
  if (match.whitewash) line += ` ${pick(["A whitewash, with no decoration required.", "The other player never got on the board."], index)}`;
  if (checkout >= 100) {
    const who = match.checkout(match.loser) >= 100 && match.checkout(match.loser) >= match.checkout(match.winner) ? match.loser : match.winner;
    line += ` ${who} still left with a ${checkout} checkout.`;
  }
  return line;
}

function closingParagraphs(sections, week, calendar) {
  const lines = [];
  const best = bestRecords(sections);
  if (best.length === 1) lines.push([text(`${clean(best[0].row.name)} has the best record on these tables, at ${recordOf(best[0].row)}.`)]);
  else if (best.length > 1) lines.push([text(`${nameList(best.map((item) => clean(item.row.name)))} share the best record, at ${recordOf(best[0].row)}.`)]);
  if (calendar.ahead) lines.push([text(calendar.ahead)]);
  else if (week.some((match) => match.whitewash)) lines.push([text("One whitewash is already on the board. The rest of the league can read it without a speech.")]);
  else lines.push([text("The next published results can still move these tables.")]);
  return lines;
}

function bestRecords(sections) {
  const played = [];
  for (const division of sections) {
    for (const row of division.rows) {
      if (num(row.played) > 0) played.push({ row, division });
    }
  }
  if (!played.length) return [];
  played.sort((a, b) => num(b.row.won) - num(a.row.won) || num(b.row.points) - num(a.row.points) || clean(a.row.name).localeCompare(clean(b.row.name)));
  const top = played[0];
  return played.filter((item) => num(item.row.won) === num(top.row.won) && num(item.row.points) === num(top.row.points));
}
