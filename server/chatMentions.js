// @tags for division chats and Main chat. A picker inserts @Name, @everyone,
// or @admin. The server parses those tags against people who can see the room.

export const CHAT_NOTIFY_ALL = "all";
export const CHAT_NOTIFY_MENTIONS = "mentions";

export function chatDisplayName(user) {
  return String(user?.nickname || user?.name || "Player").trim() || "Player";
}

export function mainChatNotifyKey() {
  return "main";
}

export function divisionChatNotifyKey(leagueId) {
  return `division:${Number(leagueId)}`;
}

export function normalizeChatNotifyPref(value) {
  return String(value || "").trim().toLowerCase() === CHAT_NOTIFY_MENTIONS ? CHAT_NOTIFY_MENTIONS : CHAT_NOTIFY_ALL;
}

export function chatNotifyPref(user, chatKey) {
  const prefs = user?.chatNotifyPrefs;
  if (!prefs || typeof prefs !== "object") return CHAT_NOTIFY_ALL;
  return normalizeChatNotifyPref(prefs[chatKey]);
}

export function setChatNotifyPref(user, chatKey, value) {
  if (!user || !chatKey) return CHAT_NOTIFY_ALL;
  if (!user.chatNotifyPrefs || typeof user.chatNotifyPrefs !== "object") user.chatNotifyPrefs = {};
  const next = normalizeChatNotifyPref(value);
  user.chatNotifyPrefs[chatKey] = next;
  return next;
}

function mentionBoundary(next) {
  return !next || /[\s.,!?;:'")\]]/.test(next) || next === "@";
}

export function parseChatMentions(body, people = []) {
  const text = String(body || "");
  const mentions = { everyone: false, admin: false, userIds: [] };
  const names = (people || [])
    .map((person) => ({ id: Number(person.id), name: String(person.name || "").trim() }))
    .filter((person) => person.id && person.name)
    .sort((a, b) => b.name.length - a.name.length || a.id - b.id);

  let i = 0;
  while (i < text.length) {
    const at = text.indexOf("@", i);
    if (at < 0) break;
    const after = text.slice(at + 1);
    if (/^everyone\b/i.test(after)) {
      mentions.everyone = true;
      i = at + 1 + "everyone".length;
      continue;
    }
    if (/^admin\b/i.test(after)) {
      mentions.admin = true;
      i = at + 1 + "admin".length;
      continue;
    }
    const afterLower = after.toLowerCase();
    let matched = null;
    for (const person of names) {
      const needle = person.name.toLowerCase();
      if (!afterLower.startsWith(needle)) continue;
      if (!mentionBoundary(after[person.name.length])) continue;
      matched = person;
      break;
    }
    if (matched && !mentions.userIds.includes(matched.id)) mentions.userIds.push(matched.id);
    i = at + 1;
  }
  return mentions;
}

export function taggedUserIds({ mentions, memberIds = [], adminIds = [], senderId } = {}) {
  const members = new Set((memberIds || []).map(Number).filter(Boolean));
  const tagged = new Set();
  if (mentions?.everyone) {
    for (const id of members) tagged.add(id);
  }
  if (mentions?.admin) {
    for (const id of adminIds || []) {
      const n = Number(id);
      if (members.has(n)) tagged.add(n);
    }
  }
  for (const id of mentions?.userIds || []) {
    const n = Number(id);
    if (members.has(n)) tagged.add(n);
  }
  tagged.delete(Number(senderId));
  return tagged;
}

export function chatNotifyTargets({ members = [], senderId, mentions, adminIds = [], chatKey } = {}) {
  const memberIds = members.map((member) => Number(member.id));
  const tagged = taggedUserIds({ mentions, memberIds, adminIds, senderId });
  const targets = [];
  for (const member of members) {
    const id = Number(member.id);
    if (!id || id === Number(senderId)) continue;
    const wasTagged = tagged.has(id);
    if (wasTagged || chatNotifyPref(member, chatKey) !== CHAT_NOTIFY_MENTIONS) {
      targets.push({ user: member, tagged: wasTagged });
    }
  }
  return targets;
}

export function mentionQueryAt(text, caret) {
  const value = String(text || "");
  const pos = Math.max(0, Math.min(Number(caret) || 0, value.length));
  const before = value.slice(0, pos);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && /[A-Za-z0-9_]/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.includes("\n")) return null;
  return { start: at, query };
}
