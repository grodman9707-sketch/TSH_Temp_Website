// Chat tags, notification preference, @everyone, and @admin.
// Run: `node server/chat-mentions.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import {
  chatNotifyPref,
  chatNotifyTargets,
  divisionChatNotifyKey,
  mainChatNotifyKey,
  parseChatMentions,
  setChatNotifyPref,
  taggedUserIds,
} from "./chatMentions.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

const people = [
  { id: 1, name: "Pat" },
  { id: 2, name: "Pat Smith" },
  { id: 3, name: "Riley" },
];

console.log("Unit: tagging and notification preference:");
{
  const tagged = parseChatMentions("Hey @Pat Smith, are you free?", people);
  check("a spaced display name is tagged", tagged.userIds.includes(2) && !tagged.userIds.includes(1));
  const short = parseChatMentions("Hey @Pat, hello", people);
  check("a short display name is tagged", short.userIds.includes(1) && !short.userIds.includes(2));
  const special = parseChatMentions("@everyone please read this. @admin too.", people);
  check("@everyone is parsed", special.everyone === true);
  check("@admin is parsed", special.admin === true);
  const outsider = parseChatMentions("Hi @Nobody", people);
  check("a person who cannot see the chat is not tagged", outsider.userIds.length === 0);

  const members = [
    { id: 1, name: "Pat", chatNotifyPrefs: {} },
    { id: 2, name: "Pat Smith", chatNotifyPrefs: { main: "mentions" } },
    { id: 3, name: "Riley", chatNotifyPrefs: { main: "all" } },
    { id: 9, name: "Owner", chatNotifyPrefs: { main: "mentions" } },
  ];
  check("the default chat preference is all messages", chatNotifyPref(members[0], mainChatNotifyKey()) === "all");
  const stored = { id: 4 };
  setChatNotifyPref(stored, divisionChatNotifyKey(7), "mentions");
  check("a player can choose mentions only for one chat", chatNotifyPref(stored, divisionChatNotifyKey(7)) === "mentions");
  check("another chat stays on all messages", chatNotifyPref(stored, mainChatNotifyKey()) === "all");

  const plain = chatNotifyTargets({
    members,
    senderId: 1,
    mentions: parseChatMentions("Hello league", people),
    adminIds: [9],
    chatKey: mainChatNotifyKey(),
  });
  check(
    "a plain message notifies members on all, and skips mentions-only members",
    plain.some((item) => item.user.id === 3 && item.tagged === false) &&
      !plain.some((item) => item.user.id === 2) &&
      !plain.some((item) => item.user.id === 9) &&
      !plain.some((item) => item.user.id === 1)
  );

  const personTag = chatNotifyTargets({
    members,
    senderId: 1,
    mentions: parseChatMentions("Hi @Pat Smith", people),
    adminIds: [9],
    chatKey: mainChatNotifyKey(),
  });
  check(
    "a person tag notifies that player even when they chose mentions only",
    personTag.some((item) => item.user.id === 2 && item.tagged === true)
  );

  const everyone = taggedUserIds({
    mentions: parseChatMentions("@everyone", people),
    memberIds: members.map((member) => member.id),
    adminIds: [9],
    senderId: 1,
  });
  check("@everyone tags every member except the sender", everyone.has(2) && everyone.has(3) && everyone.has(9) && !everyone.has(1));
  const everyoneTargets = chatNotifyTargets({
    members,
    senderId: 1,
    mentions: parseChatMentions("@everyone", people),
    adminIds: [9],
    chatKey: mainChatNotifyKey(),
  });
  check(
    "@everyone notifies mentions-only members",
    everyoneTargets.some((item) => item.user.id === 2 && item.tagged) && everyoneTargets.some((item) => item.user.id === 9 && item.tagged)
  );

  const adminTagged = taggedUserIds({
    mentions: parseChatMentions("@admin", people),
    memberIds: members.map((member) => member.id),
    adminIds: [9],
    senderId: 1,
  });
  check("@admin tags chat admins only", adminTagged.has(9) && !adminTagged.has(2) && !adminTagged.has(3));
}

