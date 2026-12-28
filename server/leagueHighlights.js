/** One home-page highlight across every division, from published results only. */

function clean(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

function firstName(name) {
  const token = clean(name).split(" ")[0];
  return token && token.length > 1 ? token : clean(name);
}

function spoken(name, names) {
  const first = firstName(name);
  const clashes = (names || []).filter((other) => firstName(other).toLowerCase() === first.toLowerCase());
  return clashes.length > 1 ? clean(name) : first;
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

export function leagueHighlights(divisions) {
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
  for (const division of boards) {
    for (const fixture of division.fixtures) {
      if (isPlayed(fixture)) played.push(describe(fixture, division));
    }
  }
  if (!played.length) return null;

  const focusWeek = played.reduce((max, match) => Math.max(max, match.week), 0);
  const week = played.filter((match) => match.week === focusWeek);
  const sections = boards
    .filter((division) => division.fixtures.some(isPlayed) || (!division.comingSoon && division.rows.some((row) => num(row.played) > 0)))
    .filter((division) => !division.comingSoon || division.fixtures.some(isPlayed));

  const paragraphs = [];
  paragraphs.push(...introParagraphs(sections, week));
  for (const division of sections) {
    paragraphs.push([heading(sectionHeadline(division), division.href)]);
    paragraphs.push(...sectionBody(division, week.filter((match) => match.division === division || match.division.name === division.name)));
  }
  paragraphs.push([heading("Around the league")]);
  paragraphs.push(...closingParagraphs(sections, week));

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

function introParagraphs(sections, week) {
  const shared = sections.find((division) => storyOf(division).shared);
  const tight = sections.find((division) => storyOf(division).tight);
  const lines = [
    [text("Another week of published results is on the board, and the standings have a few things to say.")],
  ];
  if (sections.some((division) => storyOf(division).clear) && tight) {
    lines.push([text("Some leads look settled. Some do not.")]);
  } else if (tight && storyOf(tight).chaser && storyOf(tight).leaders[0]) {
    lines.push([text(`${clean(storyOf(tight).chaser.name)} is close enough to ${clean(storyOf(tight).leaders[0].name)} to keep ${tight.name} interesting.`)]);
  }
  if (shared) {
    const names = storyOf(shared).leaders.map((row) => clean(row.name));
    lines.push([text(`${nameList(names)} are still sharing first place in `), link(shared.name, shared.href), text(".")]);
  } else if (week[0]) {
    lines.push([text(`${week[0].winner} is among the names that moved the table.`)]);
  }
  lines.push([text("Let's take a look.")]);
  return lines;
}

function sectionHeadline(division) {
  const story = storyOf(division);
  const label = division.name.toUpperCase();
  if (story.shared) return `${label}: NOBODY HAS TAKEN FIRST PLACE YET`;
  if (story.tight && story.leaders[0] && story.chaser) {
    return `${label}: ${clean(story.leaders[0].name).toUpperCase()} IS TOP, AND ${clean(story.chaser.name).toUpperCase()} IS CLOSE`;
  }
  if (story.leaders[0]) return `${label}: ${clean(story.leaders[0].name).toUpperCase()} IS SETTING THE PACE`;
  return `${label}: THE FIRST RESULTS ARE IN`;
}

function sectionBody(division, weekMatches) {
  const story = storyOf(division);
  const lines = [];
  if (story.shared) {
    const bits = story.leaders.map((row) => `${clean(row.name)} is ${recordOf(row)}`);
    lines.push([text(`${bits.join(". ")}.`)]);
    lines.push([text("Nobody has separated them. The next win takes the lead outright.")]);
  } else if (story.leaders[0]) {
    const leader = story.leaders[0];
    lines.push([text(`At ${recordOf(leader)}, ${clean(leader.name)} is top of the table.`)]);
    if (story.chaser && story.gap != null) {
      if (story.tight) {
        lines.push([text(`${clean(story.chaser.name)} is ${recordOf(story.chaser)}, ${story.gap === 1 ? "a single point" : `${story.gap} points`} back. That is close enough to matter.`)]);
      } else {
        lines.push([text(`${clean(story.chaser.name)} is ${recordOf(story.chaser)}, ${story.gap} points back. The gap is real, and it is not a cushion.`)]);
      }
    }
  }
  for (const match of weekMatches) {
    const verb = match.whitewash ? `put ${match.loser} away ${match.score}` : match.decider ? `edged ${match.loser} ${match.score}` : `beat ${match.loser} ${match.score}`;
    const avg = match.avg(match.winner);
    const checkout = Math.max(match.checkout(match.winner), match.checkout(match.loser));
    let line = `${match.winner} ${verb}`;
    if (avg) line += `, averaging ${avg}`;
    line += ".";
    if (match.whitewash) line += " That is a clean sheet, and the table noticed.";
    if (checkout >= 100) {
      const who = match.checkout(match.loser) >= 100 && match.checkout(match.loser) >= match.checkout(match.winner) ? match.loser : match.winner;
      line += ` ${who} still left with a ${checkout} checkout.`;
    }
    lines.push([text(line)]);
  }
  if (!weekMatches.length) lines.push([text("No new published result landed here this week. The table is waiting.")]);
  return lines;
}

function closingParagraphs(sections, week) {
  const lines = [];
  const best = bestRecords(sections);
  if (best.length === 1) lines.push([text(`${clean(best[0].row.name)} owns the best record on these tables, at ${recordOf(best[0].row)} in ${best[0].division.name}.`)]);
  else if (best.length > 1) lines.push([text(`${nameList(best.map((item) => clean(item.row.name)))} share the best record on these tables, at ${recordOf(best[0].row)}.`)]);
  const shared = sections.filter((division) => storyOf(division).shared);
  if (shared.length === 1) lines.push([text(`${shared[0].name} still has a shared lead.`)]);
  else if (shared.length > 1) lines.push([text(`${nameList(shared.map((division) => division.name))} still have shared leads.`)]);
  const tight = sections.find((division) => storyOf(division).tight);
  if (tight && storyOf(tight).chaser) {
    lines.push([text(`${clean(storyOf(tight).chaser.name)} remains within striking distance in ${tight.name}.`)]);
  }
  if (week.some((match) => match.whitewash)) lines.push([text("A whitewash is already on the board. That scoreline does not need a speech.")]);
  lines.push([text("The standings might look familiar today. Next week can still rearrange them.")]);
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
