// League-wide Main chat: membership checks on the API.
// Run: `node server/main-chat.test.js`
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { canAccessMainChat, canPostMainChat } from "./mainChat.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

console.log("Unit: Main chat membership:");
{
  const player = { id: 1 };
  check("a placed player can access Main chat", canAccessMainChat(player, { leagueIds: [3] }));
  check("a placed player can post in Main chat", canPostMainChat(player, { leagueIds: [3] }));
  check("a pending reserve player can access", canAccessMainChat(player, { leagueIds: [], adminLeagueIds: [], signedUp: true }));
  check("a pending reserve player can post", canPostMainChat(player, { signedUp: true }));
  check("a signed-in account that is not signed up cannot access", !canAccessMainChat(player, { leagueIds: [], adminLeagueIds: [], signedUp: false }));
  check("a division admin can access", canAccessMainChat({ id: 9 }, { adminLeagueIds: [3] }));
  check("an owner can access", canAccessMainChat({ id: 5 }, { owner: true, leagueIds: [], adminLeagueIds: [] }));
  check("an owner can post", canPostMainChat({ id: 5 }, { owner: true, leagueIds: [], adminLeagueIds: [] }));
  check("a head admin can access", canAccessMainChat({ id: 6 }, { headAdmin: true }));
  check("a signed-out visitor cannot access", !canAccessMainChat(null, { owner: true }));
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-main-chat-"));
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
    "signed-in members open a Main chat page from Player Hub and Admin desk",
    appJs.includes('data-main-chat-link="1"') &&
      appJs.includes("/main-chat") &&
      appJs.includes("MAIN CHAT") &&
      appJs.includes('form: "MAINCHAT"') &&
      appJs.includes('links.push(["/main-chat", "MAIN CHAT"])') &&
      !appJs.includes("headerMainChatLink") &&
      appJs.includes("function headerChatLink") &&
      appJs.includes("function mainChatPanel") &&
      appJs.includes("function pageMainChat") &&
      appJs.includes("data-main-chat-page") &&
      appJs.includes("function mainChatPanel") &&
      appJs.includes('sideLinks.push(["/main-chat", "MAIN CHAT"])') &&
      appJs.includes("function leaguesMainChatTab") &&
      appJs.includes("data-leagues-main-chat-tab") &&
      !appJs.includes("function mainChatPopup")
  );
  check(
    "division chat pages stay in place",
    appJs.includes('data-division-chat-link="') &&
      appJs.includes("/division-chats/") &&
      appJs.includes("function pageDivisionChat") &&
      appJs.includes("division-chat-page")
  );
  const chatPage = await fetch(`http://127.0.0.1:${port}/main-chat`);
  const chatHtml = await chatPage.text();
  check("Main chat URL serves the app shell", chatPage.ok && chatHtml.includes("/app.js"));

  const owner = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "GRodman9707@gmail.com", password: "Rodm@n85" },
  });
  check("owner login", owner.status === 200 && owner.data.token);
  const ownerTok = owner.data.token;
  const overview = await api(port, "/api/admin/overview", { token: ownerTok });
  const leagueIds = (overview.data.allLeagues || overview.data.leagues || []).map((league) => league.id);
  check("a division exists", leagueIds.length > 0);
  const leagueA = leagueIds[0];

  const member = await register(port, "Main Member", "main-member@test.com");
  const pending = await register(port, "Pending Reserve", "pending-reserve@test.com");
  const divAdmin = await register(port, "Main Div Admin", "main-div-admin@test.com");
  const head = await register(port, "Main Head Admin", "main-head-admin@test.com");
  check(
    "register players",
    [member, pending, divAdmin, head].every((res) => res.status === 200 && res.data.token)
  );

  check(
    "place member",
    (await api(port, "/api/admin/place-player", { method: "POST", token: ownerTok, body: { userId: member.data.user.id, leagueId: leagueA } })).status === 200
  );
  check(
    "division admin",
    (await api(port, "/api/admin/assign-admin", { method: "POST", token: ownerTok, body: { userId: divAdmin.data.user.id, leagueId: leagueA } })).status === 200
  );
  check(
    "head admin",
    (await api(port, "/api/admin/assign-head-admin", { method: "POST", token: ownerTok, body: { userId: head.data.user.id } })).status === 200
  );

  const anonRead = await api(port, "/api/main-chat");
  const anonPost = await api(port, "/api/main-chat", { method: "POST", body: { body: "hello" } });
  check("signed-out cannot read", anonRead.status === 401);
  check("signed-out cannot post", anonPost.status === 401);

  const empty = await api(port, "/api/main-chat", { method: "POST", token: member.data.token, body: { body: "   " } });
  check("empty message is rejected", empty.status === 400);

  const memberPost = await api(port, "/api/main-chat", {
    method: "POST",
    token: member.data.token,
    body: { body: "Anyone watching the darts tonight?" },
  });
  check("member can post", memberPost.status === 200 && memberPost.data.chat?.messages?.some((message) => message.body === "Anyone watching the darts tonight?"));
  const memberRead = await api(port, "/api/main-chat", { token: member.data.token });
  check("member can read", memberRead.status === 200 && memberRead.data.chat.messages.some((message) => message.body === "Anyone watching the darts tonight?"));

  const pendingRead = await api(port, "/api/main-chat", { token: pending.data.token });
  check("pending reserve player can read", pendingRead.status === 200 && pendingRead.data.chat.canPost === true);
  check(
    "pending reserve player can see the member message",
    pendingRead.data.chat.messages.some((message) => message.body === "Anyone watching the darts tonight?")
  );
  const pendingPost = await api(port, "/api/main-chat", {
    method: "POST",
    token: pending.data.token,
    body: { body: "Reserve player checking in." },
  });
  check("pending reserve player can post", pendingPost.status === 200 && pendingPost.data.chat.messages.some((message) => message.body === "Reserve player checking in."));

  const created = await api(port, "/api/admin/create-player", {
    method: "POST",
    token: ownerTok,
    body: { name: "Unlisted Account", email: "unlisted-account@test.com", password: "pass1234", dartcounterName: "UnlistedAccount" },
  });
  check("owner can create an unlisted account", created.status === 200 && created.data.user?.id);
  const outsiderLogin = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "unlisted-account@test.com", password: "pass1234" },
  });
  check("unlisted account can sign in", outsiderLogin.status === 200 && outsiderLogin.data.token);
  const outsiderRead = await api(port, "/api/main-chat", { token: outsiderLogin.data.token });
  const outsiderPost = await api(port, "/api/main-chat", { method: "POST", token: outsiderLogin.data.token, body: { body: "hello" } });
  check("non-member cannot read", outsiderRead.status === 403);
  check("non-member cannot post", outsiderPost.status === 403);

  const adminRead = await api(port, "/api/main-chat", { token: divAdmin.data.token });
  check("division admin can read", adminRead.status === 200 && adminRead.data.chat.canPost === true);
  const adminPost = await api(port, "/api/main-chat", {
    method: "POST",
    token: divAdmin.data.token,
    body: { body: "Division admin checking in." },
  });
  check("division admin can post", adminPost.status === 200 && adminPost.data.chat.messages.some((message) => message.body === "Division admin checking in."));

  const headRead = await api(port, "/api/main-chat", { token: head.data.token });
  const headPost = await api(port, "/api/main-chat", { method: "POST", token: head.data.token, body: { body: "Head admin here." } });
  check("head admin can read", headRead.status === 200);
  check("head admin can post", headPost.status === 200);

  const ownerRead = await api(port, "/api/main-chat", { token: ownerTok });
  check("owner can read", ownerRead.status === 200 && ownerRead.data.chat.canPost === true);
  check("owner can see the member message", ownerRead.data.chat.messages.some((message) => message.body === "Anyone watching the darts tonight?"));
  const ownerPost = await api(port, "/api/main-chat", {
    method: "POST",
    token: ownerTok,
    body: { body: "Owner checking in." },
  });
  check("owner can post", ownerPost.status === 200 && ownerPost.data.chat.messages.some((message) => message.body === "Owner checking in."));

  const memberReadOwner = await api(port, "/api/main-chat", { token: member.data.token });
  check(
    "member can read the owner message",
    memberReadOwner.status === 200 && memberReadOwner.data.chat.messages.some((message) => message.body === "Owner checking in.")
  );

  const publicPlayers = await api(port, "/api/players");
  check("public players payload does not include Main chat", !JSON.stringify(publicPlayers.data).includes("Anyone watching the darts tonight?"));
} finally {
  child.kill("SIGTERM");
}

if (failures) {
  const tail = `${stdout}\n${stderr}`.trim().split("\n").slice(-40).join("\n");
  if (tail) console.error(tail);
  process.exit(1);
}
console.log("main chat tests passed");
