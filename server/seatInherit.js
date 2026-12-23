// A player who fills an open seat inherits that seat's results. If they
// leave before playing those matches, the seat goes back to the player
// who left it, and an awarded bye shows as Bye again.

function sidePrefix(side) {
  return side === "away" ? "away" : "home";
}

function userLeagueIds(user) {
  if (Array.isArray(user?.leagueIds)) return [...new Set(user.leagueIds.map(Number).filter(Boolean))];
  if (user?.leagueId) return [Number(user.leagueId)];
  return [];
}

function inLeague(user, leagueId) {
  return userLeagueIds(user).includes(Number(leagueId));
}

function compactName(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function rememberClaimedSeat(fixture, side, slot, samePlayer, openBye) {
  if (!fixture) return;
  const prefix = sidePrefix(side);
  if (samePlayer) {
    fixture[`${prefix}Inherited`] = false;
    fixture[`${prefix}SeatFromId`] = null;
    fixture[`${prefix}SeatFromName`] = "";
    fixture[`${prefix}SeatWasBye`] = false;
    return;
  }
  fixture[`${prefix}Inherited`] = true;
  fixture[`${prefix}SeatFromId`] = Number(slot?.userId) || null;
  fixture[`${prefix}SeatFromName`] = String(slot?.name || "").trim();
  fixture[`${prefix}SeatWasBye`] = Boolean(openBye);
}

export function notePublishedResult(fixture, wasPlayed) {
  if (!fixture) return;
  if (!wasPlayed) {
    fixture.homeInherited = false;
    fixture.awayInherited = false;
    return;
  }
  if (Number(fixture.homeAvg)) fixture.homeInherited = false;
  if (Number(fixture.awayAvg)) fixture.awayInherited = false;
}

export function clearSeatClaim(fixture, side) {
  if (!fixture) return;
  const prefix = sidePrefix(side);
  fixture[`${prefix}Inherited`] = false;
  fixture[`${prefix}SeatFromId`] = null;
  fixture[`${prefix}SeatFromName`] = "";
  fixture[`${prefix}SeatWasBye`] = false;
}

function sideInherited(fixture, side) {
  return Boolean(fixture?.[`${sidePrefix(side)}Inherited`]);
}

function sideAvg(fixture, side) {
  return Number(sidePrefix(side) === "home" ? fixture?.homeAvg : fixture?.awayAvg) || 0;
}

export function shouldRestoreInheritedSeat(db, fixture, side, user) {
  if (!fixture || !user || fixture.status !== "played") return false;
  if (inLeague(user, fixture.leagueId)) return false;
  if (!sideInherited(fixture, side)) return false;
  if (sideAvg(fixture, side)) return false;
  return true;
}

export function restoreInheritedSeat(db, fixture, side) {
  if (!fixture || (side !== "home" && side !== "away")) return null;
  const prefix = sidePrefix(side);
  const fromId = Number(fixture[`${prefix}SeatFromId`]) || null;
  const fromName = String(fixture[`${prefix}SeatFromName`] || "").trim();
  const wasBye = Boolean(fixture[`${prefix}SeatWasBye`] || (fixture.byeAwarded && !fromId));
  const origin = (db?.users || []).find((user) => Number(user.id) === fromId);
  if (wasBye || fixture.byeAwarded) {
    if (side === "home") {
      fixture.homeId = null;
      fixture.homeArchiveName = "";
    } else {
      fixture.awayId = null;
      fixture.awayArchiveName = "";
    }
    clearSeatClaim(fixture, side);
    return {
      userId: fromId,
      name: fromName || origin?.nickname || origin?.name || "Player",
      played: false,
    };
  }
  if (side === "home") {
    fixture.homeId = origin ? origin.id : fromId;
    fixture.homeArchiveName = origin ? "" : fromName;
  } else {
    fixture.awayId = origin ? origin.id : fromId;
    fixture.awayArchiveName = origin ? "" : fromName;
  }
  if (!origin && !fromId) {
    if (side === "home") fixture.homeId = null;
    else fixture.awayId = null;
  }
  clearSeatClaim(fixture, side);
  return {
    userId: origin ? origin.id : fromId,
    name: fromName || origin?.nickname || origin?.name || "Player",
    played: true,
  };
}

function nextSlotId(slots) {
  return Math.max(0, ...(slots || []).map((slot) => Number(slot.id) || 0)) + 1;
}

function seatKey(seat) {
  const side = seat?.side === "away" ? "away" : "home";
  return `${Number(seat?.fixtureId)}:${side}`;
}

function ensureSlot(db, leagueId, userId, name) {
  if (!Array.isArray(db.vacantSlots)) db.vacantSlots = [];
  let slot = db.vacantSlots.find(
    (item) => Number(item.leagueId) === Number(leagueId) && Number(item.userId) === Number(userId)
  );
  if (!slot) {
    slot = {
      id: nextSlotId(db.vacantSlots),
      leagueId: Number(leagueId),
      userId: Number(userId) || null,
      name: name || "Player",
      createdAt: new Date().toISOString(),
      seats: [],
    };
    db.vacantSlots.push(slot);
  } else if (name && (!slot.name || slot.name === "Player")) {
    slot.name = name;
  }
  if (!Array.isArray(slot.seats)) slot.seats = [];
  return slot;
}

function addSeat(slot, seat) {
  const key = seatKey(seat);
  if ((slot.seats || []).some((item) => seatKey(item) === key)) return;
  slot.seats.push({ fixtureId: Number(seat.fixtureId), side: seat.side, played: Boolean(seat.played) });
}

// Live Division 5 kept Gordon Rodman on Daryl Hobbs's seat after a test
// placement was undone. Put that seat back when the borrowed results are
// still sitting on a player who is no longer in the division.
export function repairBorrowedDivisionFiveSeat(db) {
  const leagueId = 14;
  const gordon = (db?.users || []).find((user) => Number(user.id) === 1);
  const daryl = (db?.users || []).find(
    (user) => Number(user.id) === 80 && compactName(user.name) === "daryl hobbs"
  );
  if (!gordon || !daryl) return false;
  if (inLeague(gordon, leagueId) || inLeague(daryl, leagueId)) return false;

  let changed = false;
  const seats = [];
  for (const fixture of db.fixtures || []) {
    if (Number(fixture.leagueId) !== leagueId) continue;
    for (const side of ["home", "away"]) {
      const id = Number(side === "home" ? fixture.homeId : fixture.awayId) || 0;
      if (id !== 1) continue;
      if (sideAvg(fixture, side)) continue;
      const awardedBye = Boolean(fixture.byeAwarded);
      if (side === "home") {
        fixture.homeId = awardedBye ? null : daryl.id;
        fixture.homeArchiveName = "";
      } else {
        fixture.awayId = awardedBye ? null : daryl.id;
        fixture.awayArchiveName = "";
      }
      clearSeatClaim(fixture, side);
      seats.push({
        fixtureId: fixture.id,
        side,
        played: fixture.status === "played" && !awardedBye,
      });
      changed = true;
    }
  }

  const gordonSlots = (db.vacantSlots || []).filter(
    (slot) => Number(slot.leagueId) === leagueId && Number(slot.userId) === 1
  );
  for (const slot of gordonSlots) {
    for (const seat of slot.seats || []) addSeat({ seats }, seat);
    changed = true;
  }
  if (gordonSlots.length) {
    db.vacantSlots = db.vacantSlots.filter(
      (slot) => !(Number(slot.leagueId) === leagueId && Number(slot.userId) === 1)
    );
  }

  if (!changed && !seats.length) return false;

  for (const fixture of db.fixtures || []) {
    if (Number(fixture.leagueId) !== leagueId) continue;
    const home = Number(fixture.homeId) || 0;
    const away = Number(fixture.awayId) || 0;
    if (home && away) continue;
    if (!(fixture.bye || fixture.status === "bye" || fixture.byeAwarded)) continue;
    if (!home && away) seats.push({ fixtureId: fixture.id, side: "home", played: false });
    if (home && !away) seats.push({ fixtureId: fixture.id, side: "away", played: false });
  }

  if (!seats.length) return changed;
  const slot = ensureSlot(db, leagueId, daryl.id, daryl.nickname || daryl.name || "Daryl Hobbs");
  for (const seat of seats) addSeat(slot, seat);
  return true;
}
