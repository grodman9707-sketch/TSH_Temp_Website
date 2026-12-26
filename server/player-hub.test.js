// Player Hub keeps match tools up front and folds settings away.
// Run: `node server/player-hub.test.js`
import { spawn, spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}

function browserBin() {
  const named = ["google-chrome", "chrome", "msedge", "chromium"];
  for (const name of named) {
    const found = spawnSync(process.platform === "win32" ? "where" : "which", [name], { encoding: "utf8" });
    if (found.status === 0) return name;
  }
  const extras = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return extras.find((file) => fs.existsSync(file)) || "google-chrome";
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

function startServer(dataDir, port) {
  const child = spawn(process.execPath, [path.join(root, "server/index.js")], {
    cwd: root,
    env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", () => {});
  child.stdout.on("data", () => {});
  return child;
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.next = 1;
    this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (!msg.id || !this.pending.has(msg.id)) return;
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || "cdp error"));
      else resolve(msg.result);
    });
  }
  send(method, params = {}, timeoutMs = 15000) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function waitForJson(url, child) {
  const deadline = Date.now() + 15000;
  let lastErr;
  while (Date.now() < deadline) {
    if (child && child.exitCode != null) throw new Error(`browser exited early with ${child.exitCode}`);
    try {
      const res = await fetch(url);
      if (res.ok) return res.json();
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw lastErr || new Error(`timed out waiting for ${url}`);
}

async function evalValue(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "page eval failed");
  return result.result?.value;
}

async function waitFor(cdp, expression, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await evalValue(cdp, expression);
    if (last) return last;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`timed out waiting for page: ${JSON.stringify(last)}`);
}