async function waitHealth(port, child) {
  const deadline = Date.now() + 15000;
  let lastErr;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error(`server exited early with ${child.exitCode}`);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw lastErr || new Error("server did not become healthy");
}

async function api(port, pathname, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function register(port, name, email) {
  return api(port, "/api/auth/register", {
    method: "POST",
    body: { name, email, password: "pass1234", regional: "international", dartcounterName: name.replace(/\s+/g, ""), avg: 50 },
  });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-chat-mentions-"));
const port = 18000 + Math.floor(Math.random() * 2000);
const child = spawn(process.execPath, [path.join(root, "server/index.js")], {
  cwd: root,
  env: { ...process.env, DATA_DIR: dir, PORT: String(port), HOST: "127.0.0.1", EMAIL_API_KEY: "" },
  stdio: ["ignore", "pipe", "pipe"],
});
let stderr = "";
let stdout = "";
child.stderr.on("data", (buf) => {
  stderr += buf.toString();
});
child.stdout.on("data", (buf) => {
  stdout += buf.toString();
});

try {
  await waitHealth(port, child);
  const appJs = await (await fetch(`http://127.0.0.1:${port}/app.js`)).text();
  check(
    "chat pages offer an @ picker and a settings menu",
    appJs.includes("data-mention-input") &&
      appJs.includes("data-act=\"toggle-chat-settings\"") &&
      appJs.includes("Only when tagged or mentioned") &&
      appJs.includes("All chat notifications") &&
      appJs.includes("@everyone") &&
      appJs.includes("@admin")
  );
  check(
    "Player Hub still has MAIN CHAT, and signed-in members can also open it from the header tab, menu, and chat bubble",
    appJs.includes("function mainChatPanel") &&
      appJs.includes("MAIN CHAT") &&
      appJs.includes('links.push(["/main-chat", "MAIN CHAT"])') &&
      appJs.includes('sideLinks.push(["/main-chat", "MAIN CHAT"])') &&
      !appJs.includes("function headerMainChatLink") &&
      appJs.includes("function headerChatLink") &&
      appJs.includes("function headerChatUnreadTotal") &&
      appJs.includes('data-act="toggle-chat-menu"') &&
      appJs.includes("function leaguesMainChatTab") &&
      appJs.includes("data-leagues-main-chat-tab")
  );

  const owner = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "GRodman9707@gmail.com", password: "Rodm@n85" },
  });
  check("owner login", owner.status === 200 && owner.data.token);
  const ownerTok = owner.data.token;
  const overview = await api(port, "/api/admin/overview", { token: ownerTok });
  const leagueIds = (overview.data.allLeagues || overview.data.leagues || []).map((league) => league.id);
  check("two divisions exist", leagueIds.length > 1);
  const leagueA = leagueIds[0];
  const leagueB = leagueIds.find((id) => id !== leagueA);

  const memberA = await register(port, "Tag Member Aye", "tag-member-aye@test.com");
  const memberB = await register(port, "Tag Member Bee", "tag-member-bee@test.com");
  const pending = await register(port, "Tag Pending", "tag-pending@test.com");
  const divAdmin = await register(port, "Tag Div Admin", "tag-div-admin@test.com");
  const otherAdmin = await register(port, "Tag Other Admin", "tag-other-admin@test.com");
  const head = await register(port, "Tag Head Admin", "tag-head-admin@test.com");
  check(
    "register players",
    [memberA, memberB, pending, divAdmin, otherAdmin, head].every((res) => res.status === 200 && res.data.token)
  );

  const place = async (userId, leagueId) =>
    api(port, "/api/admin/place-player", { method: "POST", token: ownerTok, body: { userId, leagueId } });
  check("place division A", (await place(memberA.data.user.id, leagueA)).status === 200);
  check("place division B", (await place(memberB.data.user.id, leagueB)).status === 200);
  check(
    "division admin A",
    (await api(port, "/api/admin/assign-admin", { method: "POST", token: ownerTok, body: { userId: divAdmin.data.user.id, leagueId: leagueA } })).status === 200
  );
  check(
    "division admin B",
    (await api(port, "/api/admin/assign-admin", { method: "POST", token: ownerTok, body: { userId: otherAdmin.data.user.id, leagueId: leagueB } })).status === 200
  );
  check(
    "head admin",
    (await api(port, "/api/admin/assign-head-admin", { method: "POST", token: ownerTok, body: { userId: head.data.user.id } })).status === 200
  );

  const dash = await (await fetch(`http://127.0.0.1:${port}/dashboard`)).text();
  check("Player Hub URL serves the app shell", dash.includes("/app.js"));

  const mainRead = await api(port, "/api/main-chat", { token: memberA.data.token });
  const mainPeople = (mainRead.data.chat?.mentionables?.people || []).map((person) => person.name);
  check("Main chat lists people who can see it", mainRead.status === 200 && mainPeople.includes("Tag Member Aye") && mainPeople.includes("Tag Pending"));
  check("Main chat @admin hint names owners and head admins", String(mainRead.data.chat?.adminTagHint || "").includes("Owners and head admins"));
  check("Main chat default notification preference is all", mainRead.data.chat?.notifyPref === "all");

  const pendingMain = await api(port, "/api/main-chat", { token: pending.data.token });
  check("pending signup can open Main chat", pendingMain.status === 200 && pendingMain.data.chat?.canPost === true);

  const divRead = await api(port, `/api/division-chats/${leagueA}`, { token: memberA.data.token });
  const divPeople = (divRead.data.chat?.mentionables?.people || []).map((person) => Number(person.id));
  check("division chat lists that division's members", divRead.status === 200 && divPeople.includes(memberA.data.user.id) && divPeople.includes(divAdmin.data.user.id));
  check("division chat does not list another division's player", !divPeople.includes(memberB.data.user.id));
  check("pending signup cannot open a division chat", (await api(port, `/api/division-chats/${leagueA}`, { token: pending.data.token })).status === 403);
  check(
    "division chat @admin hint names the division admin, head admins, and owners",
    String(divRead.data.chat?.adminTagHint || "").includes("division's admin") &&
      String(divRead.data.chat?.adminTagHint || "").includes("head admins") &&
      String(divRead.data.chat?.adminTagHint || "").includes("owners")
  );

  const pref = await api(port, "/api/main-chat/settings", {
    method: "POST",
    token: memberA.data.token,
    body: { notify: "mentions" },
  });
  check("a player can set Main chat to mentions only", pref.status === 200 && pref.data.notifyPref === "mentions" && pref.data.chat?.notifyPref === "mentions");
  const prefAgain = await api(port, "/api/main-chat", { token: memberA.data.token });
  check("the Main chat preference is saved", prefAgain.data.chat?.notifyPref === "mentions");
  const divPref = await api(port, `/api/division-chats/${leagueA}/settings`, {
    method: "POST",
    token: memberA.data.token,
    body: { notify: "mentions" },
  });
  check("a player can set a division chat to mentions only", divPref.status === 200 && divPref.data.chat?.notifyPref === "mentions");
  const otherChatPref = await api(port, `/api/division-chats/${leagueB}`, { token: memberB.data.token });
  check("another player's other chat stays on all", otherChatPref.data.chat?.notifyPref === "all");
  const outsiderSettings = await api(port, `/api/division-chats/${leagueA}/settings`, {
    method: "POST",
    token: memberB.data.token,
    body: { notify: "mentions" },
  });
  check("a player cannot change settings for a chat they cannot see", outsiderSettings.status === 403);

  stdout = "";
  const tagPost = await api(port, "/api/main-chat", {
    method: "POST",
    token: memberB.data.token,
    body: { body: "Hi @Tag Member Aye, welcome." },
  });
  const taggedMsg = (tagPost.data.chat?.messages || []).find((message) => message.body === "Hi @Tag Member Aye, welcome.");
  check("a person tag is stored on the Main chat message", tagPost.status === 200 && taggedMsg?.mentions?.userIds?.includes(memberA.data.user.id));
  await new Promise((r) => setTimeout(r, 80));
  check("tagging a mentions-only player still notifies them", stdout.includes("tag-member-aye@test.com") && stdout.includes("main_chat_tag"));

  stdout = "";
  const plainPost = await api(port, "/api/main-chat", {
    method: "POST",
    token: memberB.data.token,
    body: { body: "Just a league hello." },
  });
  check("a plain Main chat message posts", plainPost.status === 200);
  await new Promise((r) => setTimeout(r, 80));
  check("a mentions-only player is not notified of a plain message", !stdout.includes("tag-member-aye@test.com"));
  check("a player on all notifications is notified of a plain message", stdout.includes("tag-pending@test.com") && stdout.includes("main_chat"));

  stdout = "";
  const everyonePost = await api(port, `/api/division-chats/${leagueA}`, {
    method: "POST",
    token: divAdmin.data.token,
    body: { body: "@everyone fixtures are up." },
  });
  const everyoneMsg = (everyonePost.data.chat?.messages || []).find((message) => message.body === "@everyone fixtures are up.");
  check("@everyone is stored on a division chat message", everyonePost.status === 200 && everyoneMsg?.mentions?.everyone === true);
  await new Promise((r) => setTimeout(r, 80));
  check("@everyone notifies a mentions-only member of that chat", stdout.includes("tag-member-aye@test.com") && stdout.includes("division_chat_tag"));
  check("@everyone does not notify another division's player", !stdout.includes("tag-member-bee@test.com"));

  stdout = "";
  const adminDiv = await api(port, `/api/division-chats/${leagueA}`, {
    method: "POST",
    token: memberA.data.token,
    body: { body: "@admin can we move Thursday?" },
  });
  const adminDivMsg = (adminDiv.data.chat?.messages || []).find((message) => message.body === "@admin can we move Thursday?");
  check("@admin is stored on a division chat message", adminDiv.status === 200 && adminDivMsg?.mentions?.admin === true);
  await new Promise((r) => setTimeout(r, 80));
  check(
    "division @admin notifies that division's admin, head admins, and owners",
    stdout.includes("tag-div-admin@test.com") && stdout.includes("tag-head-admin@test.com") && stdout.includes("GRodman9707@gmail.com")
  );
  check("division @admin does not notify another division's admin", !stdout.includes("tag-other-admin@test.com"));
  check("division @admin does not notify a regular member who was not tagged", !stdout.includes("tag-member-aye@test.com"));

  check(
    "division admin can choose mentions only in Main chat",
    (await api(port, "/api/main-chat/settings", { method: "POST", token: divAdmin.data.token, body: { notify: "mentions" } })).data.notifyPref === "mentions"
  );

  stdout = "";
  const adminMain = await api(port, "/api/main-chat", {
    method: "POST",
    token: pending.data.token,
    body: { body: "@admin please look at reserve players." },
  });
  const adminMainMsg = (adminMain.data.chat?.messages || []).find((message) => message.body === "@admin please look at reserve players.");
  check("@admin is stored on a Main chat message", adminMain.status === 200 && adminMainMsg?.mentions?.admin === true);
  await new Promise((r) => setTimeout(r, 80));
  check(
    "Main chat @admin notifies owners and head admins",
    stdout.includes("GRodman9707@gmail.com") && stdout.includes("tag-head-admin@test.com")
  );
  check("Main chat @admin does not notify a division admin", !stdout.includes("tag-div-admin@test.com"));

  const ownerDiv = await api(port, `/api/division-chats/${leagueB}`, { token: ownerTok });
  check("an owner can still open every division chat", ownerDiv.status === 200 && ownerDiv.data.chat?.canPost === true);
} finally {
  child.kill("SIGTERM");
}

if (failures) {
  const tail = `${stdout}\n${stderr}`.trim().split("\n").slice(-50).join("\n");
  if (tail) console.error(tail);
  process.exit(1);
}
console.log("chat mention tests passed");
