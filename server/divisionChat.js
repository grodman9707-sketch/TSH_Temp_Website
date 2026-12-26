// Division chat: one room per division. Players placed in that division, that
// division's admin, head admins (who already administer every division), and
// owners can read and post. Owners can use every division chat even when they
// are not placed in that division.

import { CHAT_MAX_BODY, cleanChatBody } from "./fixtureChat.js";

export { CHAT_MAX_BODY, cleanChatBody };
export const DIVISION_CHAT_MAX_MESSAGES = 500;

export function ensureDivisionChats(db) {
  if (!Array.isArray(db.divisionChats)) db.divisionChats = [];
  if (!Array.isArray(db.divisionChatReads)) db.divisionChatReads = [];
}

export function sweepDivisionChats(db) {
  ensureDivisionChats(db);
  const live = new Set((db.leagues || []).map((league) => Number(league.id)));
  const before = db.divisionChats.length + db.divisionChatReads.length;
  db.divisionChats = db.divisionChats.filter((message) => live.has(Number(message.leagueId)));
  db.divisionChatReads = db.divisionChatReads.filter((stamp) => live.has(Number(stamp.leagueId)));
  return db.divisionChats.length + db.divisionChatReads.length !== before;
}

export function canAccessDivisionChat(user, leagueId, scope = {}) {
  if (!user || !leagueId) return false;
  if (scope.owner || scope.headAdmin) return true;
  const placed = (scope.leagueIds || []).map(Number);
  if (placed.includes(Number(leagueId))) return true;
  const adminIds = (scope.adminLeagueIds || []).map(Number);
  return adminIds.includes(Number(leagueId));
}

export function canPostDivisionChat(user, leagueId, scope = {}) {
  return canAccessDivisionChat(user, leagueId, scope);
}

export function messagesForDivision(db, leagueId) {
  ensureDivisionChats(db);
  return db.divisionChats
    .filter((message) => Number(message.leagueId) === Number(leagueId))
    .slice()
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || Number(a.id) - Number(b.id));
}

export function divisionReadStamp(db, leagueId, userId) {
  ensureDivisionChats(db);
  return (
    db.divisionChatReads.find(
      (stamp) => Number(stamp.leagueId) === Number(leagueId) && Number(stamp.userId) === Number(userId)
    ) || null
  );
}

export function unreadForDivision(db, leagueId, userId) {
  const stamp = divisionReadStamp(db, leagueId, userId);
  const since = Date.parse(stamp?.readAt || "");
  const hasSince = Number.isFinite(since);
  return messagesForDivision(db, leagueId).filter((message) => {
    if (Number(message.userId) === Number(userId)) return false;
    if (!hasSince) return true;
    const at = Date.parse(message.createdAt);
    return Number.isFinite(at) && at > since;
  });
}

export function markDivisionChatRead(db, leagueId, userId, now = new Date()) {
  ensureDivisionChats(db);
  const readAt = now.toISOString();
  const stamp = divisionReadStamp(db, leagueId, userId);
  if (!stamp) {
    db.divisionChatReads.push({
      leagueId: Number(leagueId),
      userId: Number(userId),
      readAt,
    });
    return true;
  }
  if (stamp.readAt === readAt) return false;
  stamp.readAt = readAt;
  return true;
}
