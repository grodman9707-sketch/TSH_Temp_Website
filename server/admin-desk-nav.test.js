// Admin desk tabs and collapsed daily-work boxes.
// Run: `node server/admin-desk-nav.test.js`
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
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "page eval failed");
  }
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
check("desk tabs are rendered on the admin page", appJs.includes("function deskTabs") && appJs.includes('data-desk-tab-btn="') && appJs.includes('["matches", "Matches"'));
check("jumping a desk tool opens that section", appJs.includes("function revealDeskSection") && appJs.includes("data-desk-jump") && appJs.includes("function setDeskTab"));
check("daily work boxes are collapsible", ["approve-stats", "place-player", "fixtures", "owner-override", "league-requests"].every((id) => appJs.includes(`id: "${id}"`)));
check("stat tiles jump to the matching desk tool", appJs.includes('class="desk-stat-link"') && appJs.includes('"approve-stats"') && appJs.includes('"pending-signups"'));
check("desk tabs stay sticky under the site header", css.includes(".desk-tabs") && css.includes("position: sticky") && css.includes(".desk-tab.is-on"));
check("cache bust covers the desk tabs", html.includes("app.js?v=110") && html.includes("styles.css?v=110"));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-desk-nav-"));
const port = 18000 + Math.floor(Math.random() * 2000);
const server = startServer(dir, port);
const chromeDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsh-desk-nav-chrome-"));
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
  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/admin` });

  const desk = await waitFor(
    cdp,
    `(() => {
      const nav = document.querySelector(".desk-tabs");
      const root = document.querySelector(".max-w-7xl");
      if (!nav || !root?.querySelector("h1")?.textContent.includes("Owner desk")) return null;
      const tabs = [...nav.querySelectorAll("[data-desk-tab-btn]")].map((el) => el.textContent.trim().replace(/\\d+$/, "").trim());
      const tiles = [...document.querySelectorAll(".desk-stat-link")].map((el) => el.getAttribute("data-desk-jump"));
      const visible = [...document.querySelectorAll("[data-desk-panel]")].filter((el) => !el.hidden).map((el) => el.getAttribute("data-desk-panel"));
      return {
        tabs,
        tiles,
        visible,
        sticky: getComputedStyle(nav).position === "sticky",
        matchesOn: nav.querySelector('[data-desk-tab-btn="matches"]')?.classList.contains("is-on") === true,
        approveVisible: document.getElementById("approve-stats")?.closest("[data-desk-panel]")?.hidden === false,
        placeHidden: document.getElementById("place-player")?.closest("[data-desk-panel]")?.hidden === true,
        approveOpen: document.getElementById("approve-stats")?.open ?? null,
        placeOpen: document.getElementById("place-player")?.open ?? null,
        fixturesOpen: document.getElementById("fixtures")?.open ?? null,
        overrideOpen: document.getElementById("owner-override")?.open ?? null,
        height: document.documentElement.scrollHeight,
      };
    })()`
  );

  check("desk shows Matches, Players, Staff, and League tabs", ["Matches", "Players", "Staff", "League"].every((name) => desk.tabs.includes(name)));
  check("owner desk opens on the Matches tab", desk.matchesOn === true && desk.visible.join(",") === "matches");
  check("Matches tab shows approve stats and hides Place a player", desk.approveVisible === true && desk.placeHidden === true);
  check("desk tabs stay on screen while scrolling", desk.sticky === true);
  await evalValue(cdp, `window.scrollTo(0, 400)`);
  await new Promise((r) => setTimeout(r, 200));
  const desktopFit = await evalValue(
    cdp,
    `(() => {
      const nav = document.querySelector(".desk-tabs");
      const header = document.querySelector(".site-nav");
      const league = nav.querySelector('[data-desk-tab-btn="league"]');
      const bg = getComputedStyle(nav).backgroundColor;
      return {
        belowHeader: nav.getBoundingClientRect().top + 0.5 >= header.getBoundingClientRect().bottom,
        leagueVisible: Boolean(league && league.getBoundingClientRect().right <= window.innerWidth - 8),
        opaque: bg.startsWith("rgba(9, 11, 17, 0.9") || bg === "rgb(9, 11, 17)",
      };
    })()`
  );
  check("desk tabs sit fully below the site header", desktopFit.belowHeader === true);
  check("desktop tabs show League without clipping", desktopFit.leagueVisible === true);
  check("sticky desk tabs are opaque enough to hide the desk behind them", desktopFit.opaque === true);
  check("stat tiles jump to place, reserve, approve, and fixtures", desk.tiles.join(",") === "place-player,pending-signups,approve-stats,fixtures");
  check("daily work starts collapsed", desk.approveOpen === false && desk.placeOpen === false && desk.fixturesOpen === false && desk.overrideOpen === false);
  check("Matches tab is shorter than four desktop screens", desk.height < 3200);

  const jumped = await evalValue(
    cdp,
    `(() => {
      document.querySelector('[data-desk-jump="place-player"]').click();
      const box = document.getElementById("place-player");
      return {
        open: box?.open === true,
        hash: location.hash,
        tab: document.querySelector('[data-desk-tab-btn="players"]')?.classList.contains("is-on") === true,
        visible: box?.closest("[data-desk-panel]")?.hidden === false,
      };
    })()`
  );
  check("Place a player jump opens that box", jumped.open === true);
  check("Place a player jump switches to the Players tab", jumped.tab === true && jumped.visible === true);
  check("Place a player jump updates the address hash", jumped.hash === "#place-player");

  const afterScroll = await waitFor(
    cdp,
    `(() => {
      const box = document.getElementById("place-player");
      const nav = document.querySelector(".desk-tabs");
      if (!box || !nav || box.closest("[data-desk-panel]")?.hidden) return null;
      const top = box.getBoundingClientRect().top;
      const navBottom = nav.getBoundingClientRect().bottom;
      if (!(top >= navBottom - 4 && top < navBottom + 120)) return null;
      return { top, navBottom, scrolled: true };
    })()`
  );
  check("Place a player jump scrolls the box into view", afterScroll.scrolled && afterScroll.top >= afterScroll.navBottom - 4);

  const tileJump = await evalValue(
    cdp,
    `(() => {
      document.querySelector('[data-desk-tab-btn="matches"]').click();
      document.querySelector('.desk-stat-link[data-desk-jump="approve-stats"]').click();
      const box = document.getElementById("approve-stats");
      return {
        open: box?.open === true,
        hash: location.hash,
        tab: document.querySelector('[data-desk-tab-btn="matches"]')?.classList.contains("is-on") === true,
      };
    })()`
  );
  check("To confirm tile opens Approve match stats", tileJump.open === true && tileJump.hash === "#approve-stats" && tileJump.tab === true);

  const staffTab = await evalValue(
    cdp,
    `(() => {
      document.querySelector('[data-desk-tab-btn="staff"]').click();
      return {
        staffOn: document.querySelector('[data-desk-tab-btn="staff"]')?.classList.contains("is-on") === true,
        ownersVisible: document.getElementById("owners")?.closest("[data-desk-panel]")?.hidden === false,
        matchesHidden: document.querySelector('[data-desk-panel="matches"]')?.hidden === true,
      };
    })()`
  );
  check("Staff tab shows Owners and hides Matches", staffTab.staffOn === true && staffTab.ownersVisible === true && staffTab.matchesHidden === true);

  const afterJumpStay = await evalValue(
    cdp,
    `(() => {
      document.querySelector('[data-desk-jump="place-player"]').click();
      return true;
    })()`
  );
  await waitFor(
    cdp,
    `(() => {
      const box = document.getElementById("place-player");
      const nav = document.querySelector(".desk-tabs");
      if (!box || !nav || box.closest("[data-desk-panel]")?.hidden) return null;
      const top = box.getBoundingClientRect().top;
      const navBottom = nav.getBoundingClientRect().bottom;
      return top >= navBottom - 4 && top < navBottom + 120 ? true : null;
    })()`
  );
  await evalValue(
    cdp,
    `(() => {
      window.scrollTo(0, 0);
      document.querySelector("[data-act=open-menu]")?.click();
      return true;
    })()`
  );
  const noHashJump = await waitFor(
    cdp,
    `(() => {
      if (!document.querySelector(".sidebar.open")) return null;
      return { scrollY: window.scrollY, hash: location.hash };
    })()`
  );
  check("opening the menu after a desk jump does not re-scroll to the hash", afterJumpStay === true && noHashJump.scrollY < 40);
  await evalValue(cdp, `document.querySelector("[data-act=close-menu]")?.click()`);
  await waitFor(cdp, `!document.querySelector(".sidebar.open")`);

  const chatNav = await evalValue(
    cdp,
    `(() => {
      window.scrollTo(0, 0);
      const link = document.querySelector("[data-division-chat-link]");
      const href = link?.getAttribute("href") || "";
      link?.click();
      return { href, hash: location.hash };
    })()`
  );
  const chatPage = await waitFor(
    cdp,
    `(() => {
      const page = document.querySelector("[data-division-chat-page]");
      const composer = document.querySelector('.division-chat-composer textarea[name="body"]');
      if (!page || !location.pathname.startsWith("/division-chats/")) return null;
      return {
        path: location.pathname,
        title: document.querySelector(".division-chat-title")?.textContent || "",
        composer: Boolean(composer),
        popup: Boolean(document.querySelector(".chat-modal")),
        log: Boolean(document.querySelector(".division-chat-log")),
      };
    })()`
  );
  check("Admin desk division chat opens its own page", Boolean(chatNav.href) && chatPage.path === chatNav.href && chatPage.composer && chatPage.log && !chatPage.popup);
  const sent = await evalValue(
    cdp,
    `(() => {
      const form = document.querySelector('form[data-form="DIVISIONCHAT"]');
      const box = form?.querySelector('textarea[name="body"]');
      if (!form || !box) return false;
      box.value = "Owner desk chat check";
      box.dispatchEvent(new Event("input", { bubbles: true }));
      form.requestSubmit();
      return true;
    })()`
  );
  const posted = await waitFor(
    cdp,
    `(() => {
      const body = [...document.querySelectorAll(".division-chat-msg .match-chat-body")].map((el) => el.textContent);
      return body.includes("Owner desk chat check") ? { ok: true, path: location.pathname } : null;
    })()`
  );
  check("division chat page can send a message", sent === true && posted.ok === true && posted.path === chatNav.href);

  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/admin` });
  const mobile = await waitFor(
    cdp,
    `(() => {
      const nav = document.querySelector(".desk-tabs");
      if (!nav || !document.querySelector("h1")?.textContent.includes("Owner desk")) return null;
      const tabs = [...nav.querySelectorAll("[data-desk-tab-btn]")];
      return {
        jumpVisible: nav.getBoundingClientRect().height > 40,
        tabCount: tabs.length,
        tabsFit: tabs.every((el) => el.getBoundingClientRect().right <= window.innerWidth - 4),
        pageOverflow: document.documentElement.scrollWidth <= window.innerWidth + 2,
        height: document.documentElement.scrollHeight,
      };
    })()`
  );
  check("mobile desk still shows the tabs", mobile.jumpVisible === true && mobile.tabCount === 4);
  check("mobile tabs stay on one row", mobile.tabsFit === true);
  check("mobile desk does not spill sideways", mobile.pageOverflow === true);
  check("collapsed mobile Matches tab is shorter than eight phone screens", mobile.height < 6800);

  ws.close();
} finally {
  server.kill("SIGTERM");
  chrome.kill("SIGTERM");
}

if (failures) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nadmin desk nav ok");
