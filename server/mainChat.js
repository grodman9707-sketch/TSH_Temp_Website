// League-wide Main chat: one room for the whole league. Placed league members,
// division admins, head admins, and owners can read and post. Pending reserve
// players who have signed up but are not yet placed are not members yet.
// Owners can use this chat even when they are not placed in a division.

import { CHAT_MAX_BODY, cleanChatBody } from "./fixtureChat.js";

export { CHAT_MAX_BODY, cleanChatBody };
export const MAIN_CHAT_MAX_MESSAGES = 1000;

export function ensureMainChat(db) {
  if (!Array.isArray(db.mainChatMessages)) db.mainChatMessages = [];
  if (!Array.isArray(db.mainChatReads)) db.mainChatReads = [];
}

export function canAccessMainChat(user, scope = {}) {
  if (!user) return false;
  if (scope.owner || scope.headAdmin) return true;
  if ((scope.adminLeagueIds || []).map(Number).filter(Boolean).length) return true;
  return (scope.leagueIds || []).map(Number).filter(Boolean).length > 0;
}

export function canPostMainChat(user, scope = {}) {
  return canAccessMainChat(user, scope);
}

export function messagesForMainChat(db) {
  ensureMainChat(db);
  return db.mainChatMessages
    .slice()
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || Number(a.id) - Number(b.id));
}

export function mainChatReadStamp(db, userId) {
  ensureMainChat(db);
  return db.mainChatReads.find((stamp) => Number(stamp.userId) === Number(userId)) || null;
}

export function unreadForMainChat(db, userId) {
  const stamp = mainChatReadStamp(db, userId);
  const since = Date.parse(stamp?.readAt || "");
  const hasSince = Number.isFinite(since);
  return messagesForMainChat(db).filter((message) => {
    if (Number(message.userId) === Number(userId)) return false;
    if (!hasSince) return true;
    const at = Date.parse(message.createdAt);
    return Number.isFinite(at) && at > since;
  });
}

export function markMainChatRead(db, userId, now = new Date()) {
  ensureMainChat(db);
  const readAt = now.toISOString();
  const stamp = mainChatReadStamp(db, userId);
  if (!stamp) {
    db.mainChatReads.push({
      userId: Number(userId),
      readAt,
    });
    return true;
  }
  if (stamp.readAt === readAt) return false;
  stamp.readAt = readAt;
  return true;
}
