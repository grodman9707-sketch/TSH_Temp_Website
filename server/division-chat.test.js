// Division chats: one room per division, with membership checks on the API.
// Run: `node server/division-chat.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { canAccessDivisionChat, canPostDivisionChat } from "./divisionChat.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

console.log("Unit: division chat membership:");
{
  const player = { id: 1 };
  check("a placed player can access their division", canAccessDivisionChat(player, 3, { leagueIds: [3] }));
  check("a placed player can post in their division", canPostDivisionChat(player, 3, { leagueIds: [3] }));
  check("another division's player cannot access", !canAccessDivisionChat(player, 3, { leagueIds: [4] }));
  check("the division admin can access", canAccessDivisionChat({ id: 9 }, 3, { adminLeagueIds: [3] }));
  check("another division's admin cannot access", !canAccessDivisionChat({ id: 8 }, 3, { adminLeagueIds: [4] }));
  check("an owner can access every division", canAccessDivisionChat({ id: 5 }, 3, { owner: true, leagueIds: [], adminLeagueIds: [] }));
  check("an owner can post in every division", canPostDivisionChat({ id: 5 }, 4, { owner: true, leagueIds: [], adminLeagueIds: [] }));
  check("a head admin can access every division", canAccessDivisionChat({ id: 6 }, 3, { headAdmin: true }));
  check("an unplaced player cannot access", !canAccessDivisionChat(player, 3, { leagueIds: [] }));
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-division-chat-"));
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
    "signed-in members open a division chat page from the division page, Player Hub, and Admin desk",
    appJs.includes('data-division-chat-link="') &&
      appJs.includes("/division-chats/") &&
      appJs.includes("DIVISION CHAT") &&
      appJs.includes('form: "DIVISIONCHAT"') &&
      appJs.includes("function divisionChatPanel") &&
      appJs.includes("function pageDivisionChat") &&
      appJs.includes("division-chat-page") &&
      appJs.includes("data-mention-input") &&
      !appJs.includes("function divisionChatPopup")
  );
  const chatPage = await fetch(`http://127.0.0.1:${port}/division-chats/1`);
  const chatHtml = await chatPage.text();
  check("division chat URLs serve the app shell", chatPage.ok && chatHtml.includes("/app.js"));
  check(
    "division chat page stays a full page, not a popup",
    appJs.includes("function pageDivisionChat") &&
      appJs.includes("division-chat-page") &&
      !appJs.includes("function divisionChatPopup")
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

  const memberA = await register(port, "Member Aye", "member-aye@test.com");
  const memberB = await register(port, "Member Bee", "member-bee@test.com");
  const stranger = await register(port, "Unplaced Chat", "unplaced-chat@test.com");
  const divAdmin = await register(port, "Div Admin Room", "div-admin-room@test.com");
  const otherAdmin = await register(port, "Other Admin Room", "other-admin-room@test.com");
  const head = await register(port, "Head Admin Room", "head-admin-room@test.com");
  check(
    "register players",
    [memberA, memberB, stranger, divAdmin, otherAdmin, head].every((res) => res.status === 200 && res.data.token)
  );

  const place = async (userId, leagueId) =>
    api(port, "/api/admin/place-player", { method: "POST", token: ownerTok, body: { userId, leagueId } });
  check("place division A", (await place(memberA.data.user.id, leagueA)).status === 200);
  check("place division B", (await place(memberB.data.user.id, leagueB)).status === 200);

  const assignAdmin = async (userId, leagueId) =>
    api(port, "/api/admin/assign-admin", { method: "POST", token: ownerTok, body: { userId, leagueId } });
  check("division admin A", (await assignAdmin(divAdmin.data.user.id, leagueA)).status === 200);
  check("division admin B", (await assignAdmin(otherAdmin.data.user.id, leagueB)).status === 200);
  check(
    "head admin",
    (await api(port, "/api/admin/assign-head-admin", { method: "POST", token: ownerTok, body: { userId: head.data.user.id } })).status === 200
  );

  const anonList = await api(port, "/api/division-chats");
  const anonRead = await api(port, `/api/division-chats/${leagueA}`);
  const anonPost = await api(port, `/api/division-chats/${leagueA}`, { method: "POST", body: { body: "hello" } });
  check("unauthenticated cannot list", anonList.status === 401);
  check("unauthenticated cannot read", anonRead.status === 401);
  check("unauthenticated cannot post", anonPost.status === 401);

  const empty = await api(port, `/api/division-chats/${leagueA}`, { method: "POST", token: memberA.data.token, body: { body: "   " } });
  check("empty message is rejected", empty.status === 400);

  const memberPost = await api(port, `/api/division-chats/${leagueA}`, {
    method: "POST",
    token: memberA.data.token,
    body: { body: "Anyone free Thursday?" },
  });
  check("member can post", memberPost.status === 200 && memberPost.data.chat?.messages?.some((message) => message.body === "Anyone free Thursday?"));
  const memberRead = await api(port, `/api/division-chats/${leagueA}`, { token: memberA.data.token });
  check("member can read", memberRead.status === 200 && memberRead.data.chat.messages.some((message) => message.body === "Anyone free Thursday?"));

  const otherRead = await api(port, `/api/division-chats/${leagueA}`, { token: memberB.data.token });
  const otherPost = await api(port, `/api/division-chats/${leagueA}`, { method: "POST", token: memberB.data.token, body: { body: "Not my division" } });
  check("other division cannot read", otherRead.status === 403);
  check("other division cannot post", otherPost.status === 403);
  const otherList = await api(port, "/api/division-chats", { token: memberB.data.token });
  const otherIds = new Set((otherList.data.chats || []).map((chat) => chat.leagueId));
  check("other division list does not include this room", otherList.status === 200 && otherIds.has(leagueB) && !otherIds.has(leagueA));

  const strangerRead = await api(port, `/api/division-chats/${leagueA}`, { token: stranger.data.token });
  const strangerPost = await api(port, `/api/division-chats/${leagueA}`, { method: "POST", token: stranger.data.token, body: { body: "hello" } });
  check("unplaced player cannot read", strangerRead.status === 403);
  check("unplaced player cannot post", strangerPost.status === 403);

  const adminRead = await api(port, `/api/division-chats/${leagueA}`, { token: divAdmin.data.token });
  check("division admin can read", adminRead.status === 200 && adminRead.data.chat.canPost === true);
  const adminPost = await api(port, `/api/division-chats/${leagueA}`, {
    method: "POST",
    token: divAdmin.data.token,
    body: { body: "Thursday works for me." },
  });
  check("division admin can post", adminPost.status === 200 && adminPost.data.chat.messages.some((message) => message.body === "Thursday works for me."));
  const otherAdminRead = await api(port, `/api/division-chats/${leagueA}`, { token: otherAdmin.data.token });
  const otherAdminPost = await api(port, `/api/division-chats/${leagueA}`, {
    method: "POST",
    token: otherAdmin.data.token,
    body: { body: "Wrong room" },
  });
  check("other division admin cannot read", otherAdminRead.status === 403);
  check("other division admin cannot post", otherAdminPost.status === 403);

  const ownerList = await api(port, "/api/division-chats", { token: ownerTok });
  const ownerIds = new Set((ownerList.data.chats || []).map((chat) => chat.leagueId));
  check("owner can list every division chat", ownerList.status === 200 && ownerIds.has(leagueA) && ownerIds.has(leagueB));
  const ownerReadA = await api(port, `/api/division-chats/${leagueA}`, { token: ownerTok });
  const ownerReadB = await api(port, `/api/division-chats/${leagueB}`, { token: ownerTok });
  check("owner can read a division they are not placed in", ownerReadA.status === 200 && ownerReadA.data.chat.messages.some((message) => message.body === "Anyone free Thursday?"));
  check("owner can read the other division chat", ownerReadB.status === 200 && ownerReadB.data.chat.canPost === true);
  const ownerPostB = await api(port, `/api/division-chats/${leagueB}`, {
    method: "POST",
    token: ownerTok,
    body: { body: "Owner checking in." },
  });
  check("owner can post in a division they are not a member of", ownerPostB.status === 200 && ownerPostB.data.chat.messages.some((message) => message.body === "Owner checking in."));

  const headRead = await api(port, `/api/division-chats/${leagueA}`, { token: head.data.token });
  const headPost = await api(port, `/api/division-chats/${leagueB}`, { method: "POST", token: head.data.token, body: { body: "Head admin here." } });
  check("head admin can read a division chat", headRead.status === 200);
  check("head admin can post in a division chat", headPost.status === 200);

  const publicDivision = await api(port, `/api/leagues/${leagueA}`);
  check("public division payload does not include the chat", !JSON.stringify(publicDivision.data).includes("Anyone free Thursday?"));

  const memberBReadOwn = await api(port, `/api/division-chats/${leagueB}`, { token: memberB.data.token });
  check(
    "division B member can read the owner message",
    memberBReadOwn.status === 200 && memberBReadOwn.data.chat.messages.some((message) => message.body === "Owner checking in.")
  );
} finally {
  child.kill("SIGTERM");
}

if (failures) {
  const tail = `${stdout}\n${stderr}`.trim().split("\n").slice(-40).join("\n");
  if (tail) console.error(tail);
  process.exit(1);
}
console.log("division chat tests passed");