const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
check("player hub folds settings into collapsible boxes", appJs.includes("function hubPanel") && appJs.includes('id: "player-profile"') && appJs.includes('id: "hub-account"') && appJs.includes('id: "hub-alerts"'));
check("player hub keeps one compact chat row", appJs.includes("function hubChatsPanel") && appJs.includes("hubChatsPanel()") && appJs.includes("hub-division-chats"));
check("player hub stats stay in one compact row", css.includes(".hub-stats") && css.includes(".hub-stat"));
check("cache bust covers the quieter player hub", html.includes("app.js?v=113") && html.includes("styles.css?v=113"));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-player-hub-"));
const port = 18000 + Math.floor(Math.random() * 2000);
const server = startServer(dir, port);
const chromeDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-player-hub-chrome-"));
const debugPort = 19000 + Math.floor(Math.random() * 2000);
const chrome = spawn(
  browserBin(),
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${chromeDir}`,
    "about:blank",
  ],
  { stdio: ["ignore", "pipe", "pipe"] }
);
chrome.stderr.on("data", () => {});
chrome.stdout.on("data", () => {});

try {
  await waitHealth(port, server);
  const login = await api(port, "/api/auth/login", {
    method: "POST",
    body: { email: "jasonjackson@tshdartsleague.com", password: "owner123" },
  });
  check("owner can sign in", login.status === 200 && Boolean(login.data.token));
  if (!login.data.token) throw new Error("no token");

  const list = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`, chrome);
  const page = list.find((t) => t.type === "page");
  if (!page?.webSocketDebuggerUrl) throw new Error("browser page target missing");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("browser websocket failed")), { once: true });
  });
  const cdp = new Cdp(ws);
  await cdp.send("Page.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `sessionStorage.setItem("tsh_token", ${JSON.stringify(login.data.token)});`,
  });
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/dashboard` });

  const hub = await waitFor(
    cdp,
    `(() => {
      const root = document.querySelector(".max-w-4xl");
      if (!root || !root.querySelector("h1") || !root.textContent.includes("PLAYER HUB")) return null;
      if (!root.querySelector("[data-hub-fold='hub-division-chats']")) return null;
      const folds = Object.fromEntries(
        [...root.querySelectorAll("details[data-hub-fold]")].map((el) => [el.getAttribute("data-hub-fold"), el.open])
      );
      const profileForm = root.querySelector('form[data-form="PROFILE"]');
      const accountForm = root.querySelector('form[data-form="ACCOUNT"]');
      return {
        nextMatch: root.textContent.includes("NEXT MATCH"),
        chats: Boolean(root.querySelector("[data-main-chat-link], [data-division-chat-link], .hub-chat-more")),
        divisionButtonsVisible: [...root.querySelectorAll("[data-division-chat-link]")].some((el) => {
          const fold = el.closest("details");
          return !fold || fold.open;
        }),
        folds,
        profileHidden: profileForm ? profileForm.getBoundingClientRect().height === 0 : false,
        accountHidden: accountForm ? accountForm.getBoundingClientRect().height === 0 : false,
        stats: root.querySelectorAll(".hub-stat").length,
        height: document.documentElement.scrollHeight,
      };
    })()`
  );

  check("player hub still leads with the next match", hub.nextMatch === true);
  check("player hub still offers chat links", hub.chats === true);
  check("owner hub keeps extra division chats folded", hub.folds["hub-division-chats"] === false && hub.divisionButtonsVisible === false);
  check("profile, account, and alerts start collapsed", hub.folds["player-profile"] === false && hub.folds["hub-account"] === false && hub.folds["hub-alerts"] === false);
  check("collapsed profile and account forms stay hidden", hub.profileHidden === true && hub.accountHidden === true);
  check("match counts stay in one three-tile row", hub.stats === 3);
  check("collapsed player hub is shorter than three desktop screens", hub.height < 2400);

  const opened = await evalValue(
    cdp,
    `(() => {
      const profile = document.getElementById("player-profile");
      profile.querySelector("summary").click();
      const form = profile.querySelector('form[data-form="PROFILE"]');
      return { open: profile.open, formVisible: form.getBoundingClientRect().height > 20 };
    })()`
  );
  check("player profile opens from its header", opened.open === true && opened.formVisible === true);

  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/dashboard#hub-account` });
  const hashed = await waitFor(
    cdp,
    `(() => {
      const account = document.getElementById("hub-account");
      if (!account || !document.querySelector("h1")) return null;
      if (!account.open) return null;
      return { open: account.open, formVisible: account.querySelector('form[data-form="ACCOUNT"]').getBoundingClientRect().height > 20 };
    })()`
  );
  check("account hash opens the account box", hashed.open === true && hashed.formVisible === true);

  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/dashboard` });
  const mobile = await waitFor(
    cdp,
    `(() => {
      const root = document.querySelector(".max-w-4xl");
      if (!root || !root.textContent.includes("PLAYER HUB")) return null;
      if (!root.querySelector("[data-hub-fold='hub-division-chats']")) return null;
      const stats = root.querySelector(".hub-stats");
      const statsBox = stats ? stats.getBoundingClientRect() : null;
      return {
        statsFit: statsBox ? statsBox.right <= window.innerWidth - 4 && statsBox.bottom <= window.innerHeight + 2 : false,
        pageOverflow: document.documentElement.scrollWidth <= window.innerWidth + 2,
        profileClosed: document.getElementById("player-profile")?.open === false,
        divisionChatsClosed: root.querySelector("[data-hub-fold='hub-division-chats']")?.open === false,
        height: document.documentElement.scrollHeight,
      };
    })()`
  );
  check("mobile player hub keeps the stat row on screen", mobile.statsFit === true);
  check("mobile player hub does not spill sideways", mobile.pageOverflow === true);
  check("mobile player profile stays collapsed", mobile.profileClosed === true);
  check("mobile owner hub keeps extra division chats folded", mobile.divisionChatsClosed === true);
  check("collapsed mobile player hub is shorter than five phone screens", mobile.height < 4200);

  ws.close();
} finally {
  server.kill("SIGTERM");
  chrome.kill("SIGTERM");
}

if (failures) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nplayer hub ok");
