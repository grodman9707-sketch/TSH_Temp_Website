import { hasNumericExtracted, mergeOcrStats, overlayExtractedStats, pickBestOcrText, shouldInvertLuma } from "./ocrParse.js";
import { applyAnnouncementFormat, announcementsForHome, formatAnnouncementBody, NEWS_EMOJIS, newsTabShouldGlow } from "./announcementFormat.js";
import { divisionSpotCards, openSpotLabel, placePlayerOptionLabel, unplacedPlaceChoices } from "./placePlayers.js";
import { fixtureWeekGroups, fixtureWeekTitle, selectFixtureWeek } from "./fixtureWeeks.js";
import { nextWheelRotation, wheelPlan, wheelStopRotation, wheelSvg } from "./tournamentWheel.js";

const TOKEN_KEY = "tsh_token";
const REMEMBER_KEY = "tsh_remember";
const LEAGUE_MESSENGER_INVITES = [
  {
    id: "friendlies",
    label: "TSH Waiting List",
    shortLabel: "TSH Waiting List",
    href: "https://m.me/j/vlpYxGLbrtubBKI6/?send_source=gc%3Acopy_invite_link_c",
    blurb: "Open the TSH Waiting List.",
  },
  {
    id: "tsh",
    label: "TSH General Chat",
    shortLabel: "TSH General Chat",
    href: "https://m.me/j/0cIs92X7ME8Bhrbf/?send_source=gc%3Acopy_invite_link_c",
    blurb: "Open TSH General Chat.",
  },
];
const $ = (sel, el = document) => el.querySelector(sel);

const state = {
  path: location.pathname,
  user: null,
  dartcounterSignIn: false,
  menu: false,
  noticeOpen: false,
  navTree: null,
  standingsTicker: null,
  data: {},
  error: "",
  notice: "",
  selectedResultId: null,
  shotDrafts: {},
  autoScannedId: null,
  scanningStats: false,
  chatSettingsOpen: false,
  chatMenuOpen: false,
  chatMention: null,
  signup: {
    step: 1,
    name: "",
    email: "",
    password: "",
    regional: "",
    dartcounterName: "",
    nickname: "",
    avg: "",
    clicked: {},
  },
  reset: { email: "", sent: false },
  inviteCopied: false,
  structureOpenIds: [],
  structureAddOpen: false,
  editingDivisionId: null,
  deskFolds: {},
  hubFolds: {},
  deskTab: "matches",
  manageLeagueOpenIds: [],
  noticeLeagueOpenIds: [],
  noticeFixtureId: null,
  overrideLeagueId: "",
  overrideFixtureId: null,
  wheelForcePlay: null,
  wheelHold: false,
  wheelSpinning: null,
  tournamentDirty: false,
  tournamentPoll: null,
  podiumEventId: null,
  tournamentBubble: 0,
  playerCard: null,
};

function token() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}
function wantsRemember() {
  try {
    return localStorage.getItem(REMEMBER_KEY) === "1";
  } catch {
    return false;
  }
}
function storeToken(tok, remember) {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    if (remember) localStorage.setItem(REMEMBER_KEY, "1");
    else localStorage.removeItem(REMEMBER_KEY);
    if (!tok) return;
    if (remember) localStorage.setItem(TOKEN_KEY, tok);
    else sessionStorage.setItem(TOKEN_KEY, tok);
  } catch {
    /* private mode */
  }
}
function clearToken() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REMEMBER_KEY);
  } catch {
    /* private mode */
  }
}
function avatarImg(user, size = 40) {
  if (!user) return "";
  const label = esc(user.nickname || user.name || "Player");
  if (user.hasAvatar || user.avatarUrl) {
    return `<img src="${esc(user.avatarUrl || `/api/users/${user.id}/avatar`)}" alt="${label}" class="avatar" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`;
  }
  const letter = String(user.nickname || user.name || "?").trim().slice(0, 1).toUpperCase() || "?";
  return `<span class="avatar avatar-fallback" style="width:${size}px;height:${size}px;font-size:${Math.max(12, Math.round(size * 0.4))}px">${letter}</span>`;
}
function userRoles(u) {
  const roles = Array.isArray(u?.roles) ? u.roles.map(String) : [];
  if (u?.role && u.role !== "player") roles.unshift(String(u.role));
  return [...new Set(roles.filter((r) => r && r !== "player"))];
}
function hasRole(u, role) {
  if (!u) return false;
  if (role === "player") return true;
  return userRoles(u).includes(role);
}
function roleLabel(u) {
  const roles = userRoles(u);
  const labels = [];
  if (roles.includes("owner")) labels.push("Owner");
  if (roles.includes("head_admin")) labels.push("Head Admin");
  if (roles.includes("admin")) labels.push("Division Admin");
  return labels.length ? labels.join(" · ") : "Player";
}
function isOwner(u = state.user) {
  return hasRole(u, "owner");
}
function isHeadAdmin(u = state.user) {
  return hasRole(u, "head_admin");
}
function canOverride(u = state.user) {
  return isOwner(u) || isHeadAdmin(u);
}
function isStaff(u = state.user) {
  return hasRole(u, "owner") || hasRole(u, "head_admin") || hasRole(u, "admin");
}
function afterAuthPath(user = state.user) {
  if (user?.communityJoinPending) return "/sign-up";
  return isStaff(user) ? "/admin" : "/dashboard";
}
function joinLinkStatus(id, on) {
  if (id === "tsh") return on ? "Opened — chat opened in a new tab" : "Click to open the chat";
  return on ? "Opened — waiting list in a new tab" : "Click to open the waiting list";
}
function markJoinLinkOpened(id) {
  if (!id) return;
  state.signup.clicked = { ...(state.signup.clicked || {}), [id]: true };
  state.error = "";
}
function refreshJoinCommunityControls() {
  const clicked = state.signup.clicked || {};
  document.querySelectorAll("[data-act=join-link][data-link]").forEach((el) => {
    const id = el.dataset.link;
    const on = Boolean(clicked[id]);
    el.classList.toggle("clicked", on);
    const status = el.querySelector(".join-link-status");
    if (status) status.textContent = joinLinkStatus(id, on);
  });
}
async function finishCommunityJoin(dest = "/dashboard") {
  const d = await api("/api/account/community-join", { method: "POST", body: JSON.stringify({ requested: true }) });
  if (d.user) state.user = d.user;
  state.signup.clicked = {};
  go(dest);
}
function messengerInvites(league) {
  const list = Array.isArray(league?.messengerInvites) ? league.messengerInvites : [];
  if (!list.length) return LEAGUE_MESSENGER_INVITES;
  return list.map((item, i) => {
    const fallback = LEAGUE_MESSENGER_INVITES[i] || LEAGUE_MESSENGER_INVITES[0];
    return {
      id: item.id || fallback.id,
      label: item.label || fallback.label,
      shortLabel: item.shortLabel || item.label || fallback.shortLabel,
      href: item.href || fallback.href,
      blurb: item.blurb || fallback.blurb,
    };
  });
}
function tshMessengerGroup(league) {
  const list = messengerInvites(league);
  return list.find((m) => m.id === "tsh") || list[list.length - 1] || null;
}
function inviteUrl() {
  try {
    return `${location.origin}/invite`;
  } catch {
    return "/invite";
  }
}
function inviteShareInner() {
  const url = inviteUrl();
  return `<h3 class="text-xl font-bold">Invite a player</h3>
    <p class="mt-2 text-sm text-muted">Share this link with anyone you want in the league. They can sign up from it.</p>
    <div class="invite-row mt-4">
      <input class="invite-url" value="${esc(url)}" readonly aria-label="League invite link">
      <button type="button" class="btn-gold" data-act="copy-invite">${state.inviteCopied ? "Copied" : "Copy link"}</button>
    </div>`;
}
function inviteShareCard() {
  return `<div class="invite-card community-card glass rounded-xl p-5 hover:border-primary sm:p-6 md:col-span-2">${inviteShareInner()}</div>`;
}
function userLeagueIds(u) {
  if (Array.isArray(u?.leagueIds)) {
    return [...new Set(u.leagueIds.map(Number).filter(Boolean))];
  }
  if (u?.leagueId) return [Number(u.leagueId)];
  return [];
}
function isInjuredIn(u, leagueId) {
  return Array.isArray(u?.injuredLeagueIds) && u.injuredLeagueIds.map(Number).includes(Number(leagueId));
}
function standingRows(rows) {
  let place = 0;
  return (rows || []).map((row) => {
    const injured = Boolean(row.injured);
    return { ...row, injured, rank: injured ? "*" : String(++place) };
  });
}
function takenSeatNote(seat) {
  if (!seat) return "";
  const open = Number(seat.matches) || 0;
  const played = Number(seat.playedRenamed) || 0;
  const bits = [];
  if (open) bits.push(`${open} unplayed match${open === 1 ? "" : "es"}`);
  if (played) bits.push(`${played} played result${played === 1 ? "" : "s"}, including the wins and losses`);
  if (!bits.length) return "";
  return `They took over ${seat.replacedName}'s ${bits.join(" and ")}.`;
}
function screenshotUrl(id, slot = 1) {
  return `/api/fixtures/${id}/screenshot?slot=${slot}&token=${encodeURIComponent(token())}`;
}
function loadImageEl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "use-credentials";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load screenshot for reading"));
    img.src = src;
  });
}
async function fetchShotAsDataUrl(id, slot) {
  const headers = {};
  if (token()) headers.Authorization = `Bearer ${token()}`;
  const res = await fetch(screenshotUrl(id, slot), { credentials: "same-origin", headers });
  if (!res.ok) throw new Error(`Could not load screenshot ${slot}`);
  return fileToDataUrl(await res.blob());
}
function canvasSlice(img, sx, sy, sw, sh, { invert = false, contrast = 1, scale = 1, threshold = 0 } = {}) {
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];
    if (invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }
    if (contrast !== 1) {
      r = Math.min(255, Math.max(0, (r - 128) * contrast + 128));
      g = Math.min(255, Math.max(0, (g - 128) * contrast + 128));
      b = Math.min(255, Math.max(0, (b - 128) * contrast + 128));
    }
    let y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    if (threshold) y = y >= threshold ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}
function sampleLuma(img) {
  const w = 48;
  const h = Math.max(1, Math.round((img.height / Math.max(img.width, 1)) * w));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let sum = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return n ? sum / n : 255;
}
function findOrangeBand(img) {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height);
  let start = -1;
  let end = -1;
  for (let y = 0; y < height; y++) {
    let orange = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r > 180 && g > 80 && g < 210 && b < 90 && r > g + 20) orange++;
    }
    if (orange / width > 0.18) {
      if (start < 0) start = y;
      end = y;
    }
  }
  return start >= 0 && end - start > 40 ? { start, end } : null;
}
function dartCounterOcrVariants(img) {
  const w = img.width;
  const h = img.height;
  const invert = shouldInvertLuma(sampleLuma(img));
  const scale = w < 900 ? 2 : 1;
  const contrast = invert ? 1.85 : 1.35;
  const threshold = invert ? 148 : 162;
  const prep = (sx, sy, sw, sh) => canvasSlice(img, sx, sy, sw, sh, { invert, contrast, scale, threshold });
  const variants = [prep(0, 0, w, h)];
  const orange = findOrangeBand(img);
  if (orange) {
    const top = Math.max(0, orange.start - 8);
    variants.push(prep(0, top, w, Math.min(h, orange.end + 8) - top));
    const bodyY = Math.min(h - 8, orange.end + 4);
    if (h - bodyY > 40) variants.push(prep(0, bodyY, w, h - bodyY));
  } else {
    const cropY = Math.round(h * 0.04);
    variants.push(prep(0, cropY, w, Math.max(40, Math.round(h * 0.92) - cropY)));
  }
  return variants;
}
function nDisp(v) {
  return v || v === 0 ? v : "";
}
function sideStat(f, side, key) {
  const src = overlayExtractedStats(f) || f;
  if (key === "180") return nDisp(src[`${side}180`] ?? src[`${side}OneEighties`]);
  return nDisp(src[`${side}${key}`]);
}
function matchStatsFields(f, { disabled = false } = {}) {
  const field = (side, key, label, extra = "") =>
    `<label class="stat-field"><span>${label}</span><input name="${side}${key}" type="number" min="0" ${extra} ${disabled ? "disabled" : ""} value="${sideStat(f, side, key)}"></label>`;
  const col = (side, name) => `
    <div class="stat-col">
      <h3 class="stat-player">${esc(name)}</h3>
      ${field(side, "Legs", "Legs won", 'max="5" required')}
      ${field(side, "Avg", "3DA", 'step="0.01"')}
      ${field(side, "Checkout", "Highest checkout", 'max="170"')}
      ${field(side, "BestLeg", "Best leg (fewest darts)")}
      ${field(side, "60", "60+")}
      ${field(side, "80", "80+")}
      ${field(side, "100", "100+")}
      ${field(side, "120", "120+")}
      ${field(side, "140", "140+")}
      ${field(side, "160", "160+")}
      ${field(side, "180", "180s")}
    </div>`;
  return `<div class="stat-cols">${col("home", f.homeName)}${col("away", f.awayName)}</div>`;
}
function matchStatsForm(f, formKind, buttonLabel) {
  return `<form class="stat-entry" data-form="${formKind}" data-id="${f.id}">
    ${matchStatsFields(f)}
    <button class="btn-gold w-full mt-4">${buttonLabel}</button>
  </form>`;
}
function matchShot(f, slot) {
  const has = slot === 2 ? f.screenshot2 : f.screenshot1;
  const by = slot === 2 ? f.screenshot2ByName : f.screenshot1ByName;
  return `<div class="shot-card current">
    <div class="text-xs uppercase tracking-widest text-muted">Screenshot ${slot}${by ? ` · ${esc(by)}` : ""}</div>
    ${
      has
        ? `<img class="result-shot mt-3" src="${screenshotUrl(f.id, slot)}" alt="Screenshot ${slot} for ${esc(f.homeName)} vs ${esc(f.awayName)}">`
        : `<div class="shot-empty mt-3">Screenshot ${slot} not uploaded yet</div>`
    }
  </div>`;
}
function statsDesk(matches, selectedId, { formKind, buttonLabel, emptyText, actions, hidePicker } = {}) {
  if (!matches.length) return `<p class="mt-3 text-muted">${emptyText || "Nothing waiting."}</p>`;
  const selected = matches.find((f) => f.id === Number(selectedId)) || matches[0];
  const picker = hidePicker
    ? ""
    : `<div class="match-picker">
      ${matches
        .map(
          (f) =>
            `<button type="button" class="match-chip${f.id === selected.id ? " selected" : ""}" data-act="pick-result" data-id="${f.id}">
              ${esc(f.homeName)} vs ${esc(f.awayName)}
              <span>Week ${f.week}${f.screenshotCount ? ` · ${f.screenshotCount}/2 shots` : ""}${f.extractedPending ? " · extracted" : ""}</span>
            </button>`
        )
        .join("")}
    </div>`;
  return `${picker}
    <div class="stats-desk">
      <div class="stats-shots">
        ${matchShot(selected, 1)}
        ${matchShot(selected, 2)}
      </div>
      <div class="stats-form-wrap">
        <div class="text-xs uppercase tracking-widest text-muted">${esc(selected.leagueName)} · Week ${selected.week}</div>
        <h3 class="mt-1 font-semibold">${esc(selected.homeName)} vs ${esc(selected.awayName)}</h3>
        <p class="mt-1 text-sm text-muted">${
          selected.status === "submitted"
            ? "Both players confirmed these stats. Check the screenshots, correct anything if needed, then save. Nothing hits the table until you approve."
            : hasNumericExtracted(selected.extractedStats)
            ? "Stats were filled in below. Check every number, correct anything that looks wrong, then save. Nothing hits the table until you verify."
            : "Enter stats for each player from this match’s two screenshots. Saving updates the league table (1 point per leg + 2 for the win)."
        }</p>
        ${selected.status === "submitted" ? `<p class="mt-2 text-xs font-bold tracking-widest gold">PLAYER-VERIFIED · AWAITING YOUR APPROVAL</p>` : ""}
        ${hasNumericExtracted(selected.extractedStats) && selected.status !== "submitted" ? `<p class="mt-2 text-xs font-bold tracking-widest gold">AWAITING YOUR VERIFY</p>` : ""}
        ${
          !hasNumericExtracted(selected.extractedStats) && selected.ocrRawText
            ? `<details class="mt-3"><summary class="text-xs font-bold tracking-widest gold">TEXT READ FROM SCREENSHOTS</summary><pre class="ocr-raw mt-2">${esc(selected.ocrRawText)}</pre></details>`
            : ""
        }
        <form class="mt-3" data-form="SCANSTATS" data-id="${selected.id}"><button type="submit" class="btn-ghost">SCAN SCREENSHOTS</button></form>
        ${matchStatsForm(selected, formKind, buttonLabel)}
        ${actions ? actions(selected) : ""}
      </div>
    </div>`;
}
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read screenshot"));
    reader.readAsDataURL(file);
  });
}
function fileToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 512;
      const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
      canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that photo. Use a PNG, JPG, or WEBP."));
    };
    img.src = url;
  });
}

let tesseractLoader = null;
const TESSERACT_SRCS = [
  "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
  "https://unpkg.com/tesseract.js@5/dist/tesseract.min.js",
];
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoader) return tesseractLoader;
  tesseractLoader = (async () => {
    let lastErr;
    for (const src of TESSERACT_SRCS) {
      try {
        await loadScript(src);
        if (window.Tesseract) return window.Tesseract;
      } catch (err) {
        lastErr = err;
        console.warn("[ocr] tesseract.js failed to load from", src, err.message);
      }
    }
    tesseractLoader = null;
    throw new Error(`Could not load the screenshot reader${lastErr ? ` (${lastErr.message})` : ""}. Check network/ad-blockers, or enter stats manually.`);
  })();
  return tesseractLoader;
}

async function ocrFixtureStats(fixture, extraSrcs = []) {
  let srcs = [...extraSrcs].filter(Boolean);
  if (!srcs.length) {
    if (fixture.screenshot1) srcs.push(await fetchShotAsDataUrl(fixture.id, 1));
    if (fixture.screenshot2) srcs.push(await fetchShotAsDataUrl(fixture.id, 2));
  }
  const unique = [...new Set(srcs.filter(Boolean))];
  if (!unique.length) return null;
  const Tesseract = await loadTesseract();
  const worker = await Tesseract.createWorker("eng", 1, {
    workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js",
    corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core-simd-lstm.wasm.js",
    langPath: "https://tessdata.projectnaptha.com/4.0.0",
  });
  const texts = [];
  try {
    await worker.setParameters({ tessedit_pageseg_mode: "6" });
    for (const src of unique) {
      try {
        const img = await loadImageEl(src);
        const variants = dartCounterOcrVariants(img);
        const results = [];
        for (const variant of variants) {
          const { data } = await worker.recognize(variant);
          if (data?.text?.trim()) results.push({ text: data.text, confidence: data.confidence });
        }
        const best = pickBestOcrText(results);
        if (best) texts.push(best);
      } catch (err) {
        console.warn("[ocr] could not read screenshot", err.message);
      }
    }
  } finally {
    await worker.terminate();
  }
  const joined = texts.join("\n\n").trim();
  if (!joined) {
    console.warn("[ocr] no text was recognized from the screenshot(s) — the reader may be blocked, or the image is too low quality.");
    return { rawText: "", _empty: true };
  }
  const merged = mergeOcrStats(texts, fixture.homeName, fixture.awayName, {
    homeDartcounterName: fixture.homeDartcounterName,
    awayDartcounterName: fixture.awayDartcounterName,
    homeNickname: fixture.homeNickname,
    awayNickname: fixture.awayNickname,
  });
  if (!merged.rawText) merged.rawText = joined.slice(0, 4000);
  return merged;
}
function isByeFixture(f) {
  return Boolean(f && (f.bye || f.status === "bye"));
}
function fixtureStatus(f) {
  if (f.byeAwarded && f.status === "played") return `<div class="text-2xl font-extrabold gold">${f.homeLegs} – ${f.awayLegs}</div>`;
  if (isByeFixture(f)) return `<div class="text-xs font-bold tracking-widest gold">BYE</div>`;
  if (f.status === "played") return `<div class="text-2xl font-extrabold gold">${f.homeLegs} – ${f.awayLegs}</div>`;
  if (f.status === "submitted") return `<div class="text-xs font-bold tracking-widest gold">AWAITING ADMIN</div>`;
  if (f.status === "pending_verify") {
    return `<div class="text-xs font-bold tracking-widest gold">${needsMyVerify(f) ? "VERIFY STATS" : "WAITING ON OPPONENT"}</div>`;
  }
  if (f.screenshotCount) return `<div class="text-xs font-bold tracking-widest gold">${f.screenshotCount}/2 SCREENSHOTS</div>`;
  if (scheduleUnlocked(f)) return `<div class="text-xs font-bold tracking-widest gold">${f.scheduleStatus === "agreed" ? "TIME AGREED" : "READY FOR RESULT"}</div>`;
  if (f.scheduleStatus === "proposed") return `<div class="text-xs font-bold tracking-widest text-red-500">WAITING ON VISITOR</div>`;
  return `<div class="text-xs font-bold tracking-widest text-red-500">AWAITING HOME TIME</div>`;
}
function scheduleUnlocked(f) {
  return Boolean(f.canUploadScreenshots || f.scheduleAcceptRequired === false || f.scheduleStatus === "agreed" || f.hasBothScreenshots || f.status === "submitted" || f.status === "pending_verify");
}
function isHomePlayer(f, u = state.user) {
  return Boolean(u && f && Number(f.homeId) === Number(u.id));
}
function isAwayPlayer(f, u = state.user) {
  return Boolean(u && f && Number(f.awayId) === Number(u.id));
}
function needsMyVerify(f, u = state.user) {
  return Boolean(f && f.status === "pending_verify" && inThisMatch(f, u) && Number(f.resultSubmittedBy) !== Number(u?.id));
}
function iSubmittedResult(f, u = state.user) {
  return Boolean(f && f.status === "pending_verify" && Number(f.resultSubmittedBy) === Number(u?.id));
}
function shotDraftFor(id) {
  return state.shotDrafts?.[id] || {};
}
function screenshotUploader(f) {
  if (isByeFixture(f)) {
    return `<div class="text-left sm:text-right"><div class="text-xs font-bold tracking-widest gold">BYE</div><div class="mt-1 text-xs text-muted">5–0 is added when the next week is released.</div></div>`;
  }
  if (f.status === "played") return fixtureStatus(f);
  if (f.status === "submitted") {
    return `<div class="text-left sm:text-right"><div class="text-xs font-bold tracking-widest gold">AWAITING ADMIN</div><div class="mt-1 text-xs text-muted">The other player verified these stats. A division admin will approve them before they count on the table.</div></div>`;
  }
  if (needsMyVerify(f)) {
    return `<div class="text-left space-y-3">
      <div class="text-xs font-bold tracking-widest gold">VERIFY THESE STATS</div>
      <p class="text-xs text-muted">${esc(f.resultSubmittedByName || "Your opponent")} submitted both screenshots and the numbers below. Check them against the shots, then verify or send them back.</p>
      ${matchShot(f, 1)}
      ${matchShot(f, 2)}
      ${matchStatsFields(f, { disabled: true })}
      <form data-form="VERIFYSTATS" data-id="${f.id}"><button class="btn-gold w-full">VERIFY STATS</button></form>
      <form class="space-y-2" data-form="DISPUTESTATS" data-id="${f.id}">
        <input name="note" maxlength="400" placeholder="Optional note if the numbers are wrong">
        <button class="btn-ghost w-full">SEND BACK</button>
      </form>
    </div>`;
  }
  if (iSubmittedResult(f)) {
    return `<div class="text-left sm:text-right"><div class="text-xs font-bold tracking-widest gold">WAITING ON OPPONENT</div><div class="mt-1 text-xs text-muted">Waiting for ${esc(isHomePlayer(f) ? f.awayName : f.homeName) || "the other player"} to verify these stats. After that an admin approves them onto the table.</div></div>`;
  }
  if (state.leagueNotice?.active) {
    return `<div class="text-left sm:text-right"><div class="text-xs font-bold tracking-widest gold">HOLIDAY PAUSE</div><p class="official-notice-inline mt-1 text-xs">${esc(holidayPauseLine())}</p></div>`;
  }
  if (!scheduleUnlocked(f)) {
    return `<div class="text-left sm:text-right space-y-1">
      <div class="text-xs font-bold tracking-widest text-muted">${f.scheduleStatus === "proposed" ? "WAITING FOR VISITOR TO ACCEPT" : "WAITING FOR HOME TO PROPOSE"}</div>
      <div class="text-xs text-muted">Results unlock after the visiting player accepts the time.</div>
    </div>`;
  }
  const draft = shotDraftFor(f.id);
  const preview = (slot) =>
    draft[slot]
      ? `<img class="result-shot mt-2" src="${draft[slot]}" alt="Preview of screenshot ${slot}">`
      : `<div class="shot-empty mt-2">No photo chosen yet</div>`;
  const ready = Boolean(draft[1] && draft[2]);
  return `<form class="space-y-3" data-form="UPLOADBOTH" data-id="${f.id}">
    <p class="text-xs text-muted">Upload both DartCounter screenshots and type the match stats. The other player then verifies the numbers. They only hit the league table after an admin approves.</p>
    ${f.resubmitRequested ? `<p class="text-xs gold">An admin declined the last stats${f.resubmitNote ? `: ${esc(f.resubmitNote)}` : ""}. Submit them again.</p>` : ""}
    ${f.statsDisputeNote ? `<p class="text-xs gold">Last submission was sent back${f.statsDisputeNote ? `: ${esc(f.statsDisputeNote)}` : "."} Submit again.</p>` : ""}
    <label class="shot-card block">
      <div class="text-[11px] font-bold tracking-widest text-muted">SCREENSHOT 1 OF 2</div>
      <input class="mt-2" type="file" name="screenshot1" accept="image/png,image/jpeg,image/webp" data-draft-slot="1" data-draft-id="${f.id}">
      ${preview(1)}
    </label>
    <label class="shot-card block">
      <div class="text-[11px] font-bold tracking-widest text-muted">SCREENSHOT 2 OF 2</div>
      <input class="mt-2" type="file" name="screenshot2" accept="image/png,image/jpeg,image/webp" data-draft-slot="2" data-draft-id="${f.id}">
      ${preview(2)}
    </label>
    ${matchStatsFields(f)}
    <button class="btn-gold w-full" ${ready ? "" : "disabled"}>${ready ? "SUBMIT RESULT" : "CHOOSE BOTH PHOTOS TO SUBMIT"}</button>
  </form>`;
}
function holidayPauseLine() {
  const notice = state.leagueNotice;
  if (!notice?.active) return "";
  const line = Array.isArray(notice.paragraphs) ? notice.paragraphs[0] : "";
  return line || "League matches are paused for the holidays. Play resumes January 4, 2027.";
}
function scheduleActions(f) {
  if (state.leagueNotice?.active) {
    return `<p class="official-notice-inline mt-3 text-sm">${esc(holidayPauseLine())}</p>`;
  }
  if (isByeFixture(f)) return "";
  if (!inThisMatch(f) || f.status === "played" || f.hasBothScreenshots || f.status === "submitted" || f.status === "pending_verify") return "";
  const home = isHomePlayer(f);
  const away = isAwayPlayer(f);
  const proposed = f.scheduleStatus === "proposed" && f.proposedDate;
  const skipAccept = f.scheduleAcceptRequired === false;
  let bits = "";
  if (home) {
    bits += `<form class="mt-3 flex flex-wrap items-end gap-2" data-form="PROPOSE" data-id="${f.id}">
      <label class="min-w-0 flex-1 text-[11px] uppercase tracking-widest text-muted">Propose date & time (your local time)
        <input name="datetime" type="datetime-local" required value="${esc(toLocalInputFromInstant(f.startAt) || toLocalInput(f.proposedDate || f.date, f.proposedTime || f.time))}">
      </label>
      <button class="btn-gold">${proposed ? "RE-PROPOSE" : "PROPOSE"}</button>
    </form>`;
    if (proposed && !skipAccept) bits += `<div class="mt-1 text-xs text-muted">Waiting for ${esc(f.awayName || "the visiting player")} to accept.</div>`;
    else if (skipAccept) bits += `<div class="mt-1 text-xs text-muted">Visitor accept is skipped for this match only. The result can be submitted without it.</div>`;
  } else if (away && proposed && !skipAccept) {
    bits += `<form class="mt-3" data-form="ACCEPTTIME" data-id="${f.id}"><button class="btn-gold">ACCEPT TIME</button></form>`;
  } else if (away && f.scheduleStatus !== "agreed" && !skipAccept) {
    bits += `<div class="mt-3 text-xs text-muted">Waiting for ${esc(f.homeName || "the home player")} to propose a date and time.</div>`;
  }
  return bits;
}
function fixtureWhen(f) {
  const bits = [`Week ${f.week}`];
  if (f.season && Number(f.season) !== 1) bits[0] = `Season ${f.season} · ${bits[0]}`;
  const when = scheduleWhen(f);
  if (when) bits.push(when);
  else if (f.when) bits.push(f.when);
  return bits.join(" · ");
}
function fixtureNoticeText(f) {
  return String(f?.staffNotice || "").replace(/\s+/g, " ").trim();
}
function fixtureNoticeBlock(f) {
  const text = fixtureNoticeText(f);
  if (!text) return "";
  const who = String(f.staffNoticeByName || "").trim();
  return `<div class="fixture-notice" role="note">
      <div class="text-xs font-bold tracking-widest gold">FIXTURE NOTICE${who ? ` · ${esc(who)}` : ""}</div>
      <p class="mt-1 text-sm leading-relaxed">${esc(text)}</p>
    </div>`;
}
function fixtureNoticeAlerts(fixtures, skipId) {
  const items = (fixtures || []).filter((f) => fixtureNoticeText(f) && Number(f.id) !== Number(skipId));
  if (!items.length) return "";
  return panel(
    `<div class="fixture-notice-list">${items
      .map(
        (f) => `<a class="fixture-notice-link" href="/my-matches?fixture=${f.id}">
          <span class="text-xs font-bold tracking-widest gold">FIXTURE NOTICE</span>
          <span class="mt-1 block text-sm font-semibold">${esc(f.homeName)} vs ${esc(f.awayName)} · ${esc(fixtureWhen(f))}</span>
          <span class="mt-1 block text-sm leading-relaxed">${esc(fixtureNoticeText(f))}</span>
        </a>`
      )
      .join("")}</div>`,
    "mt-6"
  );
}
function playerChatNotices() {
  return (state.chatUnread || []).filter((item) => item.notify !== false);
}
function chatUnreadTotal() {
  return playerChatNotices().reduce((sum, item) => sum + Number(item.count || 0), 0);
}
function divisionChatUnreadTotal() {
  return (state.divisionChatUnread || []).reduce((sum, item) => sum + Number(item.count || 0), 0);
}
function headerChatUnreadTotal() {
  return chatUnreadTotal() + divisionChatUnreadTotal() + Number(state.mainChatUnread || 0);
}
function consumeShownChats(chats) {
  const shown = new Set((chats || []).map((chat) => Number(chat.fixtureId)));
  state.chatUnread = (state.chatUnread || []).filter((item) => !shown.has(Number(item.fixtureId)));
}
function myAdminLeagueIds() {
  const ids = Array.isArray(state.user?.adminLeagueIds) ? state.user.adminLeagueIds.map(Number) : [];
  if (state.user?.adminLeagueId) ids.push(Number(state.user.adminLeagueId));
  return [...new Set(ids.filter(Boolean))];
}
function canOpenFixtureChat(f) {
  if (!state.user || !f || isByeFixture(f) || f.status === "played") return false;
  const staffOpen = f.status === "scheduled" || f.status === "pending_verify" || f.status === "submitted";
  if (isOwner(state.user) || isHeadAdmin(state.user)) return staffOpen;
  if (hasRole(state.user, "admin") && myAdminLeagueIds().includes(Number(f.leagueId))) return staffOpen;
  if (!inThisMatch(f) || f.released === false) return false;
  return f.status === "scheduled" || f.status === "pending_verify";
}
function chatUnreadFor(f) {
  return (state.chatUnread || []).find((item) => Number(item.fixtureId) === Number(f?.id));
}
function fixtureChatIcon(f) {
  if (!canOpenFixtureChat(f)) return "";
  const unread = chatUnreadFor(f);
  const count = Number(unread?.count || 0);
  const label = count ? `Open arrange chat, ${count} new message${count === 1 ? "" : "s"}` : "Open arrange chat";
  return `<button type="button" class="chat-icon-btn" data-act="open-chat" data-id="${f.id}" aria-label="${esc(label)}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16.5H9l-4.2 3v-3H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5Z"/></svg>
      ${count ? `<span class="chat-icon-badge">${count > 9 ? "9+" : count}</span>` : ""}
    </button>`;
}
function statsAlertBanner() {
  const items = state.statsAlerts || [];
  if (!items.length) return "";
  return panel(
    `<div class="fixture-notice-list">${items
      .map((item) => {
        const title = item.kind === "confirm" ? "CONFIRM STATS" : "RESUBMIT STATS";
        const note = item.note ? ` ${item.note}` : "";
        const body =
          item.kind === "confirm"
            ? `${item.opponentName} submitted the stats for Week ${item.week}${item.leagueName ? ` · ${item.leagueName}` : ""}. Open the match and confirm them, or send them back if they are wrong.`
            : item.source === "declined"
              ? `The stats for Week ${item.week} vs ${item.opponentName} were declined because they were incorrect. Submit the screenshots and stats again.${note}`
              : `The stats for Week ${item.week} vs ${item.opponentName} were sent back because they were incorrect. Submit the screenshots and stats again.${note}`;
        return `<a class="fixture-notice-link" href="/my-matches?fixture=${item.fixtureId}">
          <span class="text-xs font-bold tracking-widest gold">${title}</span>
          <span class="mt-1 block text-sm leading-relaxed">${esc(body)}</span>
        </a>`;
      })
      .join("")}</div>`,
    "mt-6"
  );
}
function chatNoticeBanner() {
  const items = playerChatNotices();
  if (!items.length) return "";
  return panel(
    `<div class="chat-notice">${items
      .map(
        (item) =>
          `<button type="button" class="chat-notice-btn" data-act="open-chat" data-id="${item.fixtureId}"><span class="text-xs font-bold tracking-widest gold">NEW MESSAGE</span><span class="mt-1 block text-sm">${esc(item.fromName)} messaged you about Week ${esc(item.week)}${item.leagueName ? ` · ${esc(item.leagueName)}` : ""}. Open the chat to arrange the match.</span></button>`
      )
      .join("")}</div>`,
    "mt-6"
  );
}
function matchChatBox(chat) {
  if (!chat) return "";
  const draft = state.chatDrafts?.[chat.fixtureId] || "";
  const mine = inThisMatch(chat);
  const opponent = mine ? (isHomePlayer(chat) ? chat.awayName : chat.homeName) : "";
  const log = chat.messages?.length
    ? `<div class="match-chat-log" aria-live="polite">${chat.messages
        .map(
          (m) => `<div class="match-chat-msg ${m.mine ? "mine" : "theirs"}${m.unread ? " unread" : ""}">
            <div class="match-chat-meta">${esc(m.name)}${m.unread ? ` <span class="match-chat-new">New</span>` : ""} · ${esc(fmtInstant(m.createdAt) || "")}</div>
            <div class="match-chat-body">${esc(m.body)}</div>
          </div>`
        )
        .join("")}</div>`
    : `<p class="match-chat-empty">${chat.canPost ? "No messages yet. Suggest a day and time." : "No messages yet."}</p>`;
  const locked = chat.locked
    ? `<p class="mt-1 text-xs text-muted">This chat is locked while the result waits for admin approval. It is removed when the result is published.</p>`
    : `<p class="mt-1 text-xs text-muted">The two players, that division's admin, and owners can post while the match is still pending. ${mine ? "Your opponent is notified when you send a message." : "Both players are notified when a division admin or owner sends a message."} Admins are not notified. They see an unread mark on the fixture until they open the chat. Owners can read and post in every chat. Head admins can read every chat.</p>`;
  const form = chat.canPost
    ? `<form class="mt-2 space-y-2" data-form="MATCHCHAT" data-id="${chat.fixtureId}">
        <textarea name="body" maxlength="500" rows="2" required placeholder="Suggest a day and time">${esc(draft)}</textarea>
        <button class="btn-gold">SEND</button>
      </form>
      <p class="mt-1 text-xs text-muted">Sending notifies ${mine ? esc(opponent || "your opponent") : "both players"} on My Matches, and by email if they have match emails on.</p>`
    : "";
  return `<div class="match-chat" data-match-chat="${chat.fixtureId}">
      <div class="text-xs font-bold tracking-widest gold">${chat.locked ? "CHAT LOCKED" : "ARRANGE THIS MATCH"}</div>
      ${locked}
      ${log}
      ${form}
    </div>`;
}
function chatPopup() {
  if (!state.chatOpen) return "";
  const chat = state.chatPopup;
  const title = chat ? `${chat.homeName} vs ${chat.awayName}` : "Arrange chat";
  const body = state.chatPopupError
    ? `<p class="mt-3 text-sm text-red-400">${esc(state.chatPopupError)}</p>`
    : chat
      ? matchChatBox(chat)
      : `<p class="mt-3 text-sm text-muted">Opening chat…</p>`;
  return `<div class="chat-modal">
      <button type="button" class="chat-modal-backdrop" data-act="close-chat" aria-label="Close chat"></button>
      <div class="chat-modal-card" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="chat-modal-head">
          <div class="min-w-0">
            <div class="text-xs font-bold tracking-widest gold">FIXTURE CHAT</div>
            <div class="mt-1 font-semibold">${esc(title)}</div>
          </div>
          <button type="button" class="btn-ghost" data-act="close-chat" aria-label="Close chat">✕</button>
        </div>
        ${state.chatNotice ? `<p class="mt-3 text-sm gold">${esc(state.chatNotice)}</p>` : ""}
        ${body}
      </div>
    </div>`;
}
async function openFixtureChat(id) {
  const fixtureId = Number(id);
  if (!fixtureId) return;
  state.chatOpen = fixtureId;
  state.chatPopup = null;
  state.chatPopupError = "";
  state.chatNotice = "";
  render();
  try {
    const data = await api(`/api/fixtures/${fixtureId}/chat`);
    if (Number(state.chatOpen) !== fixtureId) return;
    state.chatPopup = data.chat;
    consumeShownChats([data.chat]);
  } catch (err) {
    if (Number(state.chatOpen) !== fixtureId) return;
    state.chatPopupError = err.message || "Could not open that chat";
  }
  render();
}
function canOpenDivisionChat(leagueId) {
  if (!state.user || !leagueId) return false;
  if (isOwner(state.user) || isHeadAdmin(state.user)) return true;
  if (userLeagueIds(state.user).includes(Number(leagueId))) return true;
  return myAdminLeagueIds().includes(Number(leagueId));
}
function divisionChatHref(leagueId) {
  return `/division-chats/${Number(leagueId)}`;
}
function divisionPageHref(leagueId) {
  for (const regional of state.navTree || []) {
    const league = (regional.leagues || []).find((item) => Number(item.id) === Number(leagueId));
    if (league) return league.href || `/regionals/${regional.slug}/leagues/${leagueId}`;
  }
  return "/regionals";
}
function currentDivisionChatId() {
  const route = matchRoute(`${state.path || location.pathname}${location.search}`);
  return route[0] === "divisionchat" ? Number(route[1]) : 0;
}
function divisionChatUnreadFor(leagueId) {
  return (state.divisionChatUnread || []).find((item) => Number(item.leagueId) === Number(leagueId));
}
function divisionChatButton(leagueId, label = "DIVISION CHAT") {
  if (!canOpenDivisionChat(leagueId)) return "";
  const unread = divisionChatUnreadFor(leagueId);
  const count = Number(unread?.count || 0);
  return `<a href="${divisionChatHref(leagueId)}" class="${count ? "btn-gold" : "btn-ghost"}" data-division-chat-link="${Number(leagueId)}">${esc(label)}${count ? ` · ${count > 9 ? "9+" : count}` : ""}</a>`;
}
function divisionChatPanel() {
  const chats = state.divisionChats || [];
  if (!state.user || !chats.length) return "";
  return panel(
    `<div class="text-xs font-bold tracking-widest gold">DIVISION CHAT</div>
      <p class="mt-1 text-sm text-muted">Players in the division, that division's admin, head admins, and owners can read and post.</p>
      <div class="mt-3 flex flex-wrap gap-2">${chats
        .map((chat) => divisionChatButton(chat.leagueId, chat.displayName || chat.leagueName || "Division"))
        .join("")}</div>`,
    "mt-6"
  );
}
function chatMentionPeople(chat) {
  return Array.isArray(chat?.mentionables?.people) ? chat.mentionables.people : [];
}
function formatChatBody(body, chat) {
  const text = String(body || "");
  const names = chatMentionPeople(chat)
    .map((person) => String(person.name || "").trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  let html = "";
  let i = 0;
  while (i < text.length) {
    const at = text.indexOf("@", i);
    if (at < 0) {
      html += esc(text.slice(i));
      break;
    }
    html += esc(text.slice(i, at));
    const after = text.slice(at + 1);
    let taken = "";
    if (/^everyone\b/i.test(after)) taken = after.slice(0, "everyone".length);
    else if (/^admin\b/i.test(after)) taken = after.slice(0, "admin".length);
    else {
      const afterLower = after.toLowerCase();
      for (const name of names) {
        if (!afterLower.startsWith(name.toLowerCase())) continue;
        const next = after[name.length];
        if (next && !/[\s.,!?;:'")\]]/.test(next) && next !== "@") continue;
        taken = after.slice(0, name.length);
        break;
      }
    }
    if (taken) {
      html += `<span class="chat-mention">@${esc(taken)}</span>`;
      i = at + 1 + taken.length;
    } else {
      html += "@";
      i = at + 1;
    }
  }
  return html;
}
function chatTaggedMe(message, chat) {
  const me = Number(state.user?.id);
  if (!me || message?.mine) return false;
  const mentions = message?.mentions || {};
  if (mentions.everyone) return true;
  if ((mentions.userIds || []).map(Number).includes(me)) return true;
  if (!mentions.admin) return false;
  if (isOwner() || isHeadAdmin()) return true;
  if (chat?.leagueId && myAdminLeagueIds().includes(Number(chat.leagueId))) return true;
  return false;
}
function hubChatsPanel() {
  const chats = (state.divisionChats || []).filter((chat) => canOpenDivisionChat(chat.leagueId));
  const main = canOpenMainChat() ? mainChatButton() : "";
  const divisionButtons = chats
    .map((chat) => divisionChatButton(chat.leagueId, chat.displayName || chat.leagueName || "Division"))
    .join("");
  if (!main && !divisionButtons) return "";
  const division =
    chats.length > 1
      ? `<details class="hub-chat-more" data-hub-fold="hub-division-chats"${hubBoxOpen("hub-division-chats") ? " open" : ""}>
          <summary>DIVISION CHATS</summary>
          <div class="hub-chat-more-list">${divisionButtons}</div>
        </details>`
      : divisionButtons;
  return panel(
    `<div class="text-xs font-bold tracking-widest gold">CHATS</div>
      <div class="mt-3 flex flex-wrap items-start gap-2">${main}${division}</div>`,
    "mt-6"
  );
}
function hubBoxOpen(id, fallback = false) {
  const folds = state.hubFolds || {};
  if (Object.prototype.hasOwnProperty.call(folds, id)) return Boolean(folds[id]);
  return fallback;
}
function keepHubFold(id) {
  state.hubFolds = { ...(state.hubFolds || {}), [id]: true };
}
function hubPanel({ id, title, body, extra = "mt-3", meta = "", startOpen = false }) {
  const open = hubBoxOpen(id, startOpen);
  return `<details class="glass rounded-xl desk-box hub-box ${extra}" id="${esc(id)}" data-hub-fold="${esc(id)}"${open ? " open" : ""}>
    <summary class="desk-box-summary">
      <span class="desk-box-heading">
        <h2 class="text-lg font-bold">${title}</h2>
        ${meta ? `<span class="desk-box-meta">${meta}</span>` : ""}
      </span>
    </summary>
    <div class="desk-box-body">${body}</div>
  </details>`;
}
function divisionChatMessages(chat) {
  const messages = chat?.messages || [];
  if (!messages.length) {
    return `<p class="match-chat-empty">${chat?.canPost ? "No messages yet. Say hello to the division." : "No messages yet."}</p>`;
  }
  return messages
    .map(
      (m) => `<div class="division-chat-msg ${m.mine ? "mine" : "theirs"}${m.unread ? " unread" : ""}${chatTaggedMe(m, chat) ? " tagged" : ""}">
        <div class="match-chat-meta">${esc(m.name)}${m.unread ? ` <span class="match-chat-new">New</span>` : ""}${chatTaggedMe(m, chat) ? ` <span class="match-chat-new">Tagged</span>` : ""} · ${esc(fmtInstant(m.createdAt) || "")}</div>
        <div class="match-chat-body">${formatChatBody(m.body, chat)}</div>
      </div>`
    )
    .join("");
}
function chatSettingsMenu(chat, { kind, id = "" } = {}) {
  const open = Boolean(state.chatSettingsOpen);
  const pref = chat?.notifyPref === "mentions" ? "mentions" : "all";
  const adminHint = chat?.adminTagHint || "";
  return `<div class="chat-settings">
      <button type="button" class="btn-ghost" data-act="toggle-chat-settings" aria-expanded="${open ? "true" : "false"}">SETTINGS</button>
      ${
        open
          ? `<div class="chat-settings-menu" data-chat-settings="1">
              <div class="text-xs font-bold tracking-widest gold">CHAT NOTIFICATIONS</div>
              <p class="mt-1 text-xs text-muted">Choose what this chat sends you. Match emails, texts, and lock-screen alerts still follow your Player Hub notification settings.</p>
              <form class="mt-3 space-y-2" data-form="CHATNOTIFY" data-kind="${esc(kind)}" data-id="${esc(id)}">
                <label class="check-row"><input type="radio" name="notify" value="all" ${pref === "all" ? "checked" : ""}> All chat notifications</label>
                <label class="check-row"><input type="radio" name="notify" value="mentions" ${pref === "mentions" ? "checked" : ""}> Only when tagged or mentioned</label>
                <button class="btn-gold" type="submit">SAVE</button>
              </form>
              <p class="mt-3 text-xs text-muted">Type @ to tag someone who can see this chat. @everyone notifies everyone who can see it. @admin notifies ${esc(adminHint)}</p>
            </div>`
          : ""
      }
    </div>`;
}
function chatComposer(chat, { form, id = "", placeholder, draft }) {
  if (!chat?.canPost) return "";
  return `<form class="division-chat-composer" data-form="${esc(form)}"${id ? ` data-id="${esc(id)}"` : ""}>
        <div class="chat-composer-field">
          <div class="chat-mention-picker hidden" data-mention-picker="1" role="listbox" aria-label="Tag someone"></div>
          <textarea name="body" maxlength="500" rows="1" required placeholder="${esc(placeholder)}" data-mention-input="1">${esc(draft)}</textarea>
        </div>
        <button class="btn-gold" type="submit">SEND</button>
      </form>`;
}
function currentChatForMentions() {
  if (currentMainChatOpen()) return state.mainChat;
  if (currentDivisionChatId()) return state.divisionChat;
  return null;
}
function mentionChoices(chat, query) {
  const q = String(query || "").trim().toLowerCase();
  const choices = [];
  if (!q || "everyone".startsWith(q)) choices.push({ kind: "everyone", label: "everyone", hint: "Everyone who can see this chat" });
  if (!q || "admin".startsWith(q)) {
    choices.push({ kind: "admin", label: "admin", hint: chat?.adminTagHint || "Admins of this chat" });
  }
  for (const person of chatMentionPeople(chat)) {
    if (q && !String(person.name || "").toLowerCase().includes(q)) continue;
    choices.push({ kind: "user", id: person.id, label: person.name, hint: "Tag this person" });
  }
  return choices.slice(0, 8);
}
function mentionQueryAtCaret(text, caret) {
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
function hideMentionPicker() {
  state.chatMention = null;
  const picker = document.querySelector("[data-mention-picker]");
  if (picker) {
    picker.classList.add("hidden");
    picker.innerHTML = "";
  }
}
function renderMentionPicker(textarea) {
  const picker = textarea?.closest(".chat-composer-field")?.querySelector("[data-mention-picker]");
  const chat = currentChatForMentions();
  if (!picker || !textarea || !chat) {
    hideMentionPicker();
    return;
  }
  const found = mentionQueryAtCaret(textarea.value, textarea.selectionStart);
  if (!found) {
    hideMentionPicker();
    return;
  }
  const choices = mentionChoices(chat, found.query);
  if (!choices.length) {
    hideMentionPicker();
    return;
  }
  const active = Math.min(Number(state.chatMention?.index) || 0, choices.length - 1);
  state.chatMention = { start: found.start, query: found.query, index: active, choices };
  picker.classList.remove("hidden");
  picker.innerHTML = choices
    .map(
      (choice, index) =>
        `<button type="button" class="chat-mention-option${index === active ? " active" : ""}" data-act="pick-mention" data-index="${index}" role="option">
          <span class="chat-mention-label">@${esc(choice.label)}</span>
          <span class="chat-mention-hint">${esc(choice.hint)}</span>
        </button>`
    )
    .join("");
}
function applyMentionChoice(index) {
  const textarea = document.querySelector("[data-mention-input]");
  const mention = state.chatMention;
  const choice = mention?.choices?.[index];
  if (!textarea || !choice) return;
  const before = textarea.value.slice(0, mention.start);
  const after = textarea.value.slice(textarea.selectionStart);
  const insert = `@${choice.label} `;
  textarea.value = `${before}${insert}${after}`;
  const caret = before.length + insert.length;
  textarea.focus();
  textarea.setSelectionRange(caret, caret);
  if (textarea.form?.dataset.form === "DIVISIONCHAT") {
    state.divisionChatDrafts = { ...(state.divisionChatDrafts || {}), [textarea.form.dataset.id]: textarea.value };
  } else if (textarea.form?.dataset.form === "MAINCHAT") {
    state.mainChatDraft = textarea.value;
  }
  hideMentionPicker();
}
async function pageDivisionChat(id) {
  const leagueId = Number(id);
  let chat = null;
  let error = "";
  try {
    const data = await api(`/api/division-chats/${leagueId}`);
    chat = data.chat;
    state.divisionChat = chat;
    state.divisionChatError = "";
    state.divisionChatUnread = (state.divisionChatUnread || []).filter((item) => Number(item.leagueId) !== leagueId);
  } catch (err) {
    error = err.message || "Could not open that chat";
    state.divisionChat = null;
    state.divisionChatError = error;
  }
  const title = chat ? chat.displayName || chat.leagueName : "Division chat";
  const backHref = isStaff() ? "/admin" : "/dashboard";
  const draft = state.divisionChatDrafts?.[leagueId] || "";
  const composer = chatComposer(chat, {
    form: "DIVISIONCHAT",
    id: String(leagueId),
    placeholder: "Message the division. Type @ to tag",
    draft,
  });
  return layout(
    `<div class="division-chat-page" data-division-chat-page="${leagueId}">
      <header class="division-chat-top">
        <a href="${backHref}" class="btn-ghost division-chat-back">BACK</a>
        <div class="min-w-0">
          <div class="text-xs font-bold tracking-widest gold">DIVISION CHAT</div>
          <h1 class="division-chat-title">${esc(title)}</h1>
          <p class="division-chat-who">Players placed in this division, that division's admin, head admins, and owners can read and post.</p>
        </div>
        ${chat ? chatSettingsMenu(chat, { kind: "division", id: String(leagueId) }) : ""}
        <a href="${esc(divisionPageHref(leagueId))}" class="btn-ghost">DIVISION</a>
      </header>
      ${state.divisionChatNotice ? `<p class="division-chat-notice gold">${esc(state.divisionChatNotice)}</p>` : ""}
      <div class="division-chat-log" aria-live="polite">
        ${
          error
            ? `<p class="division-chat-status text-red-400">${esc(error)}</p>`
            : chat
              ? divisionChatMessages(chat)
              : `<p class="division-chat-status text-muted">Opening chat…</p>`
        }
      </div>
      ${composer}
    </div>`,
    { chatPage: true }
  );
}
function canOpenMainChat(user = state.user) {
  if (!user) return false;
  if (user.signedUpForLeague) return true;
  if (isOwner(user) || isHeadAdmin(user)) return true;
  if (myAdminLeagueIdsFor(user).length) return true;
  if (user.hasPendingApplication) return true;
  if (userLeagueIds(user).length > 0) return true;
  return Boolean(user.fullyPlaced);
}
function myAdminLeagueIdsFor(user) {
  const ids = Array.isArray(user?.adminLeagueIds) ? user.adminLeagueIds.map(Number) : [];
  if (user?.adminLeagueId) ids.push(Number(user.adminLeagueId));
  return [...new Set(ids.filter(Boolean))];
}
function mainChatHref() {
  return "/main-chat";
}
function currentMainChatOpen() {
  const route = matchRoute(`${state.path || location.pathname}${location.search}`);
  return route[0] === "mainchat";
}
function mainChatButton(label = "MAIN CHAT") {
  if (!canOpenMainChat()) return "";
  const count = Number(state.mainChatUnread || 0);
  return `<a href="${mainChatHref()}" class="${count ? "btn-gold" : "btn-ghost"}" data-main-chat-link="1">${esc(label)}${count ? ` · ${count > 9 ? "9+" : count}` : ""}</a>`;
}
function mainChatPanel() {
  if (!canOpenMainChat()) return "";
  return panel(
    `<div class="text-xs font-bold tracking-widest gold">MAIN CHAT</div>
      <p class="mt-1 text-sm text-muted">Everyone signed up for the league can read and post, including pending reserve players.</p>
      <div class="mt-3 flex flex-wrap gap-2">${mainChatButton()}</div>`,
    "mt-6"
  );
}
function leaguesMainChatTab() {
  if (!canOpenMainChat()) return "";
  return `<div class="leagues-main-chat-tab mt-4 flex flex-wrap gap-2" data-leagues-main-chat-tab="1">
      <a href="/regionals" class="btn-gold">LEAGUES</a>
      ${mainChatButton()}
    </div>`;
}
function mainChatMessages(chat) {
  const messages = chat?.messages || [];
  if (!messages.length) {
    return `<p class="match-chat-empty">${chat?.canPost ? "No messages yet. Say hello to the league." : "No messages yet."}</p>`;
  }
  return messages
    .map(
      (m) => `<div class="division-chat-msg ${m.mine ? "mine" : "theirs"}${m.unread ? " unread" : ""}${chatTaggedMe(m, chat) ? " tagged" : ""}">
        <div class="match-chat-meta">${esc(m.name)}${m.unread ? ` <span class="match-chat-new">New</span>` : ""}${chatTaggedMe(m, chat) ? ` <span class="match-chat-new">Tagged</span>` : ""} · ${esc(fmtInstant(m.createdAt) || "")}</div>
        <div class="match-chat-body">${formatChatBody(m.body, chat)}</div>
      </div>`
    )
    .join("");
}
async function pageMainChat() {
  let chat = null;
  let error = "";
  try {
    const data = await api("/api/main-chat");
    chat = data.chat;
    state.mainChat = chat;
    state.mainChatError = "";
    state.mainChatUnread = 0;
  } catch (err) {
    error = err.message || "Could not open Main chat";
    state.mainChat = null;
    state.mainChatError = error;
  }
  const backHref = isStaff() ? "/admin" : "/dashboard";
  const draft = state.mainChatDraft || "";
  const composer = chatComposer(chat, {
    form: "MAINCHAT",
    placeholder: "Message the league. Type @ to tag",
    draft,
  });
  return layout(
    `<div class="division-chat-page" data-main-chat-page="1">
      <header class="division-chat-top">
        <a href="${backHref}" class="btn-ghost division-chat-back">BACK</a>
        <div class="min-w-0">
          <div class="text-xs font-bold tracking-widest gold">MAIN CHAT</div>
          <h1 class="division-chat-title">TSH Darts League</h1>
          <p class="division-chat-who">Everyone signed up for the league can read and post, including pending reserve players.</p>
        </div>
        ${chat ? chatSettingsMenu(chat, { kind: "main" }) : ""}
      </header>
      ${state.mainChatNotice ? `<p class="division-chat-notice gold">${esc(state.mainChatNotice)}</p>` : ""}
      <div class="division-chat-log" aria-live="polite">
        ${
          error
            ? `<p class="division-chat-status text-red-400">${esc(error)}</p>`
            : chat
              ? mainChatMessages(chat)
              : `<p class="division-chat-status text-muted">Opening chat…</p>`
        }
      </div>
      ${composer}
    </div>`,
    { chatPage: true }
  );
}
function weeklyReleaseNote(payload, { empty = false, emptyFallback = "No fixtures yet." } = {}) {
  if (!payload?.nextFixtureReleaseAt) {
    return empty ? `<p class="text-sm text-muted">${emptyFallback}</p>` : "";
  }
  const msg = "Fixtures are released week by week. The next week appears on Sunday at 12:00am GMT.";
  return `<p class="${empty ? "" : "mt-3 "}text-sm text-muted">${msg}</p>`;
}
function toLocalInput(date, time) {
  if (!date) return "";
  const t = time && /^\d{2}:\d{2}/.test(time) ? time.slice(0, 5) : "19:00";
  return `${date}T${t}`;
}
const BROWSER_TZ = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
})();
function fmtInstant(iso, tz) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const opts = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
  try {
    return new Intl.DateTimeFormat(undefined, tz ? { ...opts, timeZone: tz } : opts).format(d);
  } catch {
    return new Intl.DateTimeFormat(undefined, opts).format(d);
  }
}
function tzAbbr(iso, tz) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz || BROWSER_TZ || undefined, timeZoneName: "short" })
      .formatToParts(d)
      .find((x) => x.type === "timeZoneName");
    return part ? part.value : "";
  } catch {
    return "";
  }
}
function opponentInfo(f) {
  const meId = Number(state.user?.id);
  if (Number(f.homeId) === meId) return { name: f.awayName, tz: f.awayTz };
  if (Number(f.awayId) === meId) return { name: f.homeName, tz: f.homeTz };
  return null;
}
// Plain-text "when" for a proposed/agreed match, shown in the viewer's local
// time (and the opponent's local time when we know who they are). Callers esc().
function scheduleWhen(f) {
  if (!f.startAt) {
    if (f.date) return f.time ? `${f.date} ${f.time}` : f.date;
    return "";
  }
  const mine = `${fmtInstant(f.startAt)} ${tzAbbr(f.startAt, BROWSER_TZ)}`.trim();
  const opp = opponentInfo(f);
  if (opp && opp.tz && opp.tz !== BROWSER_TZ) {
    return `${mine} — your time · ${fmtInstant(f.startAt, opp.tz)} ${tzAbbr(f.startAt, opp.tz)} for ${opp.name || "opponent"}`;
  }
  return mine;
}
function toLocalInputFromInstant(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function syncTimezone() {
  if (!state.user || !BROWSER_TZ || state.user.timezone === BROWSER_TZ) return;
  api("/api/account/timezone", { method: "POST", body: JSON.stringify({ timezone: BROWSER_TZ }) })
    .then((d) => {
      if (d && d.user) state.user = d.user;
    })
    .catch(() => {});
}
function inThisMatch(f, u = state.user) {
  if (!u || !f) return false;
  return Number(f.homeId) === Number(u.id) || Number(f.awayId) === Number(u.id);
}
async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  if (token()) headers.Authorization = `Bearer ${token()}`;
  const res = await fetch(path, { credentials: "same-origin", ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}
let lastPaintedRoute = "";
let honorHashScroll = true;
function currentRouteKey() {
  return `${location.pathname}${location.search}`;
}
function go(path, notice = "") {
  history.pushState({}, "", path);
  state.path = String(path).split("#")[0] || "/";
  state.menu = false;
  state.chatMenuOpen = false;
  state.chatSettingsOpen = false;
  state.error = "";
  state.notice = notice || "";
  state.divisionChatNotice = "";
  state.mainChatNotice = "";
  honorHashScroll = true;
  render();
}
async function loadNavTree(force = false) {
  if (state.navTree && !force) return;
  try {
    const d = await api("/api/regionals");
    state.navTree = Array.isArray(d.regionals) ? d.regionals : [];
  } catch {
    state.navTree = [];
  }
}
async function loadStandingsTicker() {
  try {
    const d = await api("/api/standings-ticker");
    state.standingsTicker = Array.isArray(d.divisions) ? d.divisions : [];
  } catch {
    state.standingsTicker = [];
  }
}
function leagueStandingsTicker() {
  const divisions = Array.isArray(state.standingsTicker) ? state.standingsTicker : [];
  if (!divisions.length) return "";
  const items = divisions
    .map((division) => {
      const href = division.href || "#";
      if (division.empty || !(division.top || []).length) {
        return `<a href="${esc(href)}" class="league-ticker-div"><span class="league-ticker-name">${esc(division.name)}</span><span class="league-ticker-empty">No table yet</span></a>`;
      }
      const places = (division.top || [])
        .slice(0, 3)
        .map((row) => {
          const label = row.nickname || row.name || "Player";
          return `<span class="league-ticker-player">${avatarImg({ id: row.playerId, name: row.name, nickname: row.nickname, hasAvatar: row.hasAvatar, avatarUrl: row.avatarUrl || "" }, 22)}<span class="league-ticker-rank">${Number(row.rank) || ""}</span><span>${esc(label)}</span><span class="league-ticker-pts">${Number(row.points) || 0} pts</span></span>`;
        })
        .join("");
      return `<a href="${esc(href)}" class="league-ticker-div"><span class="league-ticker-name">${esc(division.name)}</span>${places}</a>`;
    })
    .join("");
  const loop = `${items}${items}`;
  return `<div class="league-ticker" role="region" aria-label="League standings ticker">
      <div class="league-ticker-kicker">STANDINGS</div>
      <div class="league-ticker-track">
        <div class="league-ticker-run">${loop}</div>
      </div>
    </div>`;
}
function isInternalNav(a) {
  if (!a || !a.href || a.hasAttribute("download") || a.hasAttribute("data-external")) return false;
  if (a.target && a.target !== "_self") return false;
  const proto = String(a.protocol || "").toLowerCase();
  if (proto !== "http:" && proto !== "https:") return false;
  try {
    return new URL(a.href, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

async function queueAdminScan() {
  const id = state._pendingScanId;
  if (!id || state.scanningStats || state.autoScannedId === id) return;
  state._pendingScanId = null;
  state.autoScannedId = id;
  state.scanningStats = true;
  state.selectedResultId = id;
  state.notice = "Scanning screenshots…";
  render();
  try {
    const overview = await api("/api/admin/overview");
    const fixture = overview.fixtures.find((f) => f.id === Number(id));
    if (!fixture) throw new Error("Fixture not found");
    if (hasNumericExtracted(fixture.extractedStats)) {
      state.notice = "Stats were read from the screenshots. Check every number, then verify.";
      return;
    }
    const extracted = await ocrFixtureStats(fixture);
    if (extracted?._empty) {
      state.notice = "Could not auto-read those screenshots. Enter the stats by hand, or tap Scan Screenshots.";
      return;
    }
    if (extracted?.rawText) {
      await api(`/api/my-fixtures/${id}/extracted-stats`, { method: "POST", body: JSON.stringify(extracted) });
    }
    if (hasNumericExtracted(extracted)) {
      state.notice = "Stats extracted from the screenshots and filled in below. Check every number, then verify to add them to the table.";
    } else {
      state.notice = "Read text from the screenshots but could not map every field. Enter the missing numbers from the shots, then verify.";
    }
  } catch (err) {
    state.notice = "";
    state.error = err.message || "Could not scan screenshots";
  } finally {
    state.scanningStats = false;
    render();
  }
}
window.addEventListener("popstate", () => {
  state.path = location.pathname;
  honorHashScroll = true;
  render();
});
window.addEventListener("resize", () => {
  if (document.querySelector(".desk-tabs")) syncDeskJumpOffset();
});
document.addEventListener(
  "toggle",
  (e) => {
    const el = e.target;
    if (!(el instanceof HTMLDetailsElement)) return;
    if (el.hasAttribute("data-structure-id")) {
      if (el.open) rememberStructureOpen(el.getAttribute("data-structure-id"));
      else forgetStructureOpen(el.getAttribute("data-structure-id"));
    }
    if (el.classList.contains("structure-add-region")) state.structureAddOpen = el.open;
    if (el.hasAttribute("data-desk-fold")) {
      state.deskFolds = { ...(state.deskFolds || {}), [el.getAttribute("data-desk-fold")]: el.open };
    }
    if (el.hasAttribute("data-hub-fold")) {
      state.hubFolds = { ...(state.hubFolds || {}), [el.getAttribute("data-hub-fold")]: el.open };
    }
    if (el.hasAttribute("data-manage-league-id")) {
      const id = Number(el.getAttribute("data-manage-league-id"));
      const cur = Array.isArray(state.manageLeagueOpenIds) ? state.manageLeagueOpenIds.map(Number) : [];
      state.manageLeagueOpenIds = el.open ? [...new Set([...cur, id])] : cur.filter((x) => x !== id);
    }
    if (el.hasAttribute("data-notice-league-id")) {
      const id = Number(el.getAttribute("data-notice-league-id"));
      const cur = Array.isArray(state.noticeLeagueOpenIds) ? state.noticeLeagueOpenIds.map(Number) : [];
      state.noticeLeagueOpenIds = el.open ? [...new Set([...cur, id])] : cur.filter((x) => x !== id);
    }
  },
  true
);
const CRESTS = {
  main: "/images/tsh-main-crest.png?v=101",
  europe: "/images/tsh-europe-crest.png?v=101",
  americas: "/images/tsh-america-crest.png?v=101",
  world: "/images/tsh-world-crest.png?v=101",
};
function crest(size = 64, which = "main", extraClass = "") {
  const src = CRESTS[which] || CRESTS.main;
  return `<img src="${src}" alt="TSH" class="crest-img ${extraClass}" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`;
}
function regionalCrest(slug) {
  if (slug === "world" || slug === "international") return "world";
  if (slug === "europe") return "europe";
  if (slug === "americas" || slug === "america") return "americas";
  return "main";
}
function isInternationalSlug(slug) {
  return slug === "world" || slug === "international";
}
function regionalMainTimezone(slug) {
  if (slug === "world" || slug === "international") return "UTC";
  if (slug === "americas" || slug === "america") return "US Eastern Time (ET)";
  return "UK time (GMT/BST)";
}
function competitionKindLabel(r) {
  if (r?.comingSoon) return "coming soon";
  return isInternationalSlug(r?.slug) ? "International League" : "regional league";
}
function comingSoonBadge(r) {
  if (!r?.comingSoon) return "";
  return `<span class="coming-soon-badge">Coming soon</span>`;
}
function regionalTimezoneAck(r) {
  if (!r || r.comingSoon || isInternationalSlug(r.slug)) return "";
  const name = r.fullTitle || r.name || "this regional";
  const zone = regionalMainTimezone(r.slug);
  return panel(
    `<div class="regional-ack">
      <p class="regional-ack-kicker">Acknowledgement</p>
      <h2>Timezone warning</h2>
      <p>Any player competing in ${esc(name)} arranges and plays matches according to this regional’s main timezone: <strong>${esc(zone)}</strong>.</p>
      <p>A time difference is not a legitimate excuse for missing a match or failing to arrange one. By playing here, you agree to arrange and play matches as though you were in this regional’s timezone.</p>
    </div>`,
    "mt-4 regional-ack-panel"
  );
}
function navActive(href) {
  const path = String(state.path || "/").split("#")[0];
  if (href === "/about") return path === "/about" || path === "/contact";
  if (href === "/regionals") return path === "/regionals" || path.startsWith("/regionals/");
  return path === href;
}
function divisionLabel(league) {
  const raw = String(league?.displayName || league?.name || "").trim();
  const m = raw.match(/^League\s+(\d+)$/i);
  return m ? `Division ${m[1]}` : raw || "Division";
}
function navRegionalsBlock() {
  const path = String(state.path || "/").split("#")[0];
  const tree = Array.isArray(state.navTree) ? state.navTree : [];
  const onRegionals = path === "/regionals" || path.startsWith("/regionals/");
  const regions = tree
    .filter((r) => !r.comingSoon)
    .map((r) => {
      const slug = r.slug;
      const onThis = path === `/regionals/${slug}` || path.startsWith(`/regionals/${slug}/`);
      const divisions = (r.leagues || [])
        .map((l) => {
          const href = l.href || `/regionals/${slug}/leagues/${l.id}`;
          const here = path === href;
          return `<a href="${esc(href)}" class="nav-subsub ${here ? "gold" : "text-white/80 hover:text-primary"}">${esc(divisionLabel(l))}</a>`;
        })
        .join("");
      return `<details class="nav-sub" ${onThis ? "open" : ""}>
        <summary class="${onThis ? "gold" : "text-white/80"}">${esc(r.name)}</summary>
        <a href="/regionals/${esc(slug)}" class="nav-subsub ${path === `/regionals/${slug}` ? "gold" : "text-white/80 hover:text-primary"}">${esc(r.name)} overview</a>
        ${divisions}
      </details>`;
    })
    .join("");
  return `<details class="nav-tree" ${onRegionals ? "open" : ""}>
    <summary class="${onRegionals ? "gold" : "text-white/80"}">Leagues</summary>
    <a href="/regionals" class="nav-sublink ${path === "/regionals" ? "gold" : "text-white/80 hover:text-primary"}">All leagues</a>
    ${canOpenMainChat() ? `<a href="/main-chat" class="nav-sublink ${path === "/main-chat" ? "gold" : "text-white/80 hover:text-primary"}" data-main-chat-link="1">MAIN CHAT</a>` : ""}
    ${regions}
  </details>`;
}
function headerChatLink() {
  if (!state.user) return "";
  const count = headerChatUnreadTotal();
  const label = count
    ? `Chats, ${count} new message${count === 1 ? "" : "s"}`
    : "Chats";
  const open = Boolean(state.chatMenuOpen);
  return `<div class="header-chat-wrap">
      <button type="button" class="chat-icon-btn header-chat" data-act="toggle-chat-menu" aria-label="${esc(label)}" aria-expanded="${open ? "true" : "false"}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16.5H9l-4.2 3v-3H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5Z"/></svg>
        ${count ? `<span class="chat-icon-badge">${count > 9 ? "9+" : count}</span>` : ""}
      </button>
      ${open ? chatMenuPanel() : ""}
    </div>`;
}
function chatMenuPanel() {
  const rows = [];
  if (canOpenMainChat()) {
    const count = Number(state.mainChatUnread || 0);
    rows.push(`<a href="/main-chat" class="chat-menu-row" data-main-chat-link="1"><span>MAIN CHAT</span>${count ? `<span class="nav-unread">${count > 9 ? "9+" : count}</span>` : ""}</a>`);
  }
  for (const chat of state.divisionChats || []) {
    const count = Number(chat.unread || 0);
    rows.push(`<a href="${divisionChatHref(chat.leagueId)}" class="chat-menu-row" data-division-chat-link="${Number(chat.leagueId)}"><span>${esc(chat.displayName || chat.leagueName || "Division chat")}</span>${count ? `<span class="nav-unread">${count > 9 ? "9+" : count}</span>` : ""}</a>`);
  }
  const arrange = chatUnreadTotal();
  rows.push(`<a href="/my-matches" class="chat-menu-row"><span>ARRANGE CHATS</span>${arrange ? `<span class="nav-unread">${arrange > 9 ? "9+" : arrange}</span>` : ""}</a>`);
  return `<div class="chat-menu" data-chat-menu="1">
      <div class="text-xs font-bold tracking-widest gold">CHATS</div>
      <p class="mt-1 text-xs text-muted">Main chat, division chats, and match arrange chats.</p>
      <div class="mt-2">${rows.join("")}</div>
    </div>`;
}
function layout(inner, { arena = false, home = false, chatPage = false } = {}) {
  const links = [
    ["/", "Home"],
    ["/regionals", "Leagues"],
    ["/players", "Players"],
    ["/tournaments", "Tournaments"],
    ["/announcements", "News"],
    ["/rules", "Rules"],
    ["/about", "About Us"],
  ];
  if (canOpenMainChat()) links.push(["/main-chat", "MAIN CHAT"]);
  const sideLinks = [
    ["/", "Home"],
    ["/regionals", "Leagues"],
    ["/players", "Players"],
    ["/tournaments", "Tournaments"],
    ["/announcements", "News"],
    ["/rules", "Rules"],
    ["/about", "About Us"],
  ];
  if (state.user) {
    sideLinks.push(["/my-matches", "My Matches"], ["/dashboard", "Player Hub"]);
    if (canOpenMainChat()) sideLinks.push(["/main-chat", "MAIN CHAT"]);
    if (state.dartcounterSignIn) sideLinks.push(["/dartcounter", "DartCounter"]);
    if (isStaff()) sideLinks.push(["/admin", "Admin"]);
  }
  return `
    <div class="arena-bg ${home ? "arena-home" : ""} ${chatPage ? "chat-shell" : "min-h-screen"}">
      ${state.menu ? `<div class="nav-overlay" data-act="close-menu"></div>` : ""}
      <aside class="sidebar ${state.menu ? "open" : ""}" ${state.menu ? "" : `inert aria-hidden="true"`}>
        <div class="flex items-center justify-between px-4 py-4">
          <div class="flex items-center gap-2">${crest(44)}<span class="gold font-bold tracking-widest">TSH</span></div>
          <button class="btn-ghost" data-act="close-menu" aria-label="Close menu">✕</button>
        </div>
        <nav class="py-2">
          ${sideLinks
            .map(([href, label]) => {
              if (href === "/regionals") return navRegionalsBlock();
              const glow = href === "/announcements" && state.newsGlow;
              const bubble = href === "/tournaments" ? Number(state.tournamentBubble) || 0 : 0;
              const tone = glow ? "nav-news-glow" : navActive(href) ? "gold" : "text-white/80 hover:text-primary";
              const unread = href === "/my-matches" ? chatUnreadTotal() : href === "/main-chat" ? Number(state.mainChatUnread || 0) : 0;
              const statsDue = href === "/my-matches" ? (state.statsAlerts || []).length : 0;
              const badge = unread + statsDue || bubble;
              const text = badge ? `${label} <span class="nav-unread">${badge > 9 ? "9+" : badge}</span>` : label;
              const attention = [
                statsDue ? `${statsDue} stats alert${statsDue === 1 ? "" : "s"}` : "",
                unread
                  ? href === "/main-chat"
                    ? `${unread} new Main chat message${unread === 1 ? "" : "s"}`
                    : `${unread} new arrange message${unread === 1 ? "" : "s"}`
                  : "",
              ].filter(Boolean);
              const extra = attention.length
                ? ` aria-label="${esc(label)} — ${esc(attention.join(", "))}"`
                : bubble
                  ? ` aria-label="${esc(label)} — ${bubble} new tournament${bubble === 1 ? "" : "s"}"`
                  : glow
                    ? ` aria-label="${esc(label)} — new announcement"`
                    : "";
              return `<a href="${href}" class="block px-5 py-3 text-sm font-semibold tracking-widest uppercase ${tone}"${extra}>${text}</a>`;
            })
            .join("")}
        </nav>
        <div class="mt-auto p-4 text-xs text-muted">${
          state.user
            ? `<button class="btn-ghost w-full" data-act="logout">Sign out ${esc(state.user.name)}</button>`
            : `<div class="flex flex-col gap-2">
                <a href="/sign-in" class="btn-ghost w-full">SIGN IN</a>
                <a href="/sign-up" class="btn-gold w-full">SIGN UP</a>
              </div>`
        }</div>
      </aside>
      <nav class="site-nav sticky top-0 z-30 border-b border-white/10 bg-black/35 backdrop-blur">
        <div class="site-nav-bar">
          <button class="nav-toggle" data-act="open-menu" aria-label="Open menu">☰</button>
          <a href="/" class="site-nav-brand">${crest(44, "main", "header-crest")}<span>TSH</span></a>
          <div class="desktop-tabs" aria-label="Main">
            ${links.map(([href, label]) => topNavLink(href, label)).join("")}
          </div>
          <div class="header-auth">
            ${headerChatLink()}
            ${
              state.user
                ? `<a href="/my-matches" class="header-play btn-ghost">My matches</a><a href="/dashboard" class="inline-flex items-center gap-2 btn-gold py-1 pl-1 pr-3">${avatarImg(state.user, 28)}<span class="header-user-name">${esc((state.user.nickname || state.user.name).split(" ")[0].toUpperCase())}</span></a>${isStaff() ? `<a href="/admin" class="header-play btn-ghost">Admin</a>` : ""}`
                : `<a href="/sign-in" class="btn-ghost">SIGN IN</a><a href="/sign-up" class="btn-gold">SIGN UP</a>`
            }
          </div>
        </div>
      </nav>
      ${chatPage ? "" : leagueStandingsTicker()}
      ${officialNoticeBanner()}
      <div class="site-main">${inner}</div>
      ${chatPage ? "" : siteFooter()}
      ${chatPopup()}
      ${playerCardPopup()}
    </div>`;
}
function esc(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function httpHref(value) {
  const s = String(value || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) return "";
  try {
    return new URL(s).toString();
  } catch {
    return "";
  }
}
function externalLink(href, label, className = "community-link") {
  const url = httpHref(href) || String(href || "").trim();
  if (!url) return `<span class="text-muted">Not listed yet</span>`;
  return `<a class="${className}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-external="1">${label}</a>`;
}
function messengerCards(league) {
  return messengerInvites(league)
    .map(
      (m) =>
        `<a href="${esc(m.href)}" class="community-card glass rounded-xl p-5 hover:border-primary sm:p-6" target="_blank" rel="noopener noreferrer" data-external="1">
            <div class="messenger-mark" aria-hidden="true">M</div>
            <div class="min-w-0">
              <h3 class="text-xl font-bold">${esc(m.label)}</h3>
              <p class="mt-2 text-sm text-muted">${esc(m.blurb)}</p>
              <p class="mt-2 text-sm font-bold gold">Open Messenger →</p>
            </div>
          </a>`
    )
    .join("");
}
function communityInviteButtons(league) {
  return `<div class="mt-4 flex flex-col items-start gap-2">${messengerInvites(league)
    .map((m) => externalLink(m.href, `Join ${m.shortLabel}`))
    .join("")}<a class="community-link" href="/invite">Invite a player to join</a></div>`;
}
function staffDisplayName(p) {
  const nick = String(p?.nickname || "").trim();
  const name = String(p?.name || "").trim();
  if (nick && nick.toLowerCase() !== name.toLowerCase()) return { title: nick, sub: name };
  return { title: name || nick, sub: "" };
}
function ruleAnchor(id) {
  return `rule-${String(id).replaceAll(".", "-")}`;
}
function renderRuleBlocks(blocks) {
  return (blocks || [])
    .map((block) => {
      if (block.type === "ul") {
        return `<ul class="rules-list">${(block.items || []).map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
      }
      if (block.type === "note") {
        return `<p class="rules-note">${esc(block.text)}</p>`;
      }
      return `<p>${esc(block.text)}</p>`;
    })
    .join("");
}
function renderRuleSection(section) {
  const subs = (section.subsections || [])
    .map(
      (sub) => `<section class="rules-sub" id="${ruleAnchor(sub.id)}">
        <h3>${esc(sub.id)} — ${esc(sub.title)}</h3>
        ${renderRuleBlocks(sub.blocks)}
      </section>`
    )
    .join("");
  return `<section class="rules-section" id="${ruleAnchor(section.id)}">
    <h2>${esc(section.id)}. ${esc(section.title)}</h2>
    ${renderRuleBlocks(section.blocks)}
    ${subs}
  </section>`;
}
function panel(html, extra = "", id = "") {
  return `<div class="glass rounded-xl p-5 ${extra}"${id ? ` id="${esc(id)}"` : ""}>${html}</div>`;
}
function refreshNewsPreview(form) {
  const ta = form?.querySelector("textarea[name=body]");
  const preview = form?.querySelector("[data-news-preview]");
  if (!ta || !preview) return;
  const html = formatAnnouncementBody(ta.value);
  preview.innerHTML = html || `<p class="text-muted">Your formatted announcement will appear here.</p>`;
}
function applyNewsToolbar(textarea, kind, extra) {
  if (!textarea) return;
  const next = applyAnnouncementFormat(textarea.value, textarea.selectionStart, textarea.selectionEnd, kind, extra);
  textarea.value = next.value;
  textarea.focus();
  textarea.setSelectionRange(next.start, next.end);
  refreshNewsPreview(textarea.closest("form"));
}
function officialNoticeBanner() {
  const notice = state.leagueNotice;
  const paragraphs = Array.isArray(notice?.paragraphs) ? notice.paragraphs.filter((line) => String(line || "").trim()) : [];
  if (!notice?.title || !paragraphs.length) return "";
  const body = paragraphs
    .map((line, index) => {
      const tone = index === paragraphs.length - 1 ? "official-notice-signoff" : index === 0 ? "official-notice-ruling" : "official-notice-wish";
      return `<p class="${tone}">${esc(line)}</p>`;
    })
    .join("");
  if (!state.noticeOpen) {
    return `<aside class="official-notice official-notice-compact" role="note" aria-label="${esc(notice.kicker || "Official notice")}">
      <p class="official-notice-compact-title">${esc(notice.title)}</p>
      <button type="button" class="official-notice-toggle" data-act="toggle-notice">Details</button>
    </aside>`;
  }
  return `<aside class="official-notice" role="note" aria-label="${esc(notice.kicker || "Official notice")}">
      <p class="official-notice-kicker"><span aria-hidden="true">✦ </span>${esc(notice.kicker || "Official notice")}<span aria-hidden="true"> ✦</span></p>
      <h2 class="official-notice-title">${esc(notice.title)}</h2>
      ${body}
      <button type="button" class="official-notice-toggle" data-act="toggle-notice">Hide details</button>
    </aside>`;
}
function footerComingSoonRegionals() {
  const soon = (Array.isArray(state.navTree) ? state.navTree : []).filter((r) => r.comingSoon);
  if (!soon.length) return "";
  return `<div class="site-footer-soon">
          <h2>Coming soon</h2>
          <p class="site-footer-soon-copy">These regional leagues launch when we have enough players.</p>
          <div class="site-footer-soon-list">
            ${soon
              .map(
                (r) =>
                  `<a href="/regionals/${esc(r.slug)}" class="site-footer-soon-item"><span>${esc(r.fullTitle || r.name)}</span><span class="coming-soon-badge">Coming soon</span></a>`
              )
              .join("")}
          </div>
        </div>`;
}
function siteFooter() {
  return `<footer class="site-footer">
      <div class="site-footer-inner">
        <div>
          <h2>The Social Hub Darts League</h2>
          <a class="site-footer-mail" href="mailto:thesocialhubinformation@gmail.com">thesocialhubinformation@gmail.com</a>
          ${communityInviteButtons()}
        </div>
        <div>
          <h2>Find your way</h2>
          <div class="site-footer-actions">
            <a href="/regionals">Leagues</a>
            <a href="/tournaments">Tournaments</a>
            <a href="/rules">Rules</a>
            <a href="/about">About</a>
            ${state.user ? `<a href="/my-matches">My matches</a>` : `<a href="/sign-up">Join the league</a>`}
            ${canOpenMainChat() ? `<a href="/main-chat" data-main-chat-link="1">MAIN CHAT</a>` : ""}
          </div>
        </div>
        ${footerComingSoonRegionals()}
      </div>
      <p class="site-footer-copy">© 2026 The Social Hub Darts League. All rights reserved.</p>
    </footer>`;
}
function topNavLink(href, label) {
  const glow = href === "/announcements" && state.newsGlow;
  const bubble = href === "/tournaments" ? Number(state.tournamentBubble) || 0 : 0;
  const unread = href === "/my-matches" ? chatUnreadTotal() : href === "/main-chat" ? Number(state.mainChatUnread || 0) : 0;
  const statsDue = href === "/my-matches" ? (state.statsAlerts || []).length : 0;
  const badge = unread + statsDue || bubble;
  const tone = glow ? "nav-news-glow" : navActive(href) ? "is-on" : "";
  const text = badge ? `${esc(label)} <span class="nav-unread">${badge > 9 ? "9+" : badge}</span>` : esc(label);
  return `<a href="${href}" class="desktop-tab ${tone}">${text}</a>`;
}
function newsCard(item, { canDelete = false, compact = false } = {}) {
  const fresh = newsTabShouldGlow([item]);
  const deleteBtn = canDelete
    ? `<form class="mt-3" data-form="DELETENEWS" data-id="${item.id}"><button class="btn-ghost">DELETE</button></form>`
    : "";
  return panel(
    `${fresh ? `<div class="news-fresh-badge">New</div>` : ""}
      <div class="text-xs text-muted">${new Date(item.createdAt).toLocaleDateString()}</div>
      <h2 class="${compact ? "mt-1 text-lg font-bold" : "mt-1 text-xl font-bold"}">${esc(item.title)}</h2>
      <div class="news-body mt-2">${formatAnnouncementBody(item.body)}</div>
      ${deleteBtn}`
  );
}

async function loadTournamentBubble() {
  try {
    const d = await api("/api/tournaments");
    state.tournamentBubble = Number(d.bubble) || 0;
  } catch {
    state.tournamentBubble = Number(state.tournamentBubble) || 0;
  }
}

async function loadLeagueNotice() {
  try {
    const d = await api("/api/content");
    state.leagueNotice = d.notice?.title ? d.notice : null;
    state.dartcounterSignIn = d.dartcounterSignIn === true;
  } catch {
    state.leagueNotice = state.leagueNotice || null;
  }
}
async function loadNewsMeta() {
  try {
    const d = await api("/api/announcements");
    state.announcements = d.announcements || [];
    state.canDeleteNews = Boolean(d.canDelete);
    state.canPostNews = Boolean(d.canPost);
    state.newsGlow = newsTabShouldGlow(state.announcements);
  } catch {
    state.announcements = state.announcements || [];
    state.newsGlow = newsTabShouldGlow(state.announcements);
  }
}

function formatHomeAverage(value) {
  const n = Number(value) || 0;
  if (!n) return "0";
  return String(Math.round(n * 100) / 100);
}
function homeStatCard(value, label, name) {
  const who = String(name || "").trim();
  const chars = Math.max(who.length, 1);
  const nameHtml = who
    ? `<div class="home-stat-name" style="--name-chars:${chars}">${esc(who)}</div>`
    : "";
  return `<div class="home-stat glass rounded-xl px-3 py-6 sm:px-4 sm:py-8"><div class="home-stat-value text-3xl font-extrabold gold sm:text-4xl">${esc(value)}</div><div class="mt-2 text-xs font-semibold uppercase tracking-widest text-muted">${esc(label)}</div>${nameHtml}</div>`;
}
function podiumWhen(event) {
  if (event?.finishedAt) return `Finished ${fmtInstant(event.finishedAt)} ${tzAbbr(event.finishedAt, BROWSER_TZ)}`.trim();
  const start = event?.startsAt ? `${fmtInstant(event.startsAt)} ${tzAbbr(event.startsAt, BROWSER_TZ)}`.trim() : "";
  if (event?.status === "complete") return start ? `Scheduled ${start}` : "Finished";
  return start ? `In progress · ${start}` : "In progress";
}
function podiumPlaceWord(place) {
  if (place === 1) return "1st";
  if (place === 2) return "2nd";
  return "3rd";
}
function podiumPeople(players, size) {
  if (!players?.length) {
    const font = Math.max(12, Math.round(size * 0.4));
    return `<div class="podium-people"><div class="podium-avatars"><span class="avatar avatar-fallback" style="width:${size}px;height:${size}px;font-size:${font}px" aria-hidden="true">?</span></div><div class="podium-names"><p class="podium-name">TBD</p></div></div>`;
  }
  const list = players;
  const avatars = list
    .map((player) => {
      const img = avatarImg({ id: player.userId, name: player.name, nickname: "", hasAvatar: player.hasAvatar, avatarUrl: player.avatarUrl }, size);
      return player.userId ? `<a class="podium-avatar-link" href="/player/${player.userId}">${img}</a>` : img;
    })
    .join("");
  const names = list
    .map((player) => {
      const name = player.userId ? `<a href="/player/${player.userId}">${esc(player.name)}</a>` : esc(player.name);
      const nick = player.nickname ? `<span class="podium-nick">${esc(player.nickname)}</span>` : "";
      return `<p class="podium-name">${name}${nick}</p>`;
    })
    .join("");
  return `<div class="podium-people"><div class="podium-avatars">${avatars}</div><div class="podium-names">${names}</div></div>`;
}
function podiumSlot(place, data) {
  const players = data?.players || [];
  const who = players.length ? players.map((player) => player.name).join(" and ") : "TBD";
  const size = place === 1 ? 92 : 64;
  const note = data?.note ? `<p class="podium-note">${esc(data.note)}</p>` : "";
  return `<article class="podium-slot podium-place-${place}" role="listitem" aria-label="${esc(podiumPlaceWord(place))} place, ${esc(who)}">
    ${podiumPeople(players, size)}
    ${note}
    <div class="podium-block" aria-hidden="true"><span>${podiumPlaceWord(place)}</span></div>
  </article>`;
}
function podiumBoard(board) {
  const byPlace = new Map((board?.places || []).map((place) => [place.place, place]));
  const slots = [2, 1, 3].map((place) => podiumSlot(place, byPlace.get(place))).join("");
  const pool = board?.poolName ? `<h3 class="podium-pool">${esc(board.poolName)}</h3>` : "";
  return `<div class="podium-board">${pool}<div class="podium" role="list">${slots}</div></div>`;
}
function podiumSwitch(events, activeId) {
  if (!events || events.length < 2) return "";
  const buttons = events
    .map((event) => {
      const on = Number(event.id) === Number(activeId);
      return `<button type="button" class="podium-switch-btn${on ? " is-on" : ""}" role="tab" aria-selected="${on ? "true" : "false"}" data-act="podium-pick" data-id="${Number(event.id)}">${esc(event.title)}</button>`;
    })
    .join("");
  return `<div class="podium-switch" role="tablist" aria-label="Recent tournaments">${buttons}</div>`;
}
let podiumConfettiStop = null;
function stopPodiumConfetti() {
  if (typeof podiumConfettiStop === "function") podiumConfettiStop();
  podiumConfettiStop = null;
}
function mountPodiumConfetti() {
  stopPodiumConfetti();
  const canvas = document.querySelector("[data-podium-confetti]");
  if (!canvas) return;
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (motion?.matches) return;
  const ctx = canvas.getContext("2d");
  const host = canvas.parentElement;
  if (!ctx || !host) return;
  const colors = ["#e8b425", "#f6d56a", "#fff6cc", "#d08a4c", "#f3f6fb", "#ffffff", "#c9a227"];
  const bits = [];
  const sparks = [];
  let width = 0;
  let height = 0;
  let dpr = 1;
  let raf = 0;
  let alive = true;
  let tickCount = 0;
  const fit = () => {
    const rect = host.getBoundingClientRect();
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.max(1, rect.width);
    const nextH = Math.max(1, rect.height);
    if (canvas.width && nextW === width && nextH === height && nextDpr === dpr) return;
    width = nextW;
    height = nextH;
    dpr = nextDpr;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const makeBit = (anywhere) => ({
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -10 - Math.random() * 36,
    w: 6 + Math.random() * 8,
    h: 3 + Math.random() * 5,
    vy: 0.55 + Math.random() * 1.35,
    vx: -0.55 + Math.random() * 1.1,
    rot: Math.random() * Math.PI,
    vr: -0.08 + Math.random() * 0.16,
    color: colors[Math.floor(Math.random() * colors.length)],
    round: Math.random() < 0.35,
  });
  const burst = (x, y) => {
    const count = 18 + Math.floor(Math.random() * 8);
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const speed = 1.15 + Math.random() * 2.3;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.35,
        life: 1,
        decay: 0.015 + Math.random() * 0.016,
        size: 2 + Math.random() * 2.5,
        color: colors[i % colors.length],
      });
    }
  };
  const onMotion = () => {
    if (motion?.matches) stopPodiumConfetti();
  };
  motion?.addEventListener?.("change", onMotion);
  const tick = () => {
    if (!alive) return;
    fit();
    const target = Math.max(26, Math.min(60, Math.round(width / 18)));
    while (bits.length < target) bits.push(makeBit(bits.length < target * 0.7));
    ctx.clearRect(0, 0, width, height);
    for (const bit of bits) {
      bit.x += bit.vx + Math.sin(bit.y * 0.04) * 0.25;
      bit.y += bit.vy;
      bit.rot += bit.vr;
      if (bit.y > height + 12) {
        bit.y = -14;
        bit.x = Math.random() * width;
      }
      if (bit.x < -18) bit.x = width + 6;
      if (bit.x > width + 18) bit.x = -6;
      ctx.save();
      ctx.translate(bit.x, bit.y);
      ctx.rotate(bit.rot);
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = bit.color;
      if (bit.round) {
        ctx.beginPath();
        ctx.arc(0, 0, bit.w * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-bit.w / 2, -bit.h / 2, bit.w, bit.h);
      }
      ctx.restore();
    }
    tickCount += 1;
    if (tickCount % 75 === 16) burst(width * (0.08 + Math.random() * 0.22), height * (0.06 + Math.random() * 0.22));
    if (tickCount % 75 === 52) burst(width * (0.7 + Math.random() * 0.22), height * (0.05 + Math.random() * 0.24));
    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i];
      spark.x += spark.vx;
      spark.y += spark.vy;
      spark.vy += 0.028;
      spark.life -= spark.decay;
      if (spark.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(0, spark.life);
      ctx.fillStyle = spark.color;
      ctx.fillRect(spark.x, spark.y, spark.size, spark.size);
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  podiumConfettiStop = () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    motion?.removeEventListener?.("change", onMotion);
  };
}
function podiumCongratsBanner() {
  return `<div class="podium-scroll">
      <img class="podium-scroll-art" src="/images/congratulations-banner.png" alt="Congratulations" width="1517" height="685" />
    </div>`;
}
function homePodium(payload) {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  if (!events.length) return "";
  const selected = events.find((event) => Number(event.id) === Number(state.podiumEventId)) || events[0];
  const celebrate = selected.status === "complete" || Boolean(selected.finishedAt);
  const fx = celebrate
    ? `<div class="podium-fx" aria-hidden="true"><canvas class="podium-confetti" data-podium-confetti></canvas></div>`
    : "";
  return `<section class="home-podium px-2 py-12 sm:px-6 sm:py-16" id="tournament-winners">
    <div class="mx-auto max-w-5xl text-center">
      <div class="podium-hero">
        ${fx}
        ${podiumCongratsBanner()}
      </div>
      <h2 class="podium-title">${esc(selected.title || "Tournament")}</h2>
      <p class="podium-when">${esc(podiumWhen(selected))}</p>
      <p class="mt-2 text-sm text-muted">Winners stay on this page for 48 hours.</p>
      ${podiumSwitch(events, selected.id)}
      ${(selected.boards || []).map(podiumBoard).join("")}
      <p class="mt-6"><a class="text-sm font-bold gold" href="/tournaments/${Number(selected.id)}">View bracket</a></p>
    </div>
  </section>`;
}
function homeHighlights(highlights) {
  if (!highlights?.paragraphs?.length) return "";
  const body = highlights.paragraphs
    .map((parts) => {
      if (parts.length === 1 && parts[0].heading) {
        const part = parts[0];
        const label = part.href ? `<a class="gold" href="${esc(part.href)}">${esc(part.text)}</a>` : esc(part.text);
        return `<div class="pt-2 text-xs font-bold tracking-widest gold">${label}</div>`;
      }
      return `<p>${parts
        .map((part) => (part.href ? `<a class="gold" href="${esc(part.href)}">${esc(part.text)}</a>` : esc(part.text)))
        .join("")}</p>`;
    })
    .join("");
  return `<section class="bg-background px-4 pt-10 sm:px-6">
    <div class="mx-auto max-w-3xl">
      ${panel(
        `<div class="text-xs font-bold tracking-widest gold">${esc(highlights.title || "League column")}</div>
        <p class="mt-1 text-xs text-muted">A column on the latest published results.</p>
        <div class="mt-3 space-y-3 text-sm leading-relaxed">${body}</div>`
      )}
    </div>
  </section>`;
}
async function pageHome() {
  const [stats, content, regionals, tickerData, podiumData] = await Promise.all([
    api("/api/stats"),
    api("/api/content"),
    api("/api/regionals"),
    api("/api/ticker").catch(() => ({ items: [] })),
    api("/api/podium").catch(() => ({ events: [] })),
  ]);
  const ticker = Array.isArray(tickerData.items) ? tickerData.items.filter((item) => item?.text && !/watch this space/i.test(item.text)) : [];
  const loop = ticker.length ? [...ticker, ...ticker] : [];
  const faq = content.content.faq || [];
  const international = (regionals.regionals || []).find((r) => r.slug === "international") || (regionals.regionals || [])[0];
  const homeNews = announcementsForHome(state.announcements || []);
  const homeNewsSection = homeNews.length
    ? `<section class="home-news px-4 py-12 sm:px-6 sm:py-16">
      <div class="mx-auto max-w-3xl">
        <p class="page-kicker text-center text-xs font-semibold gold">LEAGUE NEWS</p>
        <h2 class="page-title mt-2 text-center font-bold">Latest announcements</h2>
        <p class="mt-3 text-center text-sm text-muted">Posts from the last 7 days. Older news stays on the News page.</p>
        <div class="mt-8 space-y-3">${homeNews.map((item) => newsCard(item, { canDelete: state.canDeleteNews })).join("")}</div>
        <div class="mt-6 text-center"><a href="/announcements" class="btn-gold">ALL NEWS</a></div>
      </div>
    </section>`
    : "";
  const divisionButtons = (international?.leagues || [])
    .map((l) => `<a href="${esc(l.href || `/regionals/international/leagues/${l.id}`)}" class="btn-ghost">${esc(divisionLabel(l))}</a>`)
    .join("");
  return layout(
    `
    <section class="home-hero relative px-4 sm:px-6 pb-10 pt-10 md:px-12">
      <div class="relative z-10">
        <p class="page-kicker mb-3 text-xs font-semibold gold">THE SOCIAL HUB PRESENTS</p>
        <h1 class="hero-title max-w-xl font-extrabold tracking-tight">WHERE THE<br><span class="gold">CHAMPIONS</span><br>COMPETE</h1>
        <p class="home-hero-copy mt-5 max-w-xl text-sm leading-relaxed text-white/90">${esc(content.content.hero_description)}</p>
        <div class="mt-6 flex flex-wrap gap-3">
          ${state.user ? `<a href="/my-matches" class="btn-gold">My matches</a><a href="/regionals/international" class="btn-ghost">View tables</a>` : `<a href="/sign-up" class="btn-gold">Join the league</a><a href="/regionals/international" class="btn-ghost">View tables</a>`}
        </div>
      </div>
      ${
        loop.length
          ? `<div class="home-ticker mt-8 overflow-hidden border-t border-white/10 bg-black/50">
        <div class="ticker flex w-max gap-10 whitespace-nowrap py-2 text-xs font-semibold tracking-wider">
          ${loop
            .map(
              (item) =>
                `<span class="flex items-center gap-3"><span class="gold">${esc(item.div)}</span><span class="text-white/80">• ${esc(item.text)}</span>${item.live ? `<span class="rounded bg-red-600 px-1.5 py-0.5 text-[10px]">LIVE</span>` : ""}</span>`
            )
            .join("")}
        </div>
      </div>`
          : ""
      }
    </section>
    ${homePodium(podiumData)}
    ${homeHighlights(stats.highlights)}
    ${homeNewsSection}
    <section class="px-4 py-10 sm:px-6">
      <div class="glass mx-auto max-w-5xl rounded-xl p-5 sm:p-6">
        <p class="page-kicker text-xs font-semibold gold">INTERNATIONAL LEAGUE</p>
        <h2 class="page-title mt-2 font-bold">TSH International divisions</h2>
        <p class="mt-2 text-sm text-muted">Open a division to see the table and this week’s fixtures.</p>
        <div class="home-division-grid mt-5">${divisionButtons || `<a href="/regionals" class="btn-gold">View leagues</a>`}</div>
      </div>
    </section>
    <section class="px-4 py-12 sm:px-6 sm:py-20">
      <div class="mx-auto max-w-5xl text-center">
        <h2 class="page-title font-bold home-copy-shadow">TSH In Numbers</h2>
        <p class="mt-3 text-muted home-copy-shadow">Live numbers from the current season.</p>
        <p class="mt-2 text-xs gold">● Live data</p>
        <div class="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4">
          ${homeStatCard(stats.activePlayers, "Active Players")}
          ${homeStatCard(stats.divisions, "Divisions")}
          ${homeStatCard(formatHomeAverage(stats.highestAverage), "Highest Average", stats.highestAverageName)}
          ${homeStatCard(stats.topCheckout || 0, "Highest Check Out", stats.highestCheckoutName)}
        </div>
      </div>
    </section>
    <section class="px-4 pb-16 sm:px-6 sm:pb-20">
      <div class="mx-auto max-w-3xl">
        <h2 class="page-title text-center font-bold">Frequently Asked Questions</h2>
        <div class="mt-8 space-y-2" id="faq">
          ${faq
            .map(
              (item, i) =>
                `<button class="glass flex w-full flex-col rounded-xl px-4 py-4 text-left sm:px-5" data-faq="${i}"><span class="faq-q"><span class="faq-q-text">${esc(item.q)}</span> <span>▾</span></span><span class="faq-a mt-3 hidden text-sm text-muted">${esc(item.a)}</span></button>`
            )
            .join("")}
        </div>
      </div>
    </section>
  `,
    { home: true }
  );
}

async function pageRegionals() {
  const d = await api("/api/regionals");
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10">
      <a href="/" class="gold text-sm font-bold">← Home</a>
      ${panel(`<div class="text-center"><h1 class="page-title font-extrabold tracking-widest">LEAGUES</h1><p class="mt-2 text-sm text-muted">Open a division table.</p></div>`)}
      ${leaguesMainChatTab()}
      <div class="mt-4 space-y-3">
        ${(d.regionals || [])
          .filter((r) => !r.comingSoon)
          .map((r) => {
            const divisions = (r.leagues || [])
              .map(
                (l) =>
                  `<a href="${esc(l.href || `/regionals/${r.slug}/leagues/${l.id}`)}" class="btn-ghost w-full">${esc(divisionLabel(l))}</a>`
              )
              .join("");
            return `<div class="glass rounded-xl p-5">
              <a href="/regionals/${r.slug}" class="split-row text-left">
                <div>
                  <div class="text-[11px] font-bold tracking-widest gold">${isInternationalSlug(r.slug) ? "INTERNATIONAL LEAGUE" : "REGIONAL LEAGUE"}</div>
                  <div class="mt-1 text-lg font-bold">${esc(r.name)}</div>
                  <div class="text-sm text-muted">${esc(r.fullTitle)}</div>
                </div>
                ${crest(72, regionalCrest(r.slug))}
              </a>
              <div class="mt-4 division-grid">${divisions}</div>
            </div>`;
          })
          .join("")}
      </div>
    </div>`,
    { arena: true }
  );
}

async function pageRegional(slug) {
  const d = await api(`/api/regionals/${slug}`);
  const r = d.regional;
  if (r.comingSoon) {
    return layout(
      `<div class="mx-auto max-w-xl px-4 py-10">
      <a href="/regionals" class="gold">← Leagues</a>
      <div class="mt-2 text-xl font-bold">${esc(r.name)}</div>
      <p class="text-sm text-muted">${esc(r.fullTitle)} · coming soon</p>
      ${panel(`<div class="text-center"><img src="${CRESTS[regionalCrest(r.slug)]}" alt="${esc(r.fullTitle)}" class="crest-regional mx-auto"><div class="mt-3 text-sm font-bold tracking-[0.3em] gold">${esc(r.name.toUpperCase())}</div><p class="coming-soon-badge mt-4">Coming soon</p><p class="mt-4 text-sm text-muted">The International League is open now. This regional will launch later.</p></div>`, "mt-6")}
    </div>`,
      { arena: true }
    );
  }
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10">
      <a href="/regionals" class="gold">← Leagues</a>
      <div class="mt-2 text-xl font-bold">${esc(r.fullTitle || r.name)}</div>
      <p class="text-sm text-muted">${esc(competitionKindLabel(r) || "International League")}</p>
      ${regionalTimezoneAck(r)}
      ${leaguesMainChatTab()}
      <h2 class="mt-8 text-sm font-bold tracking-widest gold">DIVISIONS</h2>
      <div class="mt-3 space-y-3">
        ${d.leagues
          .map(
            (l) =>
              `<a href="/regionals/${slug}/leagues/${l.id}" class="glass split-row rounded-xl px-4 py-4 sm:px-5"><div class="min-w-0"><div class="font-bold">${esc(divisionLabel(l))}</div><div class="text-sm text-muted">${esc(l.format)}${
                (l.divisionAdmins || []).length ? ` · Admin: ${esc(l.divisionAdmins.map((a) => a.nickname || a.name).join(", "))}` : ""
              }</div></div><span class="shrink-0 text-xs font-semibold tracking-widest gold">TABLE</span></a>`
          )
          .join("")}
      </div>
      <div class="mt-6 region-stat-grid">
        ${[
          [d.counts.players, "PLAYERS"],
          [d.counts.leagues, "DIVISIONS"],
        ]
          .map(([v, l]) => panel(`<div class="text-center"><div class="text-3xl font-extrabold">${v}</div><div class="mt-1 text-[11px] tracking-widest text-muted">${l}</div></div>`))
          .join("")}
      </div>
      <a href="/rules" class="glass mt-4 flex items-center justify-between gap-3 rounded-xl px-4 py-4 sm:px-5"><span class="min-w-0">${esc(r.fullTitle)} Rules</span><span class="shrink-0 text-sm text-muted">Read more</span></a>
    </div>`,
    { arena: true }
  );
}

async function pageLeague(slug, id) {
  const d = await api(`/api/leagues/${id}`);
  const tab = new URLSearchParams(location.search).get("tab") || "table";
  return layout(
    `<div class="mx-auto max-w-5xl px-4 py-10">
      <div class="flex flex-wrap items-center gap-2 text-sm font-bold">
        <a href="/" class="gold">TSH</a>
        <span class="text-muted">/</span>
        <a href="/regionals" class="gold">Leagues</a>
        <span class="text-muted">/</span>
        <a href="/regionals/${slug}" class="gold inline-flex items-center gap-2">${crest(28, regionalCrest(slug))} ${esc(d.regional?.name || d.regional?.fullTitle || "")}</a>
      </div>
      <div class="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="page-title font-extrabold tracking-widest">${esc((d.league.displayName || d.league.name || "").toUpperCase())}</h1>
          <p class="mt-2 text-sm text-muted">${esc(d.league.format)} · 1 point per leg won + 2 for the match win</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <a href="/regionals/${slug}/leagues/${id}" class="${tab === "table" ? "btn-gold" : "btn-ghost"}">TABLE</a>
          <a href="/regionals/${slug}/leagues/${id}?tab=fixtures" class="${tab === "fixtures" ? "btn-gold" : "btn-ghost"}">FIXTURES</a>
          ${divisionChatButton(id)}
          ${mainChatButton()}
        </div>
      </div>
      ${state.error ? `<p class="mt-3 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      ${state.notice ? `<p class="mt-3 text-sm gold">${esc(state.notice)}</p>` : ""}
      ${
        tab === "fixtures"
          ? `<div class="mt-4 space-y-4">${
              d.fixtures.length
                ? `${weeklyReleaseNote(d)}${fixturesWeekBoard(slug, id, d.fixtures)}`
                : weeklyReleaseNote(d, {
                    empty: true,
                    emptyFallback: "No fixtures yet. Division admins can generate a season from the Admin desk.",
                  })
            }</div>`
          : `<div class="glass table-wrap mt-4 rounded-xl"><table><thead><tr>${["#", "Player", "Pts", "P", "W", "L", "Avg", "180s", "LF", "LA", "+/-"].map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${standingRows(d.standings)
              .map(
                (row) =>
                  `<tr${row.injured ? ' class="is-injured"' : ""}><td class="gold">${row.rank}</td><td><a href="/player/${row.playerId}" class="inline-flex items-center gap-2">${avatarImg({ id: row.playerId, name: row.name, nickname: row.nickname, hasAvatar: row.hasAvatar, avatarUrl: row.hasAvatar ? `/api/users/${row.playerId}/avatar` : "" }, 28)}${esc(row.name)}</a>${row.injured ? ` <span class="text-xs uppercase tracking-widest text-muted">Injured</span>` : ""}</td><td class="gold font-bold">${row.points}</td><td>${row.played}</td><td>${row.won}</td><td>${row.lost}</td><td>${Number(row.avg || 0).toFixed(1)}</td><td>${row.oneEighties || 0}</td><td>${row.legsFor}</td><td>${row.legsAgainst}</td><td>${row.diff}</td></tr>`
              )
              .join("")}</tbody></table>${
                (d.standings || []).length
                  ? ""
                  : `<p class="px-4 py-3 text-sm text-muted">No players on this table yet.</p>`
              }${(d.standings || []).some((row) => row.injured) ? `<p class="mt-2 text-xs text-muted">* is an injured player and is not given a place. Admin shows how many of those spots still need to be filled.</p>` : ""}</div>`
      }
      ${panel(
        (d.divisionAdmins || []).length
          ? `<div class="text-xs font-bold tracking-widest gold">THE ADMIN</div>
            <p class="mt-1 text-sm text-muted">For issues in this division, contact the admin listed here.</p>
            <div class="mt-3 space-y-3">${d.divisionAdmins
              .map(
                (a) =>
                  `<a href="/player/${a.id}" class="flex items-center gap-3">
                    ${avatarImg(a, 48)}
                    <div>
                      <div class="font-semibold">${esc(a.nickname || a.name)}</div>
                      <div class="text-sm text-muted">${esc(a.name)}${hasRole(a, "head_admin") ? " · Head Admin" : ""}</div>
                    </div>
                  </a>`
              )
              .join("")}</div>`
          : `<div class="text-xs font-bold tracking-widest gold">THE ADMIN</div><p class="mt-1 text-sm text-muted">No division admin assigned yet. Players can still reach league staff from About Us.</p>`,
        "mt-4"
      )}
      ${
        d.review?.paragraphs?.length
          ? panel(
              `<div class="text-xs font-bold tracking-widest gold">${esc(d.review.title || "Division column")}</div>
              <p class="mt-1 text-xs text-muted">A column on this division's latest published results.</p>
              <div class="mt-3 space-y-3 text-sm leading-relaxed">${d.review.paragraphs.map((paragraph) => `<p>${esc(paragraph)}</p>`).join("")}</div>`,
              "mt-4"
            )
          : ""
      }
    </div>`,
    { arena: true }
  );
}

function playerCardLabel(player) {
  const nick = String(player?.nickname || "").trim();
  const real = String(player?.name || "").trim();
  return real || nick || "Player";
}
function playerCardNick(player) {
  const nick = String(player?.nickname || "").trim();
  const label = playerCardLabel(player);
  return nick && nick.toLowerCase() !== label.toLowerCase() ? nick : "";
}
function playerCardFact(label, value, href = "") {
  const text = String(value ?? "").trim();
  const shown = text
    ? href
      ? `<a href="${esc(href)}">${esc(text)}</a>`
      : esc(text)
    : "—";
  return `<div class="player-card-fact"><span class="player-card-fact-label">${esc(label)}</span><span class="player-card-fact-value">${shown}</span></div>`;
}
function listedPlayerCard(id) {
  const divisions = Array.isArray(state.data.playerDivisions) ? state.data.playerDivisions : [];
  for (const division of divisions) {
    const player = (division.players || []).find((item) => Number(item.id) === Number(id));
    if (player) return { player, division };
  }
  return null;
}
function divisionPlayerCard(player, division) {
  const nick = playerCardNick(player);
  const label = playerCardLabel(player);
  const divisionName = division?.name || player.division || "";
  return `<button type="button" class="division-player" data-act="open-player-card" data-id="${Number(player.id)}" aria-label="Open ${esc(label)} player card">
    <span class="division-player-photo">${avatarImg({ id: player.id, name: label, nickname: nick, hasAvatar: player.hasAvatar, avatarUrl: player.avatarUrl || "" }, 92)}</span>
    <span class="division-player-body">
      <span class="division-player-name">${esc(label)}</span>
      ${nick ? `<span class="division-player-nick">${esc(nick)}</span>` : ""}
      ${divisionName ? `<span class="division-player-div">${esc(divisionName)}</span>` : ""}
    </span>
  </button>`;
}
function playerCardPopup() {
  const open = state.playerCard;
  if (!open) return "";
  const found = listedPlayerCard(open.id);
  if (!found) return "";
  const { player, division } = found;
  const label = playerCardLabel(player);
  const nick = playerCardNick(player);
  const flipped = Boolean(open.flipped);
  const avg = Number(player.threeDartAvg || 0);
  const winPct = Number(player.winPct || 0);
  const finish = Number(player.highestFinish || 0);
  const email = String(player.email || "").trim();
  const quote = String(player.favoriteQuote || "").trim();
  return `<div class="player-card-modal">
      <button type="button" class="player-card-backdrop" data-act="close-player-card" aria-label="Close player card"></button>
      <div class="player-card-stage" role="dialog" aria-modal="true" aria-label="${esc(label)} player card">
        <button type="button" class="player-card-close" data-act="close-player-card" aria-label="Close player card">✕</button>
        <div class="player-card-flip${flipped ? " is-flipped" : ""}">
          <div class="player-card-inner">
            <div class="player-card-face player-card-front"${flipped ? ' aria-hidden="true"' : ""}>
              <button type="button" class="player-card-avatar-btn" data-act="flip-player-card" aria-label="Show ${esc(label)} stats">
                ${avatarImg({ id: player.id, name: label, nickname: nick, hasAvatar: player.hasAvatar, avatarUrl: player.avatarUrl || "" }, 220)}
              </button>
              <p class="player-card-name">${esc(label)}</p>
              ${nick ? `<p class="player-card-nick">${esc(nick)}</p>` : ""}
              <p class="player-card-division">${esc(division.name || player.division || division.title || "")}</p>
              <p class="player-card-hint">Click the photo to see stats</p>
              <a href="/player/${Number(player.id)}" class="player-card-profile">View full profile</a>
            </div>
            <div class="player-card-face player-card-back"${flipped ? "" : ' aria-hidden="true"'}>
              <button type="button" class="player-card-back-toggle" data-act="flip-player-card" aria-label="Show ${esc(label)} photo">Show photo</button>
              <p class="player-card-name">${esc(label)}</p>
              ${nick ? `<p class="player-card-nick">${esc(nick)}</p>` : ""}
              <div class="player-card-stats">
                ${playerCardFact("3DA", avg ? avg.toFixed(2) : "—")}
                ${playerCardFact("180s", String(Number(player.oneEighties) || 0))}
                ${playerCardFact("Win %", `${winPct}%`)}
                ${playerCardFact("Highest finish", finish ? String(finish) : "—")}
              </div>
              <div class="player-card-info">
                ${playerCardFact("Email", email, email ? `mailto:${email}` : "")}
                ${playerCardFact("DC name", player.dartcounterName)}
                ${playerCardFact("Country", player.country)}
                ${playerCardFact("Darts", player.dartsUsed)}
                ${playerCardFact("Favorite player", player.favoritePlayer)}
                ${playerCardFact("Quote", quote)}
              </div>
              <a href="/player/${Number(player.id)}" class="player-card-profile">View full profile</a>
            </div>
          </div>
        </div>
      </div>
    </div>`;
}
async function pagePlayers() {
  const d = await api("/api/players");
  const divisions = Array.isArray(d.divisions) ? d.divisions : [];
  state.data.playerDivisions = divisions;
  const blocks = divisions
    .map((division) => {
      const players = Array.isArray(division.players) ? division.players : [];
      const cards = players.map((player) => divisionPlayerCard(player, division)).join("");
      return `<section class="mt-6">
        <h2 class="text-lg font-bold">${esc(division.title || division.name || "Division")}</h2>
        ${
          cards
            ? `<div class="division-player-grid mt-3">${cards}</div>`
            : `<p class="mt-2 text-sm text-muted">No players placed in this division yet.</p>`
        }
      </section>`;
    })
    .join("");
  return layout(
    `<div class="mx-auto max-w-5xl px-4 py-10">
      <p class="page-kicker text-xs font-semibold gold">TSH DARTS LEAGUE</p>
      <h1 class="page-title mt-2 font-extrabold">Players</h1>
      <p class="mt-2 text-sm text-muted">Everyone placed in a division. Select a player card to open their photo, then click the photo for stats.</p>
      <p class="mt-3"><a href="/regionals/international" class="btn-ghost">View division tables</a></p>
      ${blocks || `<p class="mt-6 text-sm text-muted">No divisions yet.</p>`}
    </div>`,
    { arena: true }
  );
}

function leagueFixtureCard(f) {
  const mine = inThisMatch(f);
  const bye = isByeFixture(f);
  const proposed = !bye && f.scheduleStatus === "proposed" && f.proposedDate;
  const proposalLine = bye
    ? `<div class="mt-1 text-xs text-muted">Bye week. A 5–0 win is added when the next week is released, unless this spot is filled.</div>`
    : f.byeAwarded
      ? `<div class="mt-1 text-xs text-muted">Bye win, 5–0.</div>`
    : proposed
      ? `<div class="mt-1 text-xs gold">${esc(f.proposedByName || "Home player")} proposed ${esc(scheduleWhen(f))}${
          isAwayPlayer(f) ? " · waiting on you to accept" : isHomePlayer(f) ? " · waiting on the visitor" : ""
        }</div>`
      : scheduleUnlocked(f)
        ? `<div class="mt-1 text-xs gold">${f.scheduleStatus === "agreed" ? `Agreed: ${esc(scheduleWhen(f))}` : "Week 1 — the result can be submitted without accepting a time."}</div>`
        : "";
  const actions = bye
    ? ""
    : mine && f.status !== "played"
      ? `<div class="mt-3 flex flex-wrap items-end gap-2">
          ${scheduleActions(f)}
          ${
            scheduleUnlocked(f) && !f.hasBothScreenshots && f.status !== "submitted" && f.status !== "pending_verify"
              ? `<a href="/my-matches?fixture=${f.id}" class="btn-gold">${needsMyVerify(f) ? "VERIFY STATS" : "SUBMIT RESULT"}</a>`
              : needsMyVerify(f)
                ? `<a href="/my-matches?fixture=${f.id}" class="btn-gold">VERIFY STATS</a>`
                : ""
          }
        </div>`
      : !state.user && f.status !== "played"
        ? `<div class="mt-3"><a href="/sign-in" class="text-xs font-bold tracking-widest gold">SIGN IN TO PROPOSE A TIME OR SUBMIT A RESULT</a></div>`
        : "";
  return panel(
    `<div id="fixture-${f.id}">
      <div class="split-row">
        <div class="min-w-0">
          <div class="text-xs uppercase tracking-widest text-muted">${esc(fixtureWhen(f))}</div>
          <div class="mt-1 font-semibold">${esc(f.homeName)} vs ${esc(f.awayName)}</div>
          ${f.resubmitRequested ? `<div class="mt-1 text-xs gold">Resubmit requested${f.resubmitNote ? `: ${esc(f.resubmitNote)}` : ""}</div>` : ""}
          ${proposalLine}
          ${fixtureNoticeBlock(f)}
          ${actions}
        </div>
        <div class="shrink-0 fixture-side">${fixtureChatIcon(f)}${fixtureStatus(f)}</div>
      </div>
    </div>`
  );
}
function fixturesWeekBoard(slug, leagueId, fixtures) {
  const selectedKey = new URLSearchParams(location.search).get("week") || "";
  const view = selectFixtureWeek(fixtureWeekGroups(fixtures), selectedKey);
  if (!view.shown) return "";
  const cards = view.shown.fixtures
    .slice()
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || Number(a.id) - Number(b.id))
    .map(leagueFixtureCard)
    .join("");
  if (!view.menu.length) return cards;
  const menuLabel = view.previous.length ? "PREVIOUS WEEKS" : "OTHER WEEKS";
  const options = [
    `<option value="">Current week · ${esc(fixtureWeekTitle(view.current))}</option>`,
    ...view.menu.map(
      (group) =>
        `<option value="${esc(group.key)}"${view.picked && view.picked.key === group.key ? " selected" : ""}>${esc(fixtureWeekTitle(group))}</option>`
    ),
  ].join("");
  return `<div class="fixture-week-board">
    <div class="fixture-week-bar">
      <div>
        <div class="text-xs font-bold tracking-widest gold">${view.picked ? "SELECTED WEEK" : "CURRENT WEEK"}</div>
        <div class="mt-1 font-semibold">${esc(fixtureWeekTitle(view.shown))}</div>
      </div>
      <label class="fixture-week-select">
        <span class="text-xs font-bold tracking-widest text-muted">${menuLabel}</span>
        <select data-act="fixture-week" data-slug="${esc(slug)}" data-league="${esc(leagueId)}" aria-label="${menuLabel === "PREVIOUS WEEKS" ? "Previous weeks" : "Other weeks"}">${options}</select>
      </label>
    </div>
    <div class="mt-4 space-y-4">${cards}</div>
  </div>`;
}
function passwordField(name, placeholder, autocomplete, extra = "") {
  return `<div class="password-wrap">
    <input name="${name}" type="password" placeholder="${placeholder}" autocomplete="${autocomplete}" ${extra}>
    <button type="button" class="password-toggle" data-act="toggle-password" aria-label="Show password">Show</button>
  </div>`;
}
function authForm(title, fields, submitLabel, extra = "") {
  return layout(
    `<div class="mx-auto max-w-md px-4 py-10">${panel(`
      <h1 class="page-title font-extrabold">${title}</h1>
      ${extra}
      ${state.error ? `<p class="mt-3 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      ${state.notice ? `<p class="mt-3 text-sm gold">${esc(state.notice)}</p>` : ""}
      <form class="mt-6 space-y-4" data-form="${submitLabel}">
        ${fields}
        <button class="btn-gold w-full py-3">${submitLabel}</button>
      </form>
    `)}</div>`,
    { arena: true }
  );
}

function pageSignIn() {
  return authForm(
    "Sign in",
    `<input name="email" type="text" placeholder="Username or email" required autocomplete="username">
     ${passwordField("password", "Password", "current-password", "required")}
     <label class="check-row"><input type="checkbox" name="remember" value="1"> Remember me</label>
     <p class="text-sm text-muted"><a class="gold" href="/forgot-password">Forgot password?</a></p>`,
    "SIGN IN",
    `<p class="mt-4 text-sm text-muted">New here? <a class="gold" href="/sign-up">Create an account</a></p>`
  );
}
function pageForgotPassword() {
  const r = state.reset || { email: "", sent: false };
  if (!r.sent) {
    return authForm(
      "Forgot password",
      `<input name="email" type="email" value="${esc(r.email)}" placeholder="Email on your account" required autocomplete="email">
       <p class="text-sm text-muted">We’ll email a one-time code you can use to set a new password.</p>`,
      "SEND RESET CODE",
      `<p class="mt-4 text-sm text-muted"><a class="gold" href="/sign-in">Back to sign in</a></p>`
    );
  }
  return authForm(
    "Set a new password",
    `<input name="email" type="email" value="${esc(r.email)}" required autocomplete="email">
     <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Reset code</label>
     <input name="code" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="6-digit code" required autocomplete="one-time-code">
     <label class="block text-xs font-semibold uppercase tracking-widest text-muted">New password</label>
     ${passwordField("newPassword", "New password", "new-password", "required minlength=6")}
     <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Confirm password</label>
     ${passwordField("confirmPassword", "Confirm password", "new-password", "required minlength=6")}
     <p class="text-sm text-muted">Check your inbox (and spam) for the code. It expires in 30 minutes.</p>
     <p class="text-sm"><button type="button" class="gold" data-act="reset-email-again">Use a different email</button></p>`,
    "SAVE NEW PASSWORD",
    `<p class="mt-4 text-sm text-muted"><a class="gold" href="/sign-in">Back to sign in</a></p>`
  );
}
function pageJoinCommunity() {
  const clicked = state.signup.clicked || {};
  const groups = messengerInvites();
  const cards = groups
    .map((m) => {
      const on = Boolean(clicked[m.id]);
      return `<a class="join-link-card${on ? " clicked" : ""}" href="${esc(m.href)}" target="_blank" rel="noopener noreferrer" data-external="1" data-act="join-link" data-link="${esc(m.id)}">
        <div class="messenger-mark" aria-hidden="true">M</div>
        <div class="min-w-0">
          <h3>${esc(m.label)}</h3>
          <p>${esc(m.blurb)}</p>
          <p class="join-link-status">${joinLinkStatus(m.id, on)}</p>
        </div>
      </a>`;
    })
    .join("");
  return layout(
    `<div class="mx-auto max-w-lg px-4 py-10">${panel(`
      <div class="join-community-head">
        <p class="page-kicker text-xs font-semibold gold">AFTER SIGN UP</p>
        <button type="button" class="join-dismiss" data-act="skip-community" aria-label="Close chat links">✕</button>
      </div>
      <h1 class="mt-2 page-title font-extrabold">Join the chats</h1>
      <p class="mt-2 text-sm text-muted">Your account is ready. Open TSH Waiting List, then TSH General Chat, in a new tab. You can continue to Player Hub anytime.</p>
      ${state.error ? `<p class="mt-4 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      <div class="mt-6 space-y-3">${cards}</div>
      <form class="mt-6" data-form="JOINCOMMUNITY">
        <button class="btn-gold w-full py-3">CONTINUE TO PLAYER HUB</button>
        <p class="mt-3 text-center text-xs text-muted">You can open the chats now, or continue to Player Hub.</p>
      </form>
      <p class="mt-4 text-center"><button type="button" class="join-skip" data-act="skip-community">SKIP FOR NOW</button></p>
    `)}</div>`,
    { arena: true }
  );
}
function pageInvite() {
  const signedIn = Boolean(state.user);
  return layout(
    `<div class="mx-auto max-w-lg px-4 py-10">${panel(`
      <p class="page-kicker text-xs font-semibold gold">${signedIn ? "SHARE THE LEAGUE" : "YOU'RE INVITED"}</p>
      <h1 class="mt-2 page-title font-extrabold">${signedIn ? "Invite a player" : "Join TSH Darts League"}</h1>
      <p class="mt-2 text-sm text-muted">${
        signedIn
          ? "Copy this link and send it to anyone who should sign up."
          : "Create your free account to join. You can also copy this link and invite someone else."
      }</p>
      ${state.notice ? `<p class="mt-4 text-sm gold">${esc(state.notice)}</p>` : ""}
      <div class="mt-6">${inviteShareInner()}</div>
      <p class="mt-6">${
        signedIn
          ? `<a class="btn-gold" href="/dashboard">PLAYER HUB</a>`
          : `<a class="btn-gold" href="/sign-up">SIGN UP TO JOIN</a>`
      }</p>
    `)}</div>`,
    { arena: true }
  );
}
function pageSignUp() {
  if (state.user?.communityJoinPending) return pageJoinCommunity();
  if (state.user) {
    return layout(
      `<div class="mx-auto max-w-lg px-4 py-10">${panel(`
        <p class="page-kicker text-xs font-semibold gold">SIGN UP</p>
        <h1 class="mt-2 page-title font-extrabold">You already have an account</h1>
        <p class="mt-2 text-sm text-muted">Each player may only sign up once. You are signed in as ${esc(state.user.nickname || state.user.name)}.</p>
        <p class="mt-4"><a class="btn-gold" href="/dashboard">OPEN PLAYER HUB</a></p>
      `)}</div>`,
      { arena: true }
    );
  }
  const s = state.signup;
  const step = s.step || 1;
  const total = 5;
  const labels = ["Account", "League", "App", "Nickname", "3DA"];
  const dots = labels
    .map((label, i) => {
      const n = i + 1;
      const on = n === step;
      const done = n < step;
      return `<div class="flex-1 text-center"><div class="mx-auto h-1.5 rounded ${done || on ? "bg-primary" : "bg-white/15"}"></div><div class="step-label mt-2 text-[10px] tracking-widest ${on ? "gold" : "text-muted"}">${label.toUpperCase()}</div></div>`;
    })
    .join("");

  let body = "";
  if (step === 1) {
    body = `
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Name</label>
      <input name="name" value="${esc(s.name)}" placeholder="Your name" required autocomplete="name">
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">E-mail</label>
      <input name="email" type="email" value="${esc(s.email)}" placeholder="you@email.com" required autocomplete="email">
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Password</label>
      ${passwordField("password", "Password", "new-password", `required value="${esc(s.password)}"`)}
      <p class="text-xs text-muted">One account per player. If you already registered, <a class="gold" href="/sign-in">sign in</a> instead.</p>
    `;
  } else if (step === 2) {
    body = `
      <p class="text-sm text-muted">You are joining the <b>International League</b>. European and American regionals are coming soon.</p>
      <div class="glass rounded-xl p-5 text-center">
        <img src="${CRESTS.world}" alt="TSH International" class="mx-auto" width="96" height="96">
        <div class="mt-3 font-bold">International League</div>
        <div class="mt-1 text-xs text-muted">TSH International · Divisions 1–6</div>
        <div class="mt-3 coming-soon-badge">Regionals coming soon</div>
      </div>
    `;
  } else if (step === 3) {
    body = `
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">DartCounter display name</label>
      <input name="dartcounterName" value="${esc(s.dartcounterName)}" placeholder="Exactly as it appears on DartCounter" required>
    `;
  } else if (step === 4) {
    body = `
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Nickname <span class="normal-case tracking-normal">(if any)</span></label>
      <input name="nickname" value="${esc(s.nickname)}" placeholder="Optional">
      <p class="text-xs text-muted">Leave blank if you don’t use one.</p>
    `;
  } else {
    body = `
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">3DA</label>
      <input name="avg" data-numeric="avg" inputmode="decimal" autocomplete="off" value="${esc(s.avg)}" placeholder="Type your 3-dart average" required>
      <p class="text-xs text-muted">Numbers only, for example 54 or 62.5</p>
    `;
  }

  return layout(
    `<div class="mx-auto max-w-lg px-4 py-10">${panel(`
      <p class="page-kicker text-xs font-semibold gold">STEP ${step} OF ${total}</p>
      <h1 class="mt-2 page-title font-extrabold">Sign up</h1>
      <div class="signup-steps mt-5">${dots}</div>
      ${state.error ? `<p class="mt-4 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      <form class="mt-6 space-y-4" data-form="SIGNUP" data-step="${step}">
        ${body}
        <div class="flex gap-3 pt-2">
          ${step > 1 ? `<button type="button" class="btn-ghost flex-1" data-act="signup-back">BACK</button>` : ""}
          <button class="btn-gold flex-1 py-3">${step === 5 ? "JOIN TSH" : "CONTINUE"}</button>
        </div>
      </form>
      <p class="mt-4 text-center text-sm text-muted">Already registered? <a class="gold" href="/sign-in">Sign in</a></p>
    `)}</div>`,
    { arena: true }
  );
}
function leagueChangeInner(u) {
  if (!u) return "";
  const leagues = Array.isArray(u.leagues) && u.leagues.length ? u.leagues : [];
  const pending = Array.isArray(u.pendingLeagueRequests) ? u.pendingLeagueRequests : [];
  const pendingJoin = pending.find((r) => r.kind === "join");
  const pendingDrops = pending.filter((r) => r.kind === "drop");
  const pendingInjuries = pending.filter((r) => r.kind === "injury");
  const pendingDropAll = pendingDrops.find((r) => r.scope === "all" || r.leagueId == null);
  const dropPendingIds = new Set(pendingDrops.filter((r) => r.leagueId != null).map((r) => Number(r.leagueId)));
  const opens = Array.isArray(u.openJoinRegionals) && u.openJoinRegionals.length ? u.openJoinRegionals : u.openJoinRegional ? [u.openJoinRegional] : [];
  const dropChoices = pendingDropAll ? [] : leagues.filter((l) => !dropPendingIds.has(Number(l.id)));
  const list =
    leagues.length
      ? `<ul class="mt-3 space-y-1 text-sm">${leagues
          .map((l) => `<li><b>${esc(l.title)}</b> <span class="text-muted">· ${esc(l.regionalName)}</span>${l.injured ? ` <span class="gold">· Injured</span>` : ""}</li>`)
          .join("")}</ul>`
      : `<p class="mt-3 text-sm text-muted">You are not in a division yet. An admin will place you after you sign up.</p>`;
  const joinPicker =
    opens.length === 1
      ? `<input type="hidden" name="regionalId" value="${opens[0].id}">
          <p class="text-sm text-muted">Add <b>${esc(opens[0].name)}</b> as a second league.</p>`
      : `<select name="regionalId" required>
            <option value="">Choose a league</option>
            ${opens.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("")}
          </select>
          <p class="text-sm text-muted">Regional leagues are coming soon.</p>`;
  const joinBlock = pendingJoin
    ? `<p class="mt-4 text-sm gold">Second-league request sent for ${esc(pendingJoin.regionalName)}. Every admin and owner has been notified. An admin will place you.</p>
       <form class="mt-3" data-form="CANCELLEAGUE"><input type="hidden" name="id" value="${pendingJoin.id}"><button class="btn-ghost">CANCEL REQUEST</button></form>`
    : opens.length
      ? `<form class="mt-4 space-y-3" data-form="JOINLEAGUE">
          ${joinPicker}
          <input name="note" maxlength="300" placeholder="Optional note for admins">
          <button class="btn-gold">${opens.length === 1 ? `JOIN ${esc(opens[0].name).toUpperCase()}` : "REQUEST SECOND LEAGUE"}</button>
        </form>`
      : `<p class="mt-4 text-sm text-muted">Regional leagues are coming soon. The International League is the only competition open right now.</p>`;
  const dropBlock = pendingDrops.length
    ? `<div class="mt-4 space-y-2">${pendingDrops
        .map(
          (r) =>
            `<div class="text-sm"><span class="gold">Withdraw request sent</span> for ${esc(r.leagueTitle || "all leagues")}. Every admin and owner has been notified.
             <form class="mt-2" data-form="CANCELLEAGUE"><input type="hidden" name="id" value="${r.id}"><button class="btn-ghost">CANCEL REQUEST</button></form></div>`
        )
        .join("")}</div>`
    : "";
  const injuryBlock = pendingInjuries.length
    ? `<div class="mt-4 space-y-2">${pendingInjuries
        .map(
          (r) =>
            `<div class="text-sm"><span class="gold">Injured-list request sent</span> for ${esc(r.leagueTitle || "all leagues")}. You stay in the division. Your fixtures become a vacancy once an owner or head admin confirms.
             <form class="mt-2" data-form="CANCELLEAGUE"><input type="hidden" name="id" value="${r.id}"><button class="btn-ghost">CANCEL REQUEST</button></form></div>`
        )
        .join("")}</div>`
    : "";
  const dropOptions = [
    ...dropChoices.map((l) => `<option value="${l.id}">${esc(l.title)} · ${esc(l.regionalName)}</option>`),
    dropChoices.length > 1 ? `<option value="all">All leagues</option>` : "",
  ].join("");
  const dropForm =
    dropChoices.length
      ? `<form class="mt-4 space-y-3" data-form="DROPLEAGUE">
          <p class="text-sm text-muted">Withdraw leaves the division. Injured list keeps you in the division and opens a vacancy for your fixtures. You stay listed until an owner or head admin confirms. This sends a notification to every admin and owner.</p>
          <select name="leagueId" required>${dropOptions}</select>
          <input name="note" maxlength="300" placeholder="Optional reason">
          <div class="flex flex-wrap gap-2">
            <button class="btn-ghost" type="submit" name="intent" value="drop">ASK TO WITHDRAW</button>
            <button class="btn-gold" type="submit" name="intent" value="injury">INJURED LIST</button>
          </div>
        </form>`
      : !leagues.length
        ? `<p class="mt-4 text-sm text-muted">After you are placed, you can ask to withdraw or join the injured list from here.</p>`
        : "";
  return `<h3 class="text-sm font-bold tracking-widest uppercase gold">Leagues</h3>
      <p class="mt-1 text-sm text-muted">You play in the International League. Regional leagues are coming soon. You can ask to leave a league, or sit out on the injured list and keep your place for next season.</p>
      ${list}
      ${joinBlock}
      ${dropBlock}
      ${injuryBlock}
      ${dropForm}`;
}
async function pageDashboard() {
  try {
    const me = await api("/api/auth/me");
    if (me.user) state.user = me.user;
  } catch {
    /* keep existing user */
  }
  const d = await api("/api/my-fixtures");
  let pushReady = false;
  try {
    const pushCfg = await api("/api/account/push/config");
    pushReady = Boolean(pushCfg.configured && pushCfg.publicKey);
  } catch {
    pushReady = false;
  }
  const u = state.user;
  const next = d.fixtures.find((f) => f.status === "scheduled");
  const played = d.fixtures.filter((f) => f.status === "played");
  const staffList = isStaff(u) ? await api("/api/staff-profiles").catch(() => ({ profiles: [] })) : { profiles: [] };
  const mine = (staffList.profiles || []).filter((p) => p.userId === u.id);
  const mineCard = mine[0];
  const staffContactPanel = mineCard
    ? hubPanel({
        id: "hub-contact",
        title: "Contact card",
        extra: "mt-3",
        body: `<p class="mt-1 text-sm text-muted">This is your card on the About Us page. Email is listed if Messenger fails. It is removed if you lose every staff role.</p>
        <form class="mt-4 space-y-3" data-form="STAFFPROFILE">
          <div class="text-xs font-bold tracking-widest gold">ROLE</div>
          <div class="font-semibold">${esc(mineCard.roleLabel || mineCard.statusLabel || "")}${
            mineCard.leagueTitle ? ` · ${esc(mineCard.leagueTitle)}` : ""
          }</div>
          <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Contact email</label>
          <input name="contactEmail" type="email" value="${esc(mineCard.contactEmail || "")}" placeholder="Shown on About Us">
          <button class="btn-gold">SAVE CONTACT CARD</button>
        </form>`,
      })
    : "";
  const dartcounterHub = !state.dartcounterSignIn
    ? ""
    : hubPanel({
        id: "hub-dartcounter",
        title: "DartCounter",
        extra: "mt-3",
        meta: u.dartcounter?.status === "needs_reconnect" ? "reconnect" : u.dartcounter?.connected ? "connected" : "not linked",
        startOpen: u.dartcounter?.status === "needs_reconnect",
        body:
          u.dartcounter?.status === "needs_reconnect"
            ? `<p class="mt-1 text-sm text-muted">Your DartCounter login expired. Reconnect to keep importing match stats.</p>
               <a href="/dartcounter" class="btn-gold mt-4 inline-block">RECONNECT DARTCOUNTER</a>`
            : `<p class="mt-1 text-sm text-muted">${
                u.dartcounter?.connected
                  ? "Check agreed league matches on DartCounter. Only a game on the agreed date is recorded."
                  : "Link DartCounter so an agreed league match can be recorded from the game you play that day."
              }</p>
               <a href="/dartcounter" class="btn-gold mt-4 inline-block">${u.dartcounter?.connected ? "OPEN DARTCOUNTER STATS" : "CONNECT DARTCOUNTER"}</a>`,
      });
  return layout(
    `<div class="mx-auto max-w-4xl px-4 py-10">
      <div class="flex flex-wrap items-center gap-4">
        ${avatarImg(u, 88)}
        <div>
          <p class="page-kicker text-xs font-semibold gold">PLAYER HUB</p>
          <h1 class="page-title mt-2 font-extrabold">${esc(u.nickname || u.name)}</h1>
          <p class="mt-2 break-words text-muted">${esc(roleLabel(u))}${(u.leagueTitles || []).length ? ` · ${esc(u.leagueTitles.join(" · "))}` : " · Awaiting division"}${u.dartcounterName ? ` · DartCounter: ${esc(u.dartcounterName)}` : ""}${u.avg ? ` · 3DA ${esc(u.avg)}` : ""}</p>
        </div>
      </div>
      ${state.error ? `<p class="mt-4 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      ${state.notice ? `<p class="mt-4 text-sm gold">${esc(state.notice)}</p>` : ""}
      ${statsAlertBanner()}
      ${chatNoticeBanner()}
      ${hubChatsPanel()}
      ${fixtureNoticeAlerts(d.fixtures, next?.id)}
      ${
        u.communityJoinPending
          ? panel(
              `<div class="split-row">
                <div class="min-w-0">
                  <div class="text-xs tracking-widest gold">JOIN THE CHATS</div>
                  <p class="mt-2 text-sm text-muted">Open TSH Waiting List and TSH General Chat in Messenger. You can dismiss this anytime.</p>
                  <div class="mt-3 flex flex-wrap gap-2">
                    ${messengerInvites()
                      .map((m) => `<a class="btn-gold" href="${esc(m.href)}" target="_blank" rel="noopener noreferrer" data-external="1">${esc(m.shortLabel)}</a>`)
                      .join("")}
                  </div>
                </div>
                <button type="button" class="btn-ghost shrink-0" data-act="skip-community">DISMISS</button>
              </div>`,
              "mt-6"
            )
          : ""
      }
      ${panel(
        `<div class="text-xs tracking-widest text-muted">NEXT MATCH</div><div class="mt-2 text-lg font-semibold">${next ? `${esc(next.homeName)} vs ${esc(next.awayName)}` : d.nextFixtureReleaseAt ? "Drops Sunday 12:00am GMT" : "None scheduled"}</div>${
          next
            ? `<div class="mt-2 flex items-center justify-between gap-2"><div class="text-xs text-muted">${esc(fixtureWhen(next))}</div>${fixtureChatIcon(next)}</div>
               ${fixtureNoticeBlock(next)}
               ${scheduleActions(next)}
               <div class="mt-3 flex flex-wrap gap-2">
                 ${
                   needsMyVerify(next)
                     ? `<a href="/my-matches?fixture=${next.id}" class="btn-gold">VERIFY STATS</a>`
                     : scheduleUnlocked(next) && !next.hasBothScreenshots
                     ? `<a href="/my-matches?fixture=${next.id}" class="btn-gold">SUBMIT RESULT</a>`
                     : `<a href="/my-matches?fixture=${next.id}" class="btn-gold">OPEN MATCH</a>`
                 }
               </div>`
            : ""
        }`,
        "mt-6"
      )}
      <div class="hub-stats mt-3">
        <a href="/my-matches" class="hub-stat glass rounded-xl">${`<div class="text-xs tracking-widest text-muted">RESULTS IN</div><div class="mt-1 text-2xl font-extrabold gold">${played.length}</div>`}</a>
        <a href="/my-matches" class="hub-stat glass rounded-xl">${`<div class="text-xs tracking-widest text-muted">TO VERIFY</div><div class="mt-1 text-2xl font-extrabold gold">${d.fixtures.filter((f) => needsMyVerify(f)).length}</div>`}</a>
        <a href="/my-matches" class="hub-stat glass rounded-xl">${`<div class="text-xs tracking-widest text-muted">AWAITING ADMIN</div><div class="mt-1 text-2xl font-extrabold gold">${d.fixtures.filter((f) => f.status === "submitted").length}</div>`}</a>
      </div>
      <div class="mt-4 flex flex-wrap gap-3">
        <a href="/my-matches" class="btn-gold">My matches</a>
        <a href="/regionals/international" class="btn-ghost">View tables</a>
      </div>
      <div class="mt-8">
      ${hubPanel({
        id: "player-profile",
        title: "Player profile",
        extra: "mt-3",
        body: `<p class="mt-1 text-sm text-muted">How you appear on tables and in matches.</p>
          <div class="mt-4 flex flex-wrap items-center gap-4">${avatarImg(u, 72)}
            <form class="space-y-2" data-form="AVATAR">
              <input type="file" name="avatar" accept="image/*" required>
              <button class="btn-gold">UPLOAD PHOTO</button>
            </form>
          </div>
          <form class="mt-4 space-y-3" data-form="PROFILE">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Name</label>
            <input name="name" value="${esc(u.name || "")}" required>
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Nickname</label>
            <input name="nickname" value="${esc(u.nickname || "")}" placeholder="Optional">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">DartCounter name</label>
            <input name="dartcounterName" value="${esc(u.dartcounterName || "")}">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">3DA</label>
            <input name="avg" data-numeric="avg" inputmode="decimal" value="${esc(u.avg || "")}">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Country</label>
            <input name="country" value="${esc(u.country || "")}" placeholder="Optional" maxlength="56">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Darts being used</label>
            <input name="dartsUsed" value="${esc(u.dartsUsed || "")}" placeholder="Optional" maxlength="80">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Favorite player</label>
            <input name="favoritePlayer" value="${esc(u.favoritePlayer || "")}" placeholder="Optional" maxlength="80">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Favorite quote or phrase</label>
            <input name="favoriteQuote" value="${esc(u.favoriteQuote || "")}" placeholder="Optional" maxlength="180">
            <button class="btn-gold">SAVE PROFILE</button>
          </form>
          <div class="profile-leagues mt-6 border-t border-white/10 pt-5">${leagueChangeInner(u)}</div>`,
      })}
      ${hubPanel({
        id: "hub-account",
        title: "User account",
        extra: "mt-3",
        body: `<p class="mt-1 text-sm text-muted">Sign-in details. Role: ${esc(roleLabel(u))}.</p>
          <form class="mt-4 space-y-3" data-form="ACCOUNT">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Username</label>
            <input name="username" value="${esc(u.username || "")}" placeholder="Optional login name" autocomplete="username">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Email</label>
            <input name="email" type="email" value="${esc(u.email || "")}" required autocomplete="email">
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Current password</label>
            ${passwordField("currentPassword", "Needed to change password", "current-password")}
            <label class="block text-xs font-semibold uppercase tracking-widest text-muted">New password</label>
            ${passwordField("newPassword", "Leave blank to keep current", "new-password")}
            <button class="btn-gold">SAVE ACCOUNT</button>
          </form>`,
      })}
      ${hubPanel({
        id: "hub-alerts",
        title: "Match notifications",
        extra: "mt-3",
        body: matchAlertsPanel(u, pushReady).replace('<h2 class="text-lg font-bold">Match notifications</h2>', ""),
      })}
      ${dartcounterHub}
      ${hubPanel({
        id: "hub-invite",
        title: "Invite a player",
        extra: "mt-3",
        body: inviteShareInner().replace('<h3 class="text-xl font-bold">Invite a player</h3>', ""),
      })}
      ${staffContactPanel}
      </div>
    </div>`,
    { arena: true }
  );
}
function dartcounterConnectForm(title, buttonLabel) {
  return `<h2 class="text-lg font-bold">${title}</h2>
    <p class="mt-2 text-sm text-muted">The password is used once to sign in and is not saved.</p>
    <form class="mt-4 space-y-3" data-form="CONNECTDC">
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">DartCounter email</label>
      <input name="email" type="email" required autocomplete="username">
      <label class="block text-xs font-semibold uppercase tracking-widest text-muted">DartCounter password</label>
      ${passwordField("password", "DartCounter password", "current-password", "required")}
      <button class="btn-gold">${buttonLabel}</button>
    </form>`;
}
async function pageDartcounter() {
  const d = await api("/api/dartcounter/stats");
  const dc = d.dartcounter || {};
  const stats = d.stats || {};
  const recent = d.recent || [];
  const connected = Boolean(dc.connected);
  const needsReconnect = dc.status === "needs_reconnect";
  const syncing = Boolean(state.dcSyncing);
  const statCard = (label, value) =>
    panel(`<div class="text-xs tracking-widest text-muted">${label}</div><div class="mt-2 text-2xl font-extrabold gold">${esc(value)}</div>`);
  const recentRows = recent.length
    ? recent
        .map(
          (m) =>
            `<div class="split-row border-b border-white/10 py-2 text-sm">
              <span class="min-w-0 break-words">${esc(m.homeName || "Home")} vs ${esc(m.awayName || "Away")} · ${esc(m.agreedDate || "")}${m.score ? ` · ${esc(m.score)}` : ""}</span>
              <span class="text-muted">3DA ${esc(m.threeDartAvg)} · 180s ${esc(m.oneEighties)}</span>
            </div>`
        )
        .join("")
    : `<p class="text-sm text-muted">No agreed league match has been recorded yet.</p>`;
  return layout(
    `<div class="mx-auto max-w-4xl px-4 py-10">
      <p class="page-kicker text-xs font-semibold gold">PLAYER HUB</p>
      <h1 class="page-title mt-2 font-extrabold">DartCounter</h1>
      <p class="mt-2 text-sm text-muted">The site checks only your agreed league fixture. A DartCounter game is recorded when it is 501 best of 9, between those two players, and played on the agreed date. Other games are ignored. The table still waits for screenshots and an admin.</p>
      ${state.error ? `<p class="mt-4 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      ${state.notice ? `<p class="mt-4 text-sm gold">${esc(state.notice)}</p>` : ""}
      ${panel(
        !connected
          ? dartcounterConnectForm("Connect DartCounter", "CONNECT DARTCOUNTER")
          : needsReconnect
            ? `${dartcounterConnectForm("Reconnect DartCounter", "RECONNECT DARTCOUNTER")}
               <form class="mt-4" data-form="DISCONNECTDC"><button class="btn-ghost">DISCONNECT DARTCOUNTER</button></form>`
            : `<h2 class="text-lg font-bold">Connected</h2>
               <p class="mt-2 text-sm text-muted">Confirm this is your DartCounter profile, then check your agreed league matches.</p>
               ${
                 dc.profileUrl
                   ? `<p class="mt-3"><a class="gold font-semibold" href="${esc(dc.profileUrl)}" target="_blank" rel="noopener noreferrer" data-external="1">Open DartCounter profile →</a></p>`
                   : ""
               }
               ${dc.lastSyncedAt ? `<p class="mt-2 text-xs text-muted">Last synced ${esc(String(dc.lastSyncedAt).replace("T", " ").slice(0, 16))} UTC</p>` : ""}
               <div class="mt-4 flex flex-wrap gap-2">
                 <form data-form="SYNCDC"><button class="btn-gold" ${syncing ? "disabled" : ""}>${syncing ? "CHECKING…" : "CHECK AGREED MATCHES"}</button></form>
                 <form data-form="DISCONNECTDC"><button class="btn-ghost">DISCONNECT DARTCOUNTER</button></form>
               </div>`
      )}
      ${
        connected
          ? `<div class="mt-6 grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              ${statCard("3DA", stats.threeDartAvg ?? 0)}
              ${statCard("FIRST 9", stats.firstNineAvg ?? 0)}
              ${statCard("180s", stats.oneEighties ?? 0)}
              ${statCard("140+", stats.scores140 ?? 0)}
              ${statCard("100+", stats.scores100 ?? 0)}
              ${statCard("CHECKOUT %", `${stats.checkoutPercent ?? 0}%`)}
              ${statCard("HIGHEST", stats.highestScore ?? 0)}
              ${statCard("MATCHES", stats.matches ?? 0)}
            </div>
            ${panel(`<h2 class="text-lg font-bold">Recorded league matches</h2><div class="mt-3">${recentRows}</div>`, "mt-6")}`
          : ""
      }
    </div>`,
    { arena: true }
  );
}
async function pageMyMatches() {
  const d = await api("/api/my-fixtures");
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10">
      <h1 class="page-title font-extrabold">My Matches</h1>
      <p class="mt-2 text-sm text-muted">Open a match to arrange a time, upload screenshots, and verify the result. Use the chat icon to message your opponent.</p>
      ${statsAlertBanner()}
      ${chatNoticeBanner()}
      ${state.error ? `<p class="mt-3 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      ${state.notice ? `<p class="mt-3 text-sm gold">${esc(state.notice)}</p>` : ""}
      ${weeklyReleaseNote(d)}
      <div class="mt-6 space-y-3">
        ${
          d.fixtures.length
            ? d.fixtures
          .map((f) => {
            const action = screenshotUploader(f);
            return panel(`<div id="fixture-${f.id}" class="grid gap-3 md:grid-cols-[1fr_260px] md:items-start ${new URLSearchParams(location.search).get("fixture") === String(f.id) ? "fixture-highlight" : ""}">
                <div><div class="text-xs uppercase tracking-widest text-muted">${esc(f.leagueName)} · ${esc(fixtureWhen(f))}</div>
                <div class="mt-1 flex items-start justify-between gap-2"><div class="text-lg font-semibold">${esc(f.homeName)} vs ${esc(f.awayName)}</div>${fixtureChatIcon(f)}</div>
                ${f.resubmitRequested ? `<div class="mt-1 text-xs gold">Resubmit requested${f.resubmitNote ? `: ${esc(f.resubmitNote)}` : ". Submit the screenshots and stats again."}</div>` : ""}
                <div class="mt-1 text-xs text-muted">${
                  isByeFixture(f)
                    ? "Bye week. A 5–0 win is added when the next week is released, unless this spot is filled."
                    : f.byeAwarded
                    ? "Bye win. Counted as 5–0 when the next week was released."
                    : f.status === "played"
                    ? "Result confirmed."
                    : f.status === "pending_verify"
                    ? needsMyVerify(f)
                      ? "Check the screenshots and stats, then verify or send them back."
                      : "Waiting for the other player to verify these stats."
                    : f.status === "submitted"
                    ? "Both players agreed these stats. Waiting for admin approval."
                    : `${f.screenshotCount || 0}/2 screenshots uploaded`
                }</div>
                ${
                  f.dartcounterFlagged
                    ? `<div class="mt-1 text-xs gold">DartCounter result recorded for the agreed date${f.dartcounterScore ? ` · ${esc(f.dartcounterScore)}` : ""}${f.status === "played" ? " and counted on the table." : ". Screenshots can still be used if this result needs a correction."}</div>`
                    : ""
                }
                ${
                  isByeFixture(f) || f.status === "played"
                    ? ""
                    : f.status === "submitted"
                    ? `<div class="mt-1 text-xs gold">Awaiting admin approval. Stats hit the table after that.</div>`
                    : f.status === "pending_verify"
                    ? ""
                    : f.scheduleStatus === "proposed" && f.scheduleAcceptRequired !== false
                    ? `<div class="mt-1 text-xs gold">${esc(f.proposedByName || "Home player")} proposed ${esc(scheduleWhen(f))}${isAwayPlayer(f) ? " · waiting on you" : isHomePlayer(f) ? " · waiting on the visitor" : ""}</div>`
                    : scheduleUnlocked(f)
                      ? `<div class="mt-1 text-xs gold">${f.scheduleStatus === "agreed" ? `Agreed kickoff ${esc(scheduleWhen(f))}` : "You can submit the result now."}</div>`
                      : `<div class="mt-1 text-xs text-muted">Home player still needs to propose a date and time.</div>`
                }
                ${fixtureNoticeBlock(f)}
                ${scheduleActions(f)}
                </div>
                ${action}
              </div>`);
          })
          .join("")
            : d.nextFixtureReleaseAt
              ? ""
              : `<p class="text-sm text-muted">No matches released yet.</p>`
        }
      </div>
    </div>`,
    { arena: true }
  );
}
async function pagePlayer(id) {
  if (state.user) {
    try {
      const me = await api("/api/auth/me");
      if (me.user) state.user = me.user;
    } catch {
      /* keep existing user */
    }
  }
  const d = await api(`/api/player/${id}`);
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10">
      ${panel(`<div class="flex flex-wrap items-center gap-4"><div>${avatarImg(d.player, 72)}</div><div class="min-w-0"><p class="page-kicker text-xs gold">${esc((d.regionals || []).map((r) => r.fullTitle).join(" · ") || d.regional?.fullTitle || "Unplaced")}</p>
        <h1 class="page-title mt-2 font-extrabold">${esc(d.player.nickname || d.player.name)}</h1>
        <p class="mt-2 break-words text-muted">${esc((d.leagues || []).map((l) => l.title || l.name).join(" · ") || d.league?.name || "Awaiting division")} · Avg ${esc(d.player.avg)}${(d.player.injuredLeagueIds || []).length ? " · Injured" : ""}</p></div></div>`)}
      ${Number(state.user?.id) === Number(d.player?.id) ? panel(`<h2 class="text-lg font-bold">Player profile</h2>${leagueChangeInner(state.user)}`, "mt-6") : ""}
      <div class="mt-4 space-y-3">${d.fixtures
        .map((f) => panel(`<div class="split-row"><div class="min-w-0">${esc(f.homeName)} vs ${esc(f.awayName)}<div class="text-xs text-muted">${esc(f.date)}</div>${fixtureNoticeText(f) ? `<div class="fixture-notice mt-2"><div class="text-xs font-bold tracking-widest gold">FIXTURE NOTICE</div><p class="mt-1 text-sm leading-relaxed">${esc(fixtureNoticeText(f))}</p></div>` : ""}</div><div class="shrink-0 fixture-side">${fixtureChatIcon(f)}<div class="font-bold gold">${isByeFixture(f) ? "BYE" : f.status === "played" ? `${f.homeLegs}–${f.awayLegs}` : f.status === "submitted" ? "In review" : f.status === "pending_verify" ? "To verify" : "TBD"}</div></div></div>`))
        .join("")}</div>
    </div>`,
    { arena: true }
  );
}
async function pageRules() {
  const d = await api("/api/rules");
  const sections = Array.isArray(d.sections) ? d.sections : [];
  const toc = sections
    .map((s) => `<a href="#${ruleAnchor(s.id)}" class="rules-toc-link">${esc(s.id)}. ${esc(s.title)}</a>`)
    .join("");
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10">${panel(`
      <p class="page-kicker text-xs font-semibold gold">TSH DARTS LEAGUE</p>
      <h1 class="page-title mt-2 font-extrabold">${esc(d.title || "Rules")}</h1>
      <p class="mt-4 text-sm leading-relaxed text-white/80">${esc(d.intro || "")}</p>
      <nav class="rules-toc mt-6" aria-label="Rules contents">${toc}</nav>
      <div class="rules-doc mt-2">${sections.map(renderRuleSection).join("")}</div>
    `)}</div>`,
    { arena: true }
  );
}
async function contactBlock() {
  const d = await api("/api/staff-profiles").catch(() => ({ profiles: [] }));
  const email = d.leagueEmail || "thesocialhubinformation@gmail.com";
  const supportEmail = d.supportEmail || "Support@tshdartsleague.com";
  const tshGroup = tshMessengerGroup(d);
  const profiles = Array.isArray(d.profiles) ? d.profiles : [];
  const cards = profiles.length
    ? `<div class="mt-6 grid gap-4 sm:grid-cols-2">${profiles
        .map((p) => {
          const who = staffDisplayName(p);
          const role = p.roleLabel || p.statusLabel || "Admin";
          const leagues = (p.leagueTitles && p.leagueTitles.length ? p.leagueTitles : p.leagueTitle ? [p.leagueTitle] : []).filter(Boolean);
          return `<div class="staff-card glass rounded-xl p-5 text-left">
            <div class="flex items-center gap-3">
              ${avatarImg(p, 52)}
              <div>
                <div class="font-bold text-lg">${esc(who.title)}</div>
                ${who.sub ? `<div class="text-sm text-white/80">${esc(who.sub)}</div>` : ""}
              </div>
            </div>
            <div class="mt-4 text-[11px] font-bold tracking-widest gold">ROLE</div>
            <div class="mt-1 font-semibold">${esc(role)}</div>
            ${
              leagues.length
                ? `<div class="mt-4 text-[11px] font-bold tracking-widest gold">${leagues.length === 1 ? "DIVISION" : "DIVISIONS"}</div>
                   <div class="mt-1 text-sm">${esc(leagues.join(" · "))}</div>`
                : ""
            }
            <div class="mt-4 text-[11px] font-bold tracking-widest gold">EMAIL</div>
            <div class="mt-1 text-sm">${
              p.contactEmail
                ? `<a class="gold" href="mailto:${esc(p.contactEmail)}">${esc(p.contactEmail)}</a>`
                : `<span class="text-muted">Not listed yet</span>`
            }</div>
          </div>`;
        })
        .join("")}</div>`
    : `<p class="mt-6 text-sm text-muted">Staff cards appear here when someone is given a league role.</p>`;
  return `<section id="contact" class="about-section mt-10">
      ${panel(`<div class="text-center">
        <h2 class="page-title font-extrabold">Contact</h2>
        <p class="mt-3 text-muted">League inbox for general questions. Staff cards below for a named person.</p>
        <div class="mt-6 space-y-4">
          <div>
            <div class="text-[11px] font-bold tracking-widest gold">MESSENGER GROUPS</div>
            <div class="mt-2 flex flex-col items-start gap-2">${messengerInvites(d).map((m) => externalLink(m.href, `Join ${m.shortLabel}`)).join("")}</div>
          </div>
          <div>
            <div class="text-[11px] font-bold tracking-widest gold">INVITE A PLAYER</div>
            <div class="mt-2">${inviteShareInner()}</div>
          </div>
          <div>
            <div class="text-[11px] font-bold tracking-widest gold">SUPPORT</div>
            <a class="mt-1 inline-block text-lg font-bold gold break-all" href="mailto:${esc(supportEmail)}">${esc(supportEmail)}</a>
          </div>
          <div>
            <div class="text-[11px] font-bold tracking-widest gold">LEAGUE INBOX</div>
            <a class="mt-1 inline-block gold break-all" href="mailto:${esc(email)}">${esc(email)}</a>
          </div>
        </div>
      </div>`)}
      <h2 class="admin-team-title">Admin Team</h2>
      <a class="messenger-first" href="${esc(tshGroup?.href || "#")}" target="_blank" rel="noopener noreferrer" data-external="1">Messenger First! E-mail if that Fails!</a>
      ${cards}
    </section>`;
}
function renderAboutSection(section) {
  const paras = (section.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join("");
  const kicker = section.kicker ? `<p class="about-kicker">${esc(section.kicker)}</p>` : "";
  return `<section id="${esc(section.id)}" class="about-section">
    <h2>${esc(section.title)}</h2>
    ${kicker}
    ${paras}
  </section>`;
}
async function pageAbout() {
  const d = await api("/api/about").catch(() => ({ title: "About Us", intro: "", sections: [] }));
  const sections = Array.isArray(d.sections) ? d.sections : [];
  const toc = [
    ...sections.map((s) => `<a href="/about#${esc(s.id)}" class="rules-toc-link">${esc(s.title)}</a>`),
    `<a href="/about#contact" class="rules-toc-link">Contact</a>`,
  ].join("");
  const contact = await contactBlock();
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10">${panel(`
      <p class="page-kicker text-xs font-semibold gold">TSH DARTS LEAGUE</p>
      <h1 class="page-title mt-2 font-extrabold">${esc(d.title || "About Us")}</h1>
      <p class="mt-4 text-sm leading-relaxed text-white/80">${esc(d.intro || "")}</p>
      <nav class="rules-toc mt-6" aria-label="About contents">${toc}</nav>
      <div class="about-doc mt-2">${sections.map(renderAboutSection).join("")}</div>
    `)}
    ${contact}
    </div>`,
    { arena: true }
  );
}
async function pageNews() {
  const items = state.announcements || [];
  const canDelete = Boolean(state.canDeleteNews);
  const empty = `<p class="mt-6 text-sm text-muted">No announcements yet.</p>`;
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10"><h1 class="page-title font-extrabold">News</h1>
      <div class="mt-6 space-y-3">${items.length ? items.map((item) => newsCard(item, { canDelete })).join("") : empty}</div></div>`,
    { arena: true }
  );
}

function newsComposeTools() {
  const emojis = NEWS_EMOJIS.map((emo) => `<button type="button" class="news-emoji-btn" data-act="news-emoji" data-emoji="${esc(emo)}" aria-label="Insert ${esc(emo)}">${emo}</button>`).join("");
  return `<div class="news-fmt-bar" role="toolbar" aria-label="Announcement formatting">
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="bold"><strong>B</strong></button>
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="italic"><em>I</em></button>
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="center">Center</button>
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="indent">Indent</button>
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="right">Right</button>
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="list">List</button>
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="para">Paragraph</button>
      <button type="button" class="news-fmt-btn" data-act="news-fmt" data-fmt="rule">Line</button>
      <div class="news-emoji-wrap">
        <button type="button" class="news-fmt-btn" data-act="news-emoji-toggle" aria-expanded="false">Emoji</button>
        <div class="news-emoji-picker hidden" data-news-emoji-picker>${emojis}</div>
      </div>
    </div>`;
}
function staffActionLabel(action) {
  const labels = {
    approve_result: "Approved match",
    override_result: "Changed stats",
    place_player: "Placed player",
    unplace_player: "Unplaced player",
    create_player: "Created player",
    delete_player: "Deleted player",
    create_fixture: "Created fixture",
    generate_fixtures: "Generated fixtures",
    delete_fixture: "Deleted fixture",
    clear_result: "Cleared result",
    clear_league: "Cleared league",
    skip_accept: "Skip accept",
    assign_owner: "Assigned owner",
    assign_head_admin: "Assigned Head Admin",
    assign_admin: "Assigned Division Admin",
    revoke_head_admin: "Removed Head Admin",
    revoke_admin: "Removed Division Admin",
    request_remove_owner: "Requested owner removal",
    request_remove_admin: "Requested admin removal",
    approve_removal: "Approved removal",
    reject_removal: "Dismissed removal",
    resolve_request: "Resolved request",
    dismiss_request: "Dismissed request",
    injury_list: "Placed on injured list",
    clear_injury: "Returned from injured list",
    post_news: "Posted news",
    delete_news: "Deleted news",
    post_tournament: "Posted tournament",
    update_tournament: "Updated tournament",
    delete_tournament: "Removed tournament",
    tournament_bracket: "Generated bracket",
    tournament_result: "Recorded tournament result",
    tournament_teams: "Edited tournament teams",
    add_region: "Added region",
    update_region: "Updated region",
    delete_region: "Removed region",
    add_division: "Added division",
    rename_division: "Renamed division",
    delete_division: "Removed division",
  };
  return labels[action] || String(action || "").replace(/_/g, " ");
}
function staffWhen(iso) {
  if (!iso) return "Never";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}
function staffActivityPanel(activity) {
  if (!activity) {
    return collapsiblePanel({
      id: "staff-activity",
      title: "Staff activity",
      extra: "mt-6",
      body: `<p class="mt-1 text-sm text-muted">Owners only. Could not load the private admin log.</p>`,
    });
  }
  const summary = activity.summary || {};
  const byActor = Array.isArray(summary.byActor) ? summary.byActor : [];
  const entries = Array.isArray(activity.entries) ? activity.entries.slice(0, 80) : [];
  const rows = byActor.length
    ? byActor
        .map((row) => {
          const idle = !row.actions7d;
          return `<tr class="${idle ? "staff-idle" : ""}">
            <td>${esc(row.actorName)}</td>
            <td>${esc(row.role)}</td>
            <td title="${esc(row.lastAt || "")}">${esc(staffWhen(row.lastAt))}${row.lastSummary ? `<div class="text-xs text-muted">${esc(row.lastSummary)}</div>` : ""}</td>
            <td>${row.approvals7d}</td>
            <td>${row.approvals30d}</td>
            <td>${row.overrides30d}</td>
            <td>${row.actions7d} / ${row.actions30d}</td>
          </tr>`;
        })
        .join("")
    : `<tr><td colspan="7" class="text-sm text-muted">No staff assigned yet.</td></tr>`;
  const log = entries.length
    ? entries
        .map(
          (e) =>
            `<div class="staff-log-row">
              <div class="staff-log-when" title="${esc(e.at || "")}">${esc(staffWhen(e.at))}</div>
              <div>
                <div class="text-sm"><b>${esc(e.actorName)}</b> · ${esc(e.actorRole || "")} · ${esc(staffActionLabel(e.action))}</div>
                <div class="text-xs text-muted">${esc(e.summary || "")}</div>
              </div>
            </div>`
        )
        .join("")
    : `<p class="text-sm text-muted">No admin work logged yet. Approvals, stat changes, placements, and other desk actions will show here.</p>`;
  const approvals7d = summary.approvals7d || 0;
  return collapsiblePanel({
    id: "staff-activity",
    title: "Staff activity",
    extra: "mt-6",
    meta: `${approvals7d} approval${approvals7d === 1 ? "" : "s"} in 7 days`,
    body: `<p class="mt-1 text-sm text-muted">Private to owners. Head Admins and Division Admins cannot see this. Use it to check how often staff are approving matches, changing stats, and keeping the league moving.</p>
      <p class="mt-2 text-xs text-muted">${approvals7d} match approval${approvals7d === 1 ? "" : "s"} in 7 days · ${summary.approvals30d || 0} in 30 days · ${summary.totalEntries || 0} logged action${summary.totalEntries === 1 ? "" : "s"}</p>
      <div class="table-wrap staff-activity mt-4 rounded-lg">
        <table>
          <thead><tr>${["Staff", "Role", "Last action", "Approvals 7d", "Approvals 30d", "Stat changes 30d", "Actions 7d / 30d"].map((h) => `<th>${h}</th>`).join("")}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="mt-5">${deskFold({
        id: "staff-recent-log",
        title: "Recent log",
        meta: `${entries.length} entr${entries.length === 1 ? "y" : "ies"}`,
        body: `<div class="staff-log">${log}</div>`,
      })}</div>`,
  });
}
function rememberStructureOpen(id) {
  const n = Number(id);
  if (!n) return;
  const cur = Array.isArray(state.structureOpenIds) ? state.structureOpenIds.map(Number) : [];
  if (!cur.includes(n)) cur.push(n);
  state.structureOpenIds = cur;
}
function forgetStructureOpen(id) {
  const n = Number(id);
  state.structureOpenIds = (Array.isArray(state.structureOpenIds) ? state.structureOpenIds : []).filter((x) => Number(x) !== n);
}
function structureRegionFold(r, openIds, editingDivisionId) {
  const leagues = r.leagues || [];
  const open = openIds.has(Number(r.id));
  const countLabel = leagues.length === 1 ? "1 division" : `${leagues.length} divisions`;
  const status = r.comingSoon ? "coming soon" : "playable";
  const divisionRows = leagues.length
    ? leagues
        .map((l) => {
          const editing = Number(editingDivisionId) === Number(l.id);
          const remove = l.canDelete
            ? `<form data-form="DELETELEAGUE" data-id="${l.id}"><button class="btn-ghost" type="submit">REMOVE</button></form>`
            : `<span class="text-xs text-muted">Last division</span>`;
          const edit = editing
            ? `<form class="structure-div-edit" data-form="RENAMELEAGUE" data-id="${l.id}">
                <input name="name" required maxlength="40" value="${esc(l.displayName || l.name)}" aria-label="Division name">
                <button class="btn-gold" type="submit">SAVE</button>
                <button class="btn-ghost" type="button" data-act="edit-division" data-id="${l.id}">CANCEL</button>
              </form>`
            : `<button type="button" class="btn-ghost" data-act="edit-division" data-id="${l.id}">EDIT</button>`;
          const label = editing ? "" : `<span class="structure-div-name">${esc(l.displayName || l.name)}</span>`;
          return `<div class="structure-div-row${editing ? " is-editing" : ""}">${label}<span class="structure-div-actions">${edit}${remove}</span></div>`;
        })
        .join("")
    : `<p class="text-sm text-muted">No divisions yet.</p>`;
  const playableBtn = r.international
    ? ""
    : `<form data-form="TOGGLEREGIONAL" data-id="${r.id}"><input type="hidden" name="comingSoon" value="${r.comingSoon ? "0" : "1"}"><button class="btn-ghost">${r.comingSoon ? "MARK PLAYABLE" : "MARK COMING SOON"}</button></form>`;
  const deleteBtn = r.canDelete
    ? `<form data-form="DELETEREGIONAL" data-id="${r.id}"><button class="btn-ghost">REMOVE REGION</button></form>`
    : `<span class="text-xs text-muted">Protected</span>`;
  return `<details class="structure-fold" data-structure-id="${r.id}"${open ? " open" : ""}>
    <summary>
      <span class="structure-fold-copy">
        <span class="structure-fold-title">${esc(r.fullTitle || r.name)}</span>
        <span class="structure-fold-meta">${esc(countLabel)} · ${esc(status)}</span>
      </span>
    </summary>
    <div class="structure-fold-body">
      <div class="structure-fold-actions">${playableBtn}${deleteBtn}</div>
      <div class="structure-div-list">${divisionRows}</div>
      <form class="structure-add-div" data-form="ADDLEAGUE">
        <input type="hidden" name="regionalId" value="${r.id}">
        <input name="name" required placeholder="Division name" maxlength="40">
        <input name="format" placeholder="Best of 9" maxlength="40">
        <button class="btn-gold">ADD DIVISION</button>
      </form>
    </div>
  </details>`;
}
function structureDeskHtml(regionals, openIds, addOpen, editingDivisionId) {
  const ids = new Set((openIds || []).map(Number).filter(Boolean));
  const folds = regionals.length
    ? regionals.map((r) => structureRegionFold(r, ids, editingDivisionId)).join("")
    : `<p class="text-sm text-muted">No regions yet.</p>`;
  return `<p class="mt-1 text-sm text-muted">Only owners can add or remove a region, and add, rename, or remove a division. Open a dropdown to manage one. The International League cannot be removed, and it must keep at least one division.</p>
    <div class="structure-folds">${folds}</div>
    <details class="structure-fold structure-add-region"${addOpen ? " open" : ""}>
      <summary><span class="structure-fold-title">Add a region or league</span></summary>
      <div class="structure-fold-body">
        <form class="structure-add-region-form" data-form="ADDREGIONAL">
          <input name="name" required placeholder="Region or league name" maxlength="40">
          <label class="check-row"><input type="checkbox" name="comingSoon" checked> Coming soon</label>
          <button class="btn-gold">ADD REGION</button>
        </form>
      </div>
    </details>`;
}
function deskFoldOpen(id) {
  return Boolean(state.deskFolds?.[id]);
}
function deskBoxOpen(id, fallback = false) {
  const folds = state.deskFolds || {};
  if (Object.prototype.hasOwnProperty.call(folds, id)) return Boolean(folds[id]);
  return fallback;
}
function collapsiblePanel({ id, title, body, extra = "", meta = "", startOpen = false }) {
  const open = deskBoxOpen(id, startOpen);
  return `<details class="glass rounded-xl desk-box ${extra}" id="${esc(id)}" data-desk-fold="${esc(id)}"${open ? " open" : ""}>
    <summary class="desk-box-summary">
      <span class="desk-box-heading">
        <h2 class="text-lg font-bold">${title}</h2>
        ${meta ? `<span class="desk-box-meta">${meta}</span>` : ""}
      </span>
    </summary>
    <div class="desk-box-body">${body}</div>
  </details>`;
}
function deskTabIds() {
  return ["matches", "players", "staff", "league"];
}
function currentDeskTab() {
  return deskTabIds().includes(state.deskTab) ? state.deskTab : "matches";
}
function deskTabs(d, { pending, review }) {
  const tab = currentDeskTab();
  const items = [
    ["matches", "Matches", review.length],
    ["players", "Players", pending.length + (d.leagueRequests || []).length],
    ["staff", "Staff", 0],
    ["league", "League", 0],
  ];
  return `<div class="desk-tabs glass" role="tablist" aria-label="Admin desk">
    ${items
      .map(([id, label, count]) => {
        const on = tab === id;
        return `<button type="button" class="desk-tab${on ? " is-on" : ""}" role="tab" aria-selected="${on ? "true" : "false"}" data-desk-tab-btn="${id}">${label}${
          count ? `<span class="desk-tab-count">${count}</span>` : ""
        }</button>`;
      })
      .join("")}
  </div>`;
}
function deskTabPanel(id, html) {
  const on = currentDeskTab() === id;
  return `<div class="desk-tab-panel" data-desk-panel="${id}" role="tabpanel"${on ? "" : " hidden"}>${html}</div>`;
}
function setDeskTab(tab) {
  const next = deskTabIds().includes(tab) ? tab : "matches";
  state.deskTab = next;
  document.querySelectorAll("[data-desk-tab-btn]").forEach((btn) => {
    const on = btn.getAttribute("data-desk-tab-btn") === next;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll("[data-desk-panel]").forEach((panel) => {
    panel.hidden = panel.getAttribute("data-desk-panel") !== next;
  });
}
function syncDeskJumpOffset() {
  const header = document.querySelector(".site-nav");
  if (!header) return;
  document.documentElement.style.setProperty("--site-nav-offset", `${Math.ceil(header.getBoundingClientRect().bottom + 1)}px`);
}
function deskScrollOffset() {
  const header = document.querySelector(".site-nav");
  const tabs = document.querySelector(".desk-tabs");
  const headerH = header ? header.getBoundingClientRect().height : 70;
  const tabsH = tabs ? tabs.getBoundingClientRect().height : 0;
  return headerH + tabsH + 12;
}
function revealDeskSection(id) {
  const key = String(id || "").replace(/^#/, "");
  if (!key) return false;
  const el = document.getElementById(key);
  if (!el) return false;
  const panel = el.closest("[data-desk-panel]");
  if (panel) setDeskTab(panel.getAttribute("data-desk-panel"));
  const folds = [];
  if (el instanceof HTMLDetailsElement) folds.push(el);
  el.querySelectorAll(":scope > details[data-desk-fold], details.desk-box[data-desk-fold], :scope > details[data-hub-fold], details.desk-box[data-hub-fold]").forEach((fold) => {
    if (!folds.includes(fold)) folds.push(fold);
  });
  for (const fold of folds) {
    const foldId = fold.getAttribute("data-hub-fold") || fold.getAttribute("data-desk-fold") || fold.id;
    if (foldId && foldId !== key && fold.id !== key) continue;
    if (!fold.open) {
      fold.open = true;
      if (fold.hasAttribute("data-hub-fold") && foldId) state.hubFolds = { ...(state.hubFolds || {}), [foldId]: true };
      else if (foldId) state.deskFolds = { ...(state.deskFolds || {}), [foldId]: true };
    }
  }
  const top = el.getBoundingClientRect().top + window.scrollY - deskScrollOffset();
  window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  return true;
}
function fixtureDeskStatus(f) {
  if (f.status === "played" && f.byeAwarded) return `${f.homeLegs}–${f.awayLegs} bye`;
  if (f.status === "played") return `${f.homeLegs}–${f.awayLegs}`;
  if (f.status === "submitted") return "awaiting admin";
  if (f.status === "pending_verify") return "awaiting opponent";
  return f.scheduleStatus || "scheduled";
}
function fixturesGroupedByLeague(fixtures, leagues) {
  const groups = new Map();
  for (const l of leagues || []) {
    groups.set(Number(l.id), { league: l, fixtures: [] });
  }
  for (const f of fixtures || []) {
    const id = Number(f.leagueId);
    if (!groups.has(id)) groups.set(id, { league: { id, title: f.leagueName, name: f.leagueName }, fixtures: [] });
    groups.get(id).fixtures.push(f);
  }
  return [...groups.values()]
    .filter((g) => g.fixtures.length)
    .map((g) => {
      g.fixtures.sort((a, b) => Number(a.season || 1) - Number(b.season || 1) || Number(a.week || 0) - Number(b.week || 0) || Number(a.id) - Number(b.id));
      return g;
    });
}
function deskFold({ id, title, meta, body }) {
  return `<details class="structure-fold" data-desk-fold="${esc(id)}"${deskFoldOpen(id) ? " open" : ""}>
    <summary>
      <span class="structure-fold-copy">
        <span class="structure-fold-title">${title}</span>
        ${meta ? `<span class="structure-fold-meta">${meta}</span>` : ""}
      </span>
    </summary>
    <div class="structure-fold-body desk-fold-body">${body}</div>
  </details>`;
}
function manageFixturePlayerOptions(players, selectedId) {
  const selected = selectedId == null || selectedId === "" ? "bye" : String(selectedId);
  const bye = `<option value="bye"${selected === "bye" ? " selected" : ""}>Bye</option>`;
  const rest = (players || [])
    .map((p) => `<option value="${p.id}"${String(p.id) === selected ? " selected" : ""}>${esc(p.name)}</option>`)
    .join("");
  return `${bye}${rest}`;
}
function manageFixtureEditForm(f, players) {
  const played = f.status === "played" && !f.byeAwarded;
  return `<form class="manage-fixture-edit" data-form="EDITFIXTURE" data-id="${f.id}">
      <label>Week<input name="week" type="number" min="1" required value="${esc(f.week || 1)}"></label>
      <label>Week starts<input name="weekStart" type="date" required value="${esc(String(f.weekStart || f.date || "").slice(0, 10))}"></label>
      <label>Match date<input name="date" type="date" value="${esc(String(f.date || "").slice(0, 10))}"></label>
      <label>Time<input name="time" type="time" value="${esc(f.time || "")}"></label>
      <label>Home<select name="homeId" required>${manageFixturePlayerOptions(players, f.homeId)}</select></label>
      <label>Away<select name="awayId" required>${manageFixturePlayerOptions(players, f.awayId)}</select></label>
      ${
        played
          ? `<label>Home legs<input name="homeLegs" inputmode="numeric" value="${esc(f.homeLegs ?? "")}"></label>
             <label>Away legs<input name="awayLegs" inputmode="numeric" value="${esc(f.awayLegs ?? "")}"></label>`
          : ""
      }
      <div class="manage-fixture-edit-actions">
        <button class="btn-gold" type="submit">SAVE</button>
        <button class="btn-ghost" type="button" data-act="edit-fixture" data-id="${f.id}">CLOSE</button>
      </div>
    </form>
    ${
      played
        ? `<p class="manage-fixture-edit-note">Saving keeps this result. Change the legs here if the score should change. Remove deletes the match.</p>`
        : f.byeAwarded
          ? `<p class="manage-fixture-edit-note">This 5–0 is the default bye win. It is added when the next week is released. Choose a player for the open spot and save to turn it back into a match.</p>`
          : `<p class="manage-fixture-edit-note">Choose Bye on one side to give that player the week off. The 5–0 win is added when the next week is released. Filling that spot before then turns it into a match. Filling it after the 5–0 is on the table gives the new player that win or loss. Week starts is the Sunday the fixture is released.</p>`
    }`;
}
function manageFixturesDesk(d, allLeagueOptions) {
  const groups = fixturesGroupedByLeague(d.fixtures, d.allLeagues || d.leagues);
  const openIds = new Set((state.manageLeagueOpenIds || []).map(Number));
  const editingId = Number(state.editingFixtureId) || 0;
  const folds = groups.length
    ? groups
        .map((g) => {
          const title = g.league.title || g.league.name || "League";
          const players = (d.users || []).filter((p) => userLeagueIds(p).includes(Number(g.league.id)));
          const rows = g.fixtures
            .map((f) => {
              const open = editingId === Number(f.id);
              return `<div class="structure-div-row manage-fixture-row">
                  <div class="manage-fixture-main">
                    <span>S${esc(f.season || 1)} W${esc(f.week)} · ${esc(f.homeName)} vs ${esc(f.awayName)} · ${esc(fixtureDeskStatus(f))}${f.scheduleAcceptRequired === false ? " · skip accept" : ""}${f.released === false ? " · unreleased" : ""}${f.resubmitRequested ? " · resubmit requested" : ""}</span>
                    <div class="flex flex-wrap items-center gap-2">
                      ${fixtureChatIcon(f)}
                      <button type="button" class="btn-ghost" data-act="edit-fixture" data-id="${f.id}">${open ? "CLOSE" : "EDIT"}</button>
                      ${
                        f.status !== "played"
                          ? `<form data-form="SKIPACCEPT" data-id="${f.id}"><input type="hidden" name="skipVisitorAccept" value="${f.scheduleAcceptRequired === false ? "0" : "1"}"><button class="btn-ghost">${f.scheduleAcceptRequired === false ? "REQUIRE ACCEPT" : "SKIP ACCEPT (THIS MATCH)"}</button></form>`
                          : ""
                      }
                      <form data-form="DELETEFIXTURE" data-id="${f.id}"><button class="btn-ghost">REMOVE</button></form>
                    </div>
                  </div>
                  ${open ? manageFixtureEditForm(f, players) : ""}
                </div>`;
            })
            .join("");
          return `<details class="structure-fold" data-manage-league-id="${g.league.id}"${openIds.has(Number(g.league.id)) ? " open" : ""}>
            <summary>
              <span class="structure-fold-copy">
                <span class="structure-fold-title">${esc(title)}</span>
                <span class="structure-fold-meta">${g.fixtures.length} match${g.fixtures.length === 1 ? "" : "es"}</span>
              </span>
            </summary>
            <div class="structure-fold-body">${rows}</div>
          </details>`;
        })
        .join("")
    : `<p class="text-sm text-muted">No fixtures yet.</p>`;
  return deskFold({
    id: "manage-fixtures",
    title: "Manage fixtures",
    meta: `${d.fixtures.length} match${d.fixtures.length === 1 ? "" : "es"}`,
    body: `<p class="text-sm text-muted">Open a league, then edit or remove a match. Played matches can be edited or removed. The score stays unless you change the legs. Clear a whole league (optionally one season) before generating a new season — only one season per league is allowed.</p>
      <form class="mt-3 grid gap-3 md:grid-cols-3" data-form="CLEARLEAGUE">
        <select name="leagueId" required><option value="">League</option>${allLeagueOptions}</select>
        <input name="season" type="number" min="1" placeholder="Season (blank = all)">
        <button class="btn-ghost">CLEAR FIXTURES</button>
      </form>
      <div class="structure-folds">${folds}</div>`,
  });
}
function fixtureNoticeEditor(f) {
  const live = fixtureNoticeText(f);
  return `<form class="fixture-notice-form" data-form="FIXTURENOTICE" data-id="${f.id}">
      <label>Notice for the players
        <textarea name="text" maxlength="400" rows="3" placeholder="Overdue, extension granted, or anything else they should know">${esc(live)}</textarea>
      </label>
      <div class="manage-fixture-edit-actions">
        <button class="btn-gold" type="submit">SAVE NOTICE</button>
        <button class="btn-ghost" type="button" data-act="notice-fixture" data-id="${f.id}">CLOSE</button>
      </div>
      <p class="manage-fixture-edit-note">Players see this on the fixture, on My Matches, and on the Player Hub. Clear the box and save to remove it.</p>
    </form>`;
}
function fixtureNoticesDesk(d) {
  const groups = fixturesGroupedByLeague(d.fixtures, d.leagues);
  const openIds = new Set((state.noticeLeagueOpenIds || []).map(Number));
  const editingId = Number(state.noticeFixtureId) || 0;
  const liveCount = (d.fixtures || []).filter((f) => fixtureNoticeText(f)).length;
  const folds = groups.length
    ? groups
        .map((g) => {
          const title = g.league.title || g.league.name || "League";
          const rows = g.fixtures
            .map((f) => {
              const open = editingId === Number(f.id);
              const live = fixtureNoticeText(f);
              return `<div class="structure-div-row manage-fixture-row">
                  <div class="manage-fixture-main">
                    <span>S${esc(f.season || 1)} W${esc(f.week)} · ${esc(f.homeName)} vs ${esc(f.awayName)} · ${esc(fixtureDeskStatus(f))}${live ? " · notice on" : ""}</span>
                    <button type="button" class="btn-ghost" data-act="notice-fixture" data-id="${f.id}">${open ? "CLOSE" : live ? "EDIT NOTICE" : "ADD NOTICE"}</button>
                  </div>
                  ${live && !open ? `<p class="fixture-notice-live">${esc(live)}</p>` : ""}
                  ${open ? fixtureNoticeEditor(f) : ""}
                </div>`;
            })
            .join("");
          return `<details class="structure-fold" data-notice-league-id="${g.league.id}"${openIds.has(Number(g.league.id)) ? " open" : ""}>
            <summary>
              <span class="structure-fold-copy">
                <span class="structure-fold-title">${esc(title)}</span>
                <span class="structure-fold-meta">${g.fixtures.length} match${g.fixtures.length === 1 ? "" : "es"}</span>
              </span>
            </summary>
            <div class="structure-fold-body">${rows}</div>
          </details>`;
        })
        .join("")
    : `<p class="text-sm text-muted">No fixtures yet. Add a match, then attach a notice here.</p>`;
  return deskFold({
    id: "fixture-notices",
    title: "Fixture notices",
    meta: liveCount ? `${liveCount} live` : "none live",
    body: `<p class="text-sm text-muted">Owners, Head Admins, and Division Admins can leave a note on a match. Use it when a fixture is overdue, an extension has been given, or the players should know anything else. It shows on that fixture for the players and on the division fixtures list.</p>
      <div class="structure-folds">${folds}</div>`,
  });
}
function overwriteStatsDesk(d) {
  const leagues = d.allLeagues || d.leagues || [];
  const leagueId = Number(state.overrideLeagueId) || Number(leagues[0]?.id) || 0;
  const inLeague = d.fixtures
    .filter((f) => Number(f.leagueId) === leagueId)
    .slice()
    .sort((a, b) => Number(a.season || 1) - Number(b.season || 1) || Number(a.week || 0) - Number(b.week || 0) || Number(a.id) - Number(b.id));
  const selected = inLeague.find((f) => f.id === Number(state.overrideFixtureId)) || null;
  const leagueSelect = `<select data-act="override-league"><option value="">League</option>${leagues
    .map((l) => `<option value="${l.id}"${Number(l.id) === leagueId ? " selected" : ""}>${esc(l.title || l.name)}</option>`)
    .join("")}</select>`;
  const matchSelect = `<select data-act="override-match"><option value="">Match</option>${inLeague
    .map(
      (f) =>
        `<option value="${f.id}"${selected && f.id === selected.id ? " selected" : ""}>S${esc(f.season || 1)} W${esc(f.week)} · ${esc(f.homeName)} vs ${esc(f.awayName)} · ${esc(fixtureDeskStatus(f))}</option>`
    )
    .join("")}</select>`;
  const form = selected
    ? statsDesk([selected], selected.id, {
        formKind: "OVERRIDE",
        buttonLabel: "SAVE STATS",
        emptyText: "Choose a match.",
        hidePicker: true,
        actions: (f) => `<div class="mt-2 flex gap-2">
            <form data-form="CLEARRESULT" data-id="${f.id}"><button class="btn-ghost">CLEAR RESULT</button></form>
            ${d.isOwner ? `<form data-form="DELETEFIXTURE" data-id="${f.id}"><button class="btn-ghost">DELETE MATCH</button></form>` : ""}
          </div>`,
      })
    : `<p class="mt-3 text-sm text-muted">${inLeague.length ? "Choose a match to edit stats." : "No fixtures in that league yet."}</p>`;
  return deskFold({
    id: "overwrite-stats",
    title: d.isOwner ? "Overwrite match stats" : "Override another admin",
    meta: `${d.fixtures.length} match${d.fixtures.length === 1 ? "" : "es"}`,
    body: `<p class="text-sm text-muted">${
      d.isOwner
        ? "Choose a league, then a match. Tables update as soon as you save. Owners can do this without a screenshot."
        : "Choose a league, then a match. Head Admins can correct or clear a result another admin already confirmed. Tables update as soon as you save."
    }</p>
      <div class="mt-3 grid gap-3 md:grid-cols-2 desk-fold-selects">
        ${leagueSelect}
        ${matchSelect}
      </div>
      ${form}`,
  });
}
async function pageAdmin() {
  const d = await api("/api/admin/overview");
  let activity = null;
  if (d.isOwner) {
    try {
      activity = await api("/api/admin/activity");
    } catch {
      activity = false;
    }
  }
  const everyone = d.users;
  const registered = everyone;
  const leaguesById = Object.fromEntries((d.allLeagues || d.leagues).map((l) => [l.id, l]));
  const playerOption = (p) => {
    const names = userLeagueIds(p)
      .map((id) => leaguesById[id]?.title || leaguesById[id]?.name)
      .filter(Boolean);
    const where = names.length ? names.join(" · ") : "Unplaced";
    const choiceLabel =
      p.regionalChoice === "international" || p.regionalChoice === "world"
        ? " · International"
        : p.regionalChoice === "americas"
          ? " · Americas"
          : "";
    const tags = [];
    if (hasRole(p, "owner")) tags.push("Owner");
    if (hasRole(p, "head_admin")) tags.push("Head Admin");
    if (hasRole(p, "admin")) tags.push("Division Admin");
    const tag = tags.length ? ` · ${tags.join(" · ")}` : "";
    return `<option value="${p.id}">${esc(p.name)}${tag}${choiceLabel} · ${esc(where)}</option>`;
  };
  const placeChoices = unplacedPlaceChoices(everyone);
  const placeNameCounts = new Map();
  for (const p of placeChoices) {
    const key = String(p.name || "").trim().toLowerCase();
    placeNameCounts.set(key, (placeNameCounts.get(key) || 0) + 1);
  }
  const placePlayerOption = (p) => {
    const tags = [];
    if (hasRole(p, "owner")) tags.push("Owner");
    if (hasRole(p, "head_admin")) tags.push("Head Admin");
    if (hasRole(p, "admin")) tags.push("Division Admin");
    const nameKey = String(p.name || "").trim().toLowerCase();
    const crowded = (placeNameCounts.get(nameKey) || 0) > 1;
    return `<option value="${p.id}">${esc(placePlayerOptionLabel(p, { duplicateName: crowded, roles: tags }))}</option>`;
  };
  const pending = d.applications;
  const review = d.fixtures.filter((f) => f.needsConfirm);
  const selectedReview = review.find((f) => f.id === Number(state.selectedResultId)) || review[0];
  if (selectedReview && selectedReview.hasBothScreenshots && !hasNumericExtracted(selectedReview.extractedStats)) {
    state._pendingScanId = selectedReview.id;
  }
  const deskLeagues = d.canOverride ? d.allLeagues || d.leagues : d.leagues;
  const spotCards = divisionSpotCards(d.openSeats, deskLeagues, everyone);
  const leagueOptions = deskLeagues.map((l) => `<option value="${l.id}">${esc(l.title || l.name)}</option>`).join("");
  const allLeagueOptions = (d.allLeagues || d.leagues).map((l) => `<option value="${l.id}">${esc(l.title || l.name)}</option>`).join("");
  const structureRegionals = d.isOwner ? d.structure?.regionals || [] : [];
  const structurePanel = d.isOwner
    ? collapsiblePanel({
        id: "regions",
        title: "Regions, leagues &amp; divisions",
        extra: "mt-6",
        meta: `${structureRegionals.length} region${structureRegionals.length === 1 ? "" : "s"}`,
        body: structureDeskHtml(structureRegionals, state.structureOpenIds, state.structureAddOpen, state.editingDivisionId),
      })
    : "";
  const ownersPanel = d.isOwner
    ? collapsiblePanel({
        id: "owners",
        title: `Owners (${d.ownerSlots.used}/${d.ownerSlots.max})`,
        extra: "mt-6",
        body: `<p class="mt-1 text-sm text-muted">Only these ${d.ownerSlots.max} people can assign Head Admins and Division Admins.</p>
        <div class="mt-3 space-y-2">${d.owners
          .map(
            (o) =>
              `<div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-2 text-sm">
                <span>${esc(o.name)} · ${esc(o.email)}${o.id === d.me.id ? " · you" : ""}</span>
                ${o.id === d.me.id ? "" : `<form data-form="REVOKE" data-id="${o.id}" data-role="owner"><button class="btn-ghost">REMOVE OWNER</button></form>`}
              </div>`
          )
          .join("")}</div>
        <p class="mt-2 text-xs text-muted">Owners can’t be removed directly. A removal only takes effect after that owner approves the request.</p>
        ${
          d.ownerSlots.used < d.ownerSlots.max
            ? `<form class="mt-4 grid gap-3 md:grid-cols-2" data-form="OWNER">
                <select name="userId" required><option value="">Registered player</option>${registered.filter((p) => !hasRole(p, "owner")).map((p) => `<option value="${p.id}">${esc(p.name)} · ${esc(p.email)}</option>`).join("")}</select>
                <button class="btn-gold">MAKE OWNER</button>
              </form>`
            : `<p class="mt-3 text-sm text-muted">All three owner slots are filled.</p>`
        }`,
      })
    : "";
  const ownerSection = d.isOwner
    ? `${collapsiblePanel({
        id: "head-admins",
        title: "Head Admins",
        extra: "mt-4",
        meta: `${(d.headAdmins || []).length} assigned`,
        body: `<p class="mt-1 text-sm text-muted">Head Admins can override a confirmed result entered by another admin. They can also hold a Division Admin post at the same time. Only owners can add or remove Head Admins.</p>
        <div class="mt-3 space-y-2">${
          (d.headAdmins || []).length
            ? d.headAdmins
                .map(
                  (a) =>
                    `<form class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-2 text-sm" data-form="REVOKE" data-id="${a.id}" data-role="head_admin">
                      <span>${esc(a.name)}${hasRole(a, "admin") ? ` · also Division Admin${(a.adminLeagueTitles || []).length ? ` (${esc(a.adminLeagueTitles.join(", "))})` : ""}` : ""}</span>
                      <button class="btn-ghost">REMOVE HEAD ADMIN</button>
                    </form>`
                )
                .join("")
            : `<p class="text-sm text-muted">None assigned yet.</p>`
        }</div>
        <form class="mt-4 grid gap-3 md:grid-cols-2" data-form="HEADADMIN">
          <select name="userId" required><option value="">Registered player</option>${registered.filter((p) => !hasRole(p, "head_admin") && !hasRole(p, "owner")).map((p) => `<option value="${p.id}">${esc(p.name)}${hasRole(p, "admin") ? " · Division Admin" : ""}</option>`).join("")}</select>
          <button class="btn-gold">MAKE HEAD ADMIN</button>
        </form>`,
      })}
      ${collapsiblePanel({
        id: "division-admins",
        title: "Division Admins",
        extra: "mt-4",
        meta: `${d.leagueAdmins.length} assigned`,
        body: `<p class="mt-1 text-sm text-muted">Each division lists this person as The Admin for player issues. Head Admins can also be assigned here.</p>
        <div class="mt-3 space-y-2">${
          d.leagueAdmins.length
            ? d.leagueAdmins
                .map(
                  (a) =>
                    `<form class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-2 text-sm" data-form="REVOKE" data-id="${a.id}" data-role="admin" data-league="${a.adminLeagueId || ""}">
                      <span>${esc(a.name)}${hasRole(a, "owner") ? " · Owner" : ""}${hasRole(a, "head_admin") ? " · Head Admin" : ""} · ${esc(a.adminLeagueTitle || "Unassigned")}</span>
                      <button class="btn-ghost">REMOVE ADMIN</button>
                    </form>`
                )
                .join("")
            : `<p class="text-sm text-muted">None assigned yet.</p>`
        }</div>
        <form class="mt-4 grid gap-3 md:grid-cols-3" data-form="ASSIGN">
          <select name="userId" required><option value="">Registered player</option>${registered.map((p) => `<option value="${p.id}">${esc(p.name)}${hasRole(p, "head_admin") ? " · Head Admin" : ""}${hasRole(p, "admin") ? " · Division Admin" : ""}</option>`).join("")}</select>
          <select name="leagueId" required><option value="">League</option>${allLeagueOptions}</select>
          <button class="btn-gold">ASSIGN ADMIN</button>
        </form>`,
      })}`
    : "";
  const approvalCard = (a) => {
    const label =
      a.kind === "remove_owner"
        ? `Remove <b>${esc(a.targetName)}</b> as an owner`
        : `Remove <b>${esc(a.targetName)}</b> as Division Admin${a.leagueTitle ? ` of ${esc(a.leagueTitle)}` : ""}`;
    const sub =
      a.kind === "remove_owner"
        ? a.canApprove
          ? "Approve to step down as an owner, or reject to stay."
          : `Waiting for ${esc(a.targetName)} to approve their own removal.`
        : a.canApprove
          ? `Requested by ${esc(a.requestedByName)}.`
          : "Requested by you. Waiting for an owner to approve.";
    return `<div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-3 text-sm">
      <div><div>${label}</div><div class="mt-0.5 text-xs text-muted">${sub}</div></div>
      <div class="flex gap-2">
        ${a.canApprove ? `<form data-form="APPROVE" data-id="${a.id}"><button class="btn-gold">APPROVE</button></form>` : ""}
        <form data-form="REJECT" data-id="${a.id}"><button class="btn-ghost">${a.canApprove ? "REJECT" : "CANCEL"}</button></form>
      </div>
    </div>`;
  };
  const approvalsSection =
    d.approvals && d.approvals.length
      ? panel(
          `<h2 class="text-lg font-bold">Pending approvals</h2>
        <p class="mt-1 text-sm text-muted">Sensitive removals wait here until the right person approves them.</p>
        <div class="mt-3">${d.approvals.map(approvalCard).join("")}</div>`,
          "mt-6",
          "pending-approvals"
        )
      : "";
  const headAdminSection =
    d.isHeadAdmin && !d.isOwner
      ? collapsiblePanel({
          id: "division-admins",
          title: "Division Admins",
          extra: "mt-6",
          meta: `${d.leagueAdmins.length} assigned`,
          body: `<p class="mt-1 text-sm text-muted">You can request the removal of a Division Admin — an owner must approve it before it takes effect. Only owners can assign Division Admins or manage Head Admins.</p>
        <div class="mt-3 space-y-2">${
          d.leagueAdmins.length
            ? d.leagueAdmins
                .map(
                  (a) =>
                    `<form class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-2 text-sm" data-form="REVOKE" data-id="${a.id}" data-role="admin" data-league="${a.adminLeagueId || ""}">
                      <span>${esc(a.name)}${hasRole(a, "owner") ? " · Owner" : ""}${hasRole(a, "head_admin") ? " · Head Admin" : ""} · ${esc(a.adminLeagueTitle || "Unassigned")}</span>
                      <button class="btn-ghost">REQUEST REMOVAL</button>
                    </form>`
                )
                .join("")
            : `<p class="text-sm text-muted">None assigned yet.</p>`
        }</div>`,
        })
      : "";
  const publishedCount = (state.announcements || []).length;
  const announcementPanel = collapsiblePanel({
    id: "post-announcement",
    title: "Post announcement",
    extra: "mt-6",
    meta: d.isOwner || d.isHeadAdmin ? `${publishedCount} published` : "",
    body: `<p class="mt-1 text-sm text-muted">Owners, Head Admins, and Division Admins can publish. Only owners and Head Admins can delete. Use the buttons to center, indent, add paragraphs, or drop in emojis.</p>
        <form class="mt-3 space-y-3" data-form="NEWS">
          <input name="title" placeholder="Title" required>
          ${newsComposeTools()}
          <textarea name="body" rows="8" class="news-body-input" placeholder="Write the announcement…" required></textarea>
          <div class="news-preview-wrap">
            <p class="news-preview-label">Preview</p>
            <div class="news-body news-preview" data-news-preview><p class="text-muted">Your formatted announcement will appear here.</p></div>
          </div>
          <button class="btn-gold">PUBLISH</button>
        </form>
        ${
          d.isOwner || d.isHeadAdmin
            ? `<div class="mt-6 space-y-3"><h3 class="text-sm font-bold tracking-widest uppercase text-muted">Published</h3>${
                publishedCount
                  ? (state.announcements || []).map((item) => newsCard(item, { canDelete: true, compact: true })).join("")
                  : `<p class="text-sm text-muted">No announcements yet.</p>`
              }</div>`
            : ""
        }`,
  });
  const pendingSignupsPanel = collapsiblePanel({
    id: "pending-signups",
    title: "Reserve Players",
    extra: "mt-6",
    meta: pending.length ? `${pending.length} waiting` : "none",
    body: pending.length
      ? pending
          .map(
            (a) =>
              `<div class="split-row border-b border-white/10 py-2 text-sm"><span class="min-w-0 break-words">${esc(a.name)}${a.nickname ? ` “${esc(a.nickname)}”` : ""} · 3DA ${a.avg} · ${esc(a.regionalChoice || a.status)}${a.placedLeagues?.length ? ` · already in ${esc(a.placedLeagues.join(" · "))}` : ""}</span><span class="text-muted">${esc(a.dartcounterName || "")}</span></div>`
          )
          .join("")
      : `<p class="mt-3 text-muted">None yet.</p>`,
  });
  return layout(
    `<div class="mx-auto max-w-7xl px-4 py-10">
      <h1 class="page-title font-extrabold">${d.isOwner ? "Owner desk" : [d.isHeadAdmin ? "Head Admin" : "", hasRole(d.me, "admin") ? "Division Admin" : ""].filter(Boolean).join(" · ") || "Division Admin"}</h1>
      <p class="mt-2 text-muted">${
        d.isOwner
          ? "You control every division, even when you are also a Division Admin. Promote owners (max 3), add or remove regions and divisions, assign staff, generate seasons, and run the league."
          : d.isHeadAdmin
            ? "Approve player-verified match stats, generate fixtures, and override another admin’s confirmed result when needed."
            : `Confirm results for ${esc(d.leagues[0]?.title || "your league")}.`
      }</p>
      <p class="mt-3"><a href="/tournaments" class="text-sm font-bold tracking-widest gold">TOURNAMENTS →</a></p>
      <p class="mt-2 text-sm text-muted">Open a tab for matches, players, staff, or league tools.</p>
      ${state.error ? `<p class="mt-3 text-sm text-red-400">${esc(state.error)}</p>` : ""}
      ${state.notice ? `<p class="mt-3 gold">${esc(state.notice)}</p>` : ""}
      ${approvalsSection}
      ${deskTabs(d, { pending, review })}
      ${mainChatPanel()}
      ${divisionChatPanel()}
      ${deskTabPanel(
        "matches",
        `
      <div class="mt-6 grid gap-4 md:grid-cols-4" id="desk-stats">
        ${[
          [d.stats.activePlayers, "PLAYERS", "place-player"],
          [pending.length, "RESERVE PLAYERS", "pending-signups"],
          [review.length, "TO CONFIRM", "approve-stats"],
          [d.fixtures.filter((f) => f.status === "scheduled").length, "OPEN FIXTURES", "fixtures"],
        ]
          .map(
            ([v, l, jump]) =>
              `<a href="#${jump}" class="desk-stat-link" data-desk-jump="${jump}">${panel(`<div class="text-center"><div class="text-3xl font-extrabold gold">${v}</div><div class="mt-1 text-xs tracking-widest text-muted">${l}</div></div>`)}</a>`
          )
          .join("")}
      </div>
      ${collapsiblePanel({
        id: "approve-stats",
        title: "Approve match stats",
        extra: "mt-6",
        meta: review.length ? `${review.length} waiting` : "none waiting",
        startOpen: review.length > 0,
        body: `<p class="mt-1 text-sm text-muted">Pick a match after both players have agreed the numbers. Screenshots are on the left. Check them, then save. Stats only hit the league table, 180s, and averages after you approve.</p>
        ${statsDesk(review, state.selectedResultId, {
          formKind: "CONFIRM",
          buttonLabel: "APPROVE & SAVE TO TABLE",
          emptyText: "No player-verified results waiting.",
          actions: (f) => `<form class="mt-3 space-y-2" data-form="DECLINESTATS" data-id="${f.id}">
            <input name="note" maxlength="400" placeholder="Optional note for the players">
            <button class="btn-ghost w-full">DECLINE & REQUEST RESUBMIT</button>
          </form>`,
        })}`,
      })}
      ${collapsiblePanel({
        id: "fixtures",
        title: "Fixtures",
        extra: "mt-4",
        body: `<p class="mt-1 text-sm text-muted">${
          (state.fixtureBuilder?.mode || "season") === "individual"
            ? "Create one match between two players already placed in the chosen division. Choose Bye on one side to give a player that week off."
            : "Builds a round-robin so every player in the division meets every other player. Odd numbers get a bye that week. Weeks are seven days apart. Players only see each week from 12:00am GMT on that week's Sunday. Existing pairings for that season are skipped unless you replace unplayed matches."
        }</p>
        ${(() => {
          const fb = state.fixtureBuilder || { mode: "season", leagueId: "" };
          const mode = fb.mode === "individual" ? "individual" : "season";
          const leagueId = String(fb.leagueId || "");
          const today = new Date().toISOString().slice(0, 10);
          const divisionPlayers = leagueId
            ? everyone.filter((p) => userLeagueIds(p).includes(Number(leagueId)) && !isInjuredIn(p, leagueId))
            : [];
          const sittingOut = leagueId ? everyone.filter((p) => isInjuredIn(p, leagueId)) : [];
          const sittingNote = sittingOut.length
            ? `<p class="text-sm text-muted md:col-span-2">Injured list, kept in the division and left out of new fixtures: ${sittingOut.map((p) => esc(p.nickname || p.name)).join(", ")}.</p>`
            : "";
          const pick = (p, selectedId) => playerOption(p).replace("<option ", `<option ${String(p.id) === String(selectedId) ? "selected " : ""}`);
          const leagueSelect = `<select name="leagueId" data-act="fixture-league" required><option value="">Division</option>${deskLeagues
            .map((l) => `<option value="${l.id}"${String(l.id) === leagueId ? " selected" : ""}>${esc(l.title || l.name)}</option>`)
            .join("")}</select>`;
          const modeSelect = `<select name="mode" data-act="fixture-mode" required>
            <option value="season"${mode === "season" ? " selected" : ""}>Season</option>
            <option value="individual"${mode === "individual" ? " selected" : ""}>Individual fixture</option>
          </select>`;
          let extra = "";
          if (mode === "season") {
            extra = `
              <input name="season" type="number" min="1" value="${esc(fb.season || "1")}" placeholder="Season">
              <input name="startDate" type="date" value="${esc(fb.startDate || today)}">
              <label class="check-row"><input type="checkbox" name="doubleRound" value="1"${fb.doubleRound ? " checked" : ""}> Home and away (double round-robin)</label>
              <label class="check-row"><input type="checkbox" name="replaceScheduled" value="1"${fb.replaceScheduled ? " checked" : ""}> Replace unplayed fixtures this season</label>
            `;
          } else if (leagueId) {
            const byeOption = (selectedId) => `<option value="bye"${String(selectedId) === "bye" ? " selected" : ""}>Bye</option>`;
            extra = `
              <select name="homeId" required><option value="">Home player</option>${byeOption(fb.homeId)}${divisionPlayers.map((p) => pick(p, fb.homeId)).join("")}</select>
              <select name="awayId" required><option value="">Away player</option>${byeOption(fb.awayId)}${divisionPlayers.map((p) => pick(p, fb.awayId)).join("")}</select>
              <input name="week" value="${esc(fb.week || "1")}" placeholder="Week">
              <input name="date" type="date" value="${esc(fb.date || "")}">
              <input name="season" type="hidden" value="${esc(fb.season || "1")}">
              <label class="check-row md:col-span-2"><input type="checkbox" name="skipVisitorAccept" value="1"${fb.skipVisitorAccept ? " checked" : ""}> Skip visitor accept for this match only (the result can be submitted without ACCEPT TIME)</label>
              <p class="text-sm text-muted md:col-span-2">Choose Bye on one side to give that player a week off.</p>
              ${divisionPlayers.length < 1 ? `<p class="text-sm text-muted md:col-span-2">Place at least one player in this division first.</p>` : ""}
            `;
          } else {
            extra = `<p class="text-sm text-muted md:col-span-2">Choose a division to pick the two players.</p>`;
          }
          return `<form class="mt-3 grid gap-3 md:grid-cols-2" data-form="FIXTURES">
            ${modeSelect}
            ${leagueSelect}
            ${extra}
            ${sittingNote}
            <button class="btn-gold md:col-span-2"${mode === "individual" && (!leagueId || divisionPlayers.length < 1) ? " disabled" : ""}>${mode === "individual" ? "ADD FIXTURE" : "GENERATE FIXTURES"}</button>
          </form>`;
        })()}`,
      })}
      ${panel(fixtureNoticesDesk(d), "mt-4", "fixture-notices")}
      ${d.isOwner ? panel(manageFixturesDesk(d, allLeagueOptions), "mt-4", "manage-fixtures") : ""}
      ${d.canOverride ? panel(overwriteStatsDesk(d), "mt-4", "overwrite-stats") : ""}
        `
      )}
      ${deskTabPanel(
        "players",
        `
      ${pendingSignupsPanel}
      ${collapsiblePanel({
        id: "league-requests",
        title: "League change requests",
        extra: "mt-6",
        meta: (d.leagueRequests || []).length ? `${d.leagueRequests.length} waiting` : "none waiting",
        startOpen: (d.leagueRequests || []).length > 0,
        body: `<p class="mt-1 text-sm text-muted">Players can ask from Player profile to withdraw, or to go on the injured list. Injured list keeps them in the division and opens a vacancy for their fixtures. Every admin and owner is emailed. The player's name and email stay here until an owner or Head Admin confirms or dismisses the request.</p>
        ${
          (d.leagueRequests || []).length
            ? `<div class="mt-3 space-y-3">${d.leagueRequests
                .map((r) => {
                  const join = r.kind === "join";
                  const injury = r.kind === "injury";
                  const dropAll = !join && (r.scope === "all" || r.leagueId == null);
                  const phrase = join
                    ? `join ${esc(r.regionalName)}`
                    : injury
                      ? `injured list · ${esc(r.leagueTitle || "all leagues")}`
                      : `withdraw from ${esc(r.leagueTitle || "all leagues")}`;
                  const doneLabel = injury
                    ? dropAll
                      ? "INJURED LIST — ALL LEAGUES"
                      : "PLACE ON INJURED LIST"
                    : dropAll
                      ? "DROP FROM ALL LEAGUES"
                      : "DROP FROM LEAGUE";
                  const waiting = injury
                    ? `An owner or head admin can place them on the injured list${dropAll ? " for all leagues" : ""}. They stay in the division, and their fixtures become a vacancy.`
                    : `An owner or head admin can drop them from ${dropAll ? "all leagues" : "this league"}.`;
                  const when = r.createdAt ? fmtInstant(r.createdAt) : "";
                  return `<div class="border-b border-white/10 py-3 text-sm">
                    <div class="font-semibold">${esc(r.playerName)}${r.playerEmail ? ` · ${esc(r.playerEmail)}` : ""}</div>
                    <div class="mt-1">${phrase}${r.playerAvg ? ` · 3DA ${esc(r.playerAvg)}` : ""}${when ? ` · ${esc(when)}` : ""}</div>
                    ${r.note ? `<p class="mt-1 text-muted">${esc(r.note)}</p>` : ""}
                    <div class="mt-2 flex flex-wrap gap-2">
                      ${
                        join
                          ? `<p class="text-xs text-muted">Place them in ${esc(r.regionalName)} with Place a player. This row clears when they are placed.</p>`
                          : d.canOverride
                            ? `<form data-form="LEAGUERESOLVE"><input type="hidden" name="id" value="${r.id}"><input type="hidden" name="action" value="done"><button class="btn-gold">${doneLabel}</button></form>`
                            : `<p class="text-xs text-muted">${waiting}</p>`
                      }
                      ${
                        d.canOverride
                          ? `<form data-form="LEAGUERESOLVE"><input type="hidden" name="id" value="${r.id}"><input type="hidden" name="action" value="dismiss"><button class="btn-ghost">DISMISS</button></form>`
                          : ""
                      }
                    </div>
                  </div>`;
                })
                .join("")}</div>`
            : `<p class="mt-3 text-muted">None waiting. When a player asks to withdraw or join the injured list, their name and email show up here.</p>`
        }`,
      })}
      ${collapsiblePanel({
        id: "place-player",
        title: "Place a player",
        extra: "mt-4",
        meta: placeChoices.length ? `${placeChoices.length} waiting` : "none waiting",
        body: `<p class="mt-1 text-sm text-muted">Only players who are not in a division yet appear here, each once, with their 3DA. Place them in the International League. Injured players are the shaded * rows on the division table. The number below is how many spots still need to be filled. If that division has a spot to fill, this player takes over that spot from week 1. They inherit the wins and losses already on it, including a 5–0 that was added when the next week was released, so games played and wins and losses stay level. A bye that has not been awarded yet becomes their match to play. Average, 180s, and checkout do not move with them. The opponent keeps every stat from a match unless they are replaced too.</p>
        ${
          spotCards.length
            ? `<div class="spot-board">${spotCards
                .map(
                  (row) => `<div class="spot-box${row.openSpots ? " has-open" : ""}">
                    <div class="spot-box-name">${esc(row.shortLabel)}</div>
                    <div class="spot-box-count">${row.openSpots}</div>
                    <div class="spot-box-label">${esc(openSpotLabel(row.openSpots))}</div>
                    <div class="spot-box-meta">${row.filled} filled${row.injured ? ` · ${row.injured} injured` : ""}</div>
                  </div>`
                )
                .join("")}</div>`
            : ""
        }
        ${
          placeChoices.length
            ? `<form class="mt-3 grid gap-3 md:grid-cols-3" data-form="PLACE">
          <select name="userId" required><option value="">Player</option>${placeChoices.map(placePlayerOption).join("")}</select>
          <select name="leagueId" required><option value="">League</option>${leagueOptions}</select>
          <button class="btn-gold">PLACE</button>
        </form>`
            : `<p class="mt-3 text-sm text-muted">Every registered player is already in a division.</p>`
        }`,
      })}
      ${d.isOwner
        ? collapsiblePanel({
                    id: "owner-override",
                    title: "Owner override",
                    extra: "mt-4",
                    body: `<p class="mt-1 text-sm text-muted">Only owners can add, move, or delete players here. Head Admins can override match stats on the Matches tab. This updates the live league immediately — no screenshot and no GitHub PR.</p>
        <h3 class="mt-5 text-sm font-bold tracking-widest gold">ADD PLAYER</h3>
        <form class="mt-3 grid gap-3 md:grid-cols-2" data-form="ADDPLAYER">
          <input name="name" placeholder="Name" required>
          <input name="email" type="email" placeholder="Email" required>
          <input name="username" placeholder="Username (optional)">
          <input name="password" type="text" placeholder="Temporary password" required>
          <input name="dartcounterName" placeholder="DartCounter name">
          <input name="avg" data-numeric="avg" placeholder="3DA">
          <select name="leagueId"><option value="">Unplaced</option>${allLeagueOptions}</select>
          <button class="btn-gold">ADD PLAYER</button>
        </form>
        <h3 class="mt-6 text-sm font-bold tracking-widest gold">REMOVE FROM LEAGUE</h3>
        <p class="mt-1 text-xs text-muted">Choose one league, or keep “All of their leagues” to unplace them from every division. Unplayed matches become byes for the opponent until another player is placed in that division. A bye becomes a 5–0 win when the next week is released. The player who fills the spot inherits that result, and every other win and loss on the spot back to week 1. A bye that is still open becomes their match. Played results stay on the record until that spot is filled.</p>
        <form class="mt-3 grid gap-3 md:grid-cols-3" data-form="UNPLACE">
          <select name="userId" required><option value="">Player</option>${everyone.filter((p) => userLeagueIds(p).length).map(playerOption).join("")}</select>
          <select name="leagueId"><option value="">All of their leagues</option>${allLeagueOptions}</select>
          <button class="btn-ghost">UNPLACE</button>
        </form>
        <h3 class="mt-6 text-sm font-bold tracking-widest gold">INJURED LIST</h3>
        <p class="mt-1 text-xs text-muted">They stay in the division. This opens a vacancy for their fixtures, the same as an open spot in Place a player. Return them before that vacancy is filled to put them back on those fixtures. A bye becomes a 5–0 for the opponent when the next week is released. Returning the player before the spot is filled puts that match back for them to play. Filling the spot gives the new player the wins and losses already on it, back to week 1.</p>
        <form class="mt-3 grid gap-3 md:grid-cols-3" data-form="INJURE">
          <select name="userId" required><option value="">Player</option>${everyone.filter((p) => userLeagueIds(p).length).map(playerOption).join("")}</select>
          <select name="leagueId"><option value="">All of their leagues</option>${allLeagueOptions}</select>
          <button class="btn-gold">PLACE ON INJURED LIST</button>
        </form>
        ${
          everyone.some((p) => (p.injuredLeagueIds || []).length)
            ? `<div class="mt-3 space-y-2">${everyone
                .filter((p) => (p.injuredLeagueIds || []).length)
                .map(
                  (p) => `<div class="split-row border-b border-white/10 py-2 text-sm">
                    <span class="min-w-0">${esc(p.nickname || p.name)} · ${esc((p.injuredLeagues || []).map((l) => l.title).join(" · ") || "Injured")}</span>
                    <form data-form="CLEARINJURY"><input type="hidden" name="userId" value="${p.id}"><button class="btn-ghost">RETURN</button></form>
                  </div>`
                )
                .join("")}</div>`
            : `<p class="mt-3 text-sm text-muted">No one is on the injured list.</p>`
        }
        <h3 class="mt-6 text-sm font-bold tracking-widest gold">DELETE PLAYER</h3>
        <p class="mt-1 text-xs text-muted">Deletes the account. Unplayed matches become byes for the opponent until another player is placed in that division. A bye becomes a 5–0 win when the next week is released. The player who fills the spot inherits that result, and every other win and loss on the spot back to week 1. A bye that is still open becomes their match. Played results stay on the record until that spot is filled. Owners cannot be deleted here.</p>
        <form class="mt-3 grid gap-3 md:grid-cols-2" data-form="DELETEPLAYER">
          <select name="userId" required><option value="">Player</option>${everyone.filter((p) => !hasRole(p, "owner")).map(playerOption).join("")}</select>
          <button class="btn-ghost">DELETE</button>
        </form>`,
                  })
        : ""
      }
        `
      )}
      ${deskTabPanel(
        "staff",
        `
      ${ownersPanel}
      ${panel(`<h2 class="text-lg font-bold">Contact cards</h2>
        <p class="mt-1 text-sm text-muted">Each staff member has one Contact card. Owners who also run a league show Owner and Admin together. Edit the contact email from the Player Hub. The cards appear on About Us.</p>
        <a href="/dashboard#hub-contact" class="mt-3 inline-block text-sm font-bold tracking-widest gold">EDIT MY CONTACT CARD →</a>`, ownersPanel ? "mt-4" : "mt-6", "contact-cards")}
      ${d.isOwner ? staffActivityPanel(activity) : ""}
      ${ownerSection}
      ${headAdminSection}
        `
      )}
      ${deskTabPanel(
        "league",
        `
      ${structurePanel}
      ${announcementPanel}
      ${collapsiblePanel({
        id: "email-notifications",
        title: "Email notifications",
        extra: "mt-4",
        body: `<p class="mt-1 text-sm text-muted">Players can get an email, a text, or a lock-screen alert when they’re first scheduled, when a match falls within the next week, when their opponent messages them in an arrange chat, when they need to confirm submitted stats or resubmit stats that were incorrect, and about 30 minutes before an agreed kickoff (each in their own local time). Email uses the existing mail setup. Texts need a verified phone number. Lock-screen alerts need the player to tap Enable alerts on this phone. On iPhone they add the site to the Home Screen first. Send yourself a test for each channel.</p>
        <div class="mt-3 flex flex-wrap gap-2">
          <form data-form="TESTEMAIL"><button class="btn-gold">SEND ME A TEST EMAIL</button></form>
          <form data-form="TESTSMS"><button class="btn-gold">SEND ME A TEST TEXT</button></form>
          <form data-form="TESTPUSH"><button class="btn-gold">SEND A TEST ALERT TO THIS PHONE</button></form>
        </div>`,
      })}
        `
      )}
    </div>`,
    { arena: true }
  );
}

function pageFlash() {
  return `${state.error ? `<p class="mt-3 text-sm text-red-400">${esc(state.error)}</p>` : ""}${state.notice ? `<p class="mt-3 gold">${esc(state.notice)}</p>` : ""}`;
}
function tournamentFormatLabel(t) {
  const split = t?.avgSplit ?? 50;
  if (t?.format === "doubles" && t?.partnerMode === "choose") return "Doubles · choose your partner";
  if (t?.format === "doubles" && t?.partnerMode === "even") return "Doubles · even teams";
  if (t?.format === "doubles") return `Doubles · random ${split}+ with ${split}-`;
  if (t?.nameWheel === true) return "Singles · Luck of the Draw";
  return "Singles";
}
function tournamentStatusLabel(status) {
  if (status === "brackets") return "Bracket live";
  if (status === "complete") return "Complete";
  return "Signup open";
}
function tournamentWhen(iso) {
  if (!iso) return "Date to be announced";
  return `${fmtInstant(iso)} ${tzAbbr(iso, BROWSER_TZ)}`.trim();
}
function tournamentMeta(t) {
  const bits = [tournamentFormatLabel(t), tournamentWhen(t.startsAt)];
  if (t.entryLabel && t.entryLabel !== "All players") bits.push(t.entryLabel);
  if (t.poolMode === "avg") bits.push(`Pools split at ${t.avgSplit ?? 50}`);
  if (t.poolMode === "division") bits.push("Division pools");
  if (t.bestOf) bits.push(`Best of ${t.bestOf}`);
  bits.push(t.capacity ? `${t.entryCount} / ${t.capacity} players` : `${t.entryCount} signed up`);
  if (t.joined) bits.push("You're in");
  if (t.championName) bits.push(`Winner: ${t.championName}`);
  return bits;
}
function tournamentLimitSentence(t) {
  if (!t?.leagueIds?.length) return "";
  const who = String(t.entryLabel || "selected divisions").replace(/ only$/, "");
  return ` Only ${who} can enter.`;
}
function tournamentPoolSentence(t) {
  if (t?.poolMode === "avg") {
    const split = t.avgSplit ?? 50;
    return ` Players at or above ${split} are one pool and everyone else is the other. Each pool has its own bracket. Staff can move players between the pools before a result is saved.`;
  }
  if (t?.poolMode === "division") return " Each division pool has its own bracket.";
  return "";
}
function tournamentRules(t) {
  const extra = `${tournamentPoolSentence(t)}${tournamentLimitSentence(t)}`;
  if (t.format !== "doubles" && t.nameWheel === true) {
    return `Singles, Luck of the Draw. Every signed-up name goes on the wheel, and the bracket is drawn at random instead of seeded by average.${extra}`;
  }
  if (t.format === "doubles" && t.partnerMode === "choose") {
    return `Doubles. Sign up, then ask another signed-up player to be your partner. They have to accept. Staff can fill a blank seat for anyone still without a partner. The bracket uses complete teams and is seeded by the team's average.${extra}`;
  }
  if (t.format === "doubles" && t.partnerMode === "even") {
    return `Doubles. Teams pair the highest average with the lowest so the team averages stay as close as possible. If a group has an odd number of players, the middle average sits out. Staff can move players before a result is saved. Your average is saved when you sign up.${extra}`;
  }
  if (t.format === "doubles") {
    const split = t.avgSplit ?? 50;
    const wheel =
      t.nameWheel === false
        ? ""
        : t.poolMode === "division"
          ? " Each division pool has its own wheels, one for each side of the cutoff. The pools are spun in order, and each pair is one player from each of that pool's wheels."
          : " Each side of the cutoff has its own name wheel. The wheels spin in order, one player from each side, to draw the partners.";
    return `Doubles. When the bracket is generated, each pair is one player with an average of ${split} or higher and one player under ${split}, drawn at random. A ${split} average counts as ${split}+. If one side has more players, the extras are left out. Staff can move players between the + avg and − avg pools before the name draw so the two sides match. Your average is saved when you sign up.${wheel}${extra}`;
  }
  return `Singles, single elimination, seeded by average with the highest first. If the field is not a power of two, the top seeds get a bye. Your average is saved when you sign up.${extra}`;
}
function bandPill(player) {
  if (!player?.band) return "";
  const cls = player.band === "high" ? "band-high" : "band-low";
  const label = player.bandLabel || (player.band === "high" ? "50+" : "50-");
  return `<span class="${cls}">${esc(label)}</span>`;
}
function multilineText(s) {
  return esc(s).replaceAll("\n", "<br>");
}
function tournamentCard(t) {
  return `<a href="/tournaments/${t.id}" class="glass block rounded-xl p-5 hover:border-primary">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <h2 class="text-lg font-bold">${esc(t.title)}</h2>
      <span class="text-xs font-bold tracking-widest gold">${esc(tournamentStatusLabel(t.status))}</span>
    </div>
    <p class="mt-2 text-sm text-muted">${tournamentMeta(t).map((bit) => esc(bit)).join(" · ")}</p>
  </a>`;
}
function divisionChecks(leagues, attr, checked) {
  if (!leagues.length) return `<p class="text-sm text-muted">No division is assigned to you yet.</p>`;
  return leagues
    .map(
      (league) =>
        `<label class="check-row"><input type="checkbox" ${attr} value="${league.id}"${checked ? " checked" : ""}> ${esc(league.name)}</label>`
    )
    .join("");
}
function poolBlock(name, leagues) {
  return `<div data-pool class="space-y-2 rounded-lg border border-white/10 p-3">
    <input data-pool-name value="${esc(name)}" maxlength="60" aria-label="${esc(name)} name">
    <div class="space-y-1">${divisionChecks(leagues, "data-pool-league", false)}</div>
    <button class="btn-ghost" type="button" data-act="remove-pool">REMOVE POOL</button>
  </div>`;
}
function tournamentPostForm(ctx) {
  const leagues = ctx?.manageLeagues || [];
  const canOpen = Boolean(ctx?.canPostOpen);
  const audience = canOpen
    ? `<div class="space-y-2">
        <p class="text-xs font-bold tracking-widest text-muted">WHO CAN ENTER</p>
        <label class="check-row"><input type="radio" name="audience" value="open" checked> All players</label>
        <label class="check-row"><input type="radio" name="audience" value="division"> Selected divisions only</label>
        <div data-audience-divisions class="hidden space-y-1">${divisionChecks(leagues, "data-audience-league", false)}</div>
      </div>`
    : `<div data-audience-divisions class="space-y-1">
        <p class="text-xs font-bold tracking-widest text-muted">YOUR DIVISION</p>
        <p class="text-sm text-muted">This tournament is only for players in the divisions you admin.</p>
        ${divisionChecks(leagues, "data-audience-league", true)}
      </div>`;
  return panel(
    `<h2 class="text-lg font-bold">Post a tournament</h2>
    <p class="mt-1 text-sm text-muted">Players see this on the Tournaments tab and can sign up until you generate the bracket.</p>
    <form class="mt-4 space-y-3" data-form="POSTTOURNAMENT" data-can-post-open="${canOpen ? "1" : "0"}">
      <input name="title" maxlength="80" placeholder="Title" required aria-label="Title">
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block text-xs font-bold tracking-widest text-muted">FORMAT
          <select name="format" aria-label="Format" class="mt-1 w-full">
            <option value="singles">Singles</option>
            <option value="doubles">Doubles (2v2)</option>
          </select>
        </label>
        <label class="block text-xs font-bold tracking-widest text-muted" data-partner-wrap>DOUBLES PARTNERS
          <select name="partnerMode" aria-label="Doubles partners" class="mt-1 w-full">
            <option value="even">Even teams: highest average with lowest</option>
            <option value="random" selected>Random: one side of the cutoff with the other</option>
            <option value="choose">Players choose their partner</option>
          </select>
        </label>
      </div>
      <label class="block text-xs font-bold tracking-widest text-muted">FIELD
        <select name="poolMode" aria-label="Field pools" class="mt-1 w-full">
          <option value="none">One field</option>
          <option value="avg">Split into + and − average pools</option>
          <option value="division">Split by division</option>
        </select>
      </label>
      <div data-split-wrap class="hidden">
        <label class="block text-xs font-bold tracking-widest text-muted">AVERAGE CUTOFF
          <input name="avgSplit" inputmode="decimal" value="50" aria-label="Average cutoff" class="mt-1">
        </label>
        <p class="mt-1 text-xs text-muted" data-split-help>Random doubles pairs one player at or above this average with one player below it.</p>
      </div>
      ${audience}
      <div data-pool-builder class="hidden space-y-3">
        <p class="text-sm text-muted">Put divisions into pools. Division 1 and 2 can be one pool, and divisions 3, 4, and 5 another. A division can only sit in one pool. Each pool gets its own bracket.</p>
        <div data-pool-builder-list class="space-y-3">
          ${poolBlock("Pool 1", leagues)}
          ${poolBlock("Pool 2", leagues)}
        </div>
        <button class="btn-ghost" type="button" data-act="add-pool">ADD POOL</button>
      </div>
      <input name="startsAt" type="datetime-local" required aria-label="Start date and time">
      <div class="grid gap-3 sm:grid-cols-2">
        <input name="capacity" inputmode="numeric" placeholder="Player limit (optional)" aria-label="Player limit">
        <input name="bestOf" inputmode="numeric" placeholder="Best of (optional)" aria-label="Best of">
      </div>
      <div data-wheel-wrap>
        <label class="check-row"><input type="checkbox" name="nameWheel"> Name wheel</label>
        <p class="mt-1 text-xs text-muted" data-wheel-help>Turn this on for an open-average Luck of the Draw. A singles bracket is drawn at random instead of seeded by average.</p>
      </div>
      <textarea name="description" rows="4" placeholder="Where to meet, format notes, anything players should know" aria-label="Description"></textarea>
      <button class="btn-gold" type="submit">POST TOURNAMENT</button>
    </form>`,
    "mt-6"
  );
}
function syncTournamentForm(form) {
  if (!form) return;
  const format = form.querySelector('[name="format"]')?.value || "singles";
  const partner = form.querySelector('[name="partnerMode"]');
  const pool = form.querySelector('[name="poolMode"]')?.value || "none";
  const doubles = format === "doubles";
  form.querySelector("[data-partner-wrap]")?.classList.toggle("hidden", !doubles);
  const randomOption = partner?.querySelector('option[value="random"]');
  if (randomOption) randomOption.disabled = pool === "avg";
  if (pool === "avg" && partner?.value === "random") partner.value = "even";
  const showSplit = pool === "avg" || (doubles && partner?.value === "random");
  form.querySelector("[data-split-wrap]")?.classList.toggle("hidden", !showSplit);
  const splitHelp = form.querySelector("[data-split-help]");
  if (splitHelp) {
    splitHelp.textContent =
      pool === "avg"
        ? "Players at or above this average are one pool. Everyone else is the other pool. Each pool gets its own bracket."
        : "Random doubles pairs one player at or above this average with one player below it.";
  }
  form.querySelector("[data-pool-builder]")?.classList.toggle("hidden", pool !== "division");
  const randomDoubles = doubles && (partner?.value || "") === "random";
  const showWheel = randomDoubles || pool === "none";
  form.querySelector("[data-wheel-wrap]")?.classList.toggle("hidden", !showWheel);
  const wheelBox = form.querySelector('[name="nameWheel"]');
  const wheelMode = showWheel ? (randomDoubles ? "random" : "open") : "off";
  if (form.dataset.wheelMode !== wheelMode) {
    form.dataset.wheelMode = wheelMode;
    if (wheelBox) wheelBox.checked = randomDoubles;
  }
  const wheelHelp = form.querySelector("[data-wheel-help]");
  if (wheelHelp) {
    wheelHelp.textContent = randomDoubles
      ? "Each side of the cutoff gets its own wheel. The wheels spin in order, one player from each side, to draw the partners. Division pools each get that pair of wheels, spun one pool at a time."
      : "Turn this on for an open-average Luck of the Draw. A singles bracket is drawn at random instead of seeded by average. Doubles on one field can use the wheel too.";
  }
  const open = form.querySelector('[name="audience"]:checked')?.value === "open";
  form.querySelector("[data-audience-divisions]")?.classList.toggle("hidden", open);
  const restrict = !open && form.querySelector("[data-audience-league]");
  const allowed = new Set([...form.querySelectorAll("[data-audience-league]:checked")].map((el) => el.value));
  form.querySelectorAll("[data-pool-league]").forEach((box) => {
    const blocked = Boolean(restrict) && !allowed.has(box.value);
    box.disabled = blocked;
    if (blocked) box.checked = false;
  });
}
function tournamentPostPayload(form, fd) {
  const canOpen = form.dataset.canPostOpen === "1";
  const audience = canOpen ? form.querySelector('[name="audience"]:checked')?.value || "open" : "division";
  const leagueIds =
    audience === "division" ? [...form.querySelectorAll("[data-audience-league]:checked")].map((el) => Number(el.value)) : [];
  if (audience === "division" && !leagueIds.length) throw new Error("Choose at least one division");
  const poolMode = fd.poolMode || "none";
  let pools = [];
  if (poolMode === "division") {
    const allowed = new Set(leagueIds);
    pools = [...form.querySelectorAll("[data-pool]")].map((block) => ({
      name: block.querySelector("[data-pool-name]")?.value || "",
      leagueIds: [...block.querySelectorAll("[data-pool-league]:checked")]
        .map((el) => Number(el.value))
        .filter((id) => !allowed.size || allowed.has(id)),
    }));
  }
  let partnerMode = fd.format === "doubles" ? fd.partnerMode : undefined;
  if (poolMode === "avg" && partnerMode === "random") partnerMode = "even";
  const wheelHidden = form.querySelector("[data-wheel-wrap]")?.classList.contains("hidden");
  const nameWheel = wheelHidden ? false : Boolean(form.querySelector('[name="nameWheel"]')?.checked);
  return { ...fd, tz: BROWSER_TZ, partnerMode, poolMode, leagueIds, pools, nameWheel };
}
function tournamentActions(t) {
  if (t.status !== "open") return t.joined ? `<p class="mt-4 text-sm">You're in this tournament.</p>` : "";
  if (!state.user) return `<p class="mt-4"><a href="/sign-in" class="btn-gold">SIGN IN TO ENTER</a></p>`;
  if (t.eligible === false) {
    const who = String(t.entryLabel || "selected divisions").replace(/ only$/, "");
    return `<p class="mt-4 text-sm text-muted">This tournament is for ${esc(who)} players.</p>`;
  }
  if (t.joined) return `<form class="mt-4" data-form="TOURNAMENTWITHDRAW" data-id="${t.id}"><button class="btn-ghost" type="submit">LEAVE TOURNAMENT</button></form>`;
  if (t.capacity != null && t.entryCount >= t.capacity) return `<p class="mt-4 text-sm text-muted">This tournament is full.</p>`;
  return `<form class="mt-4" data-form="TOURNAMENTSIGNUP" data-id="${t.id}"><button class="btn-gold" type="submit">SIGN UP</button></form>`;
}
function tournamentPartnerPanel(t) {
  if (t.format !== "doubles" || t.partnerMode !== "choose" || t.status !== "open" || !t.me) return "";
  const me = t.me;
  const incoming = (me.incoming || [])
    .map(
      (player) => `<div class="mt-3 border-t border-white/10 pt-3">
      <p class="text-sm">${esc(player.name)} (avg ${esc(player.avg)}, ${esc(player.bandLabel)}) asked to be your partner.</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <form data-form="TOURNAMENTACCEPT" data-id="${t.id}"><input type="hidden" name="partnerUserId" value="${player.userId}"><button class="btn-gold" type="submit">ACCEPT</button></form>
        <form data-form="TOURNAMENTDECLINE" data-id="${t.id}"><input type="hidden" name="partnerUserId" value="${player.userId}"><button class="btn-ghost" type="submit">DECLINE</button></form>
      </div>
    </div>`
    )
    .join("");
  let current = "";
  if (me.confirmedPartnerUserId) {
    current = `<p class="text-sm">Your partner is <b>${esc(me.partnerName)}</b>.</p>
      <form class="mt-2" data-form="TOURNAMENTUNPAIR" data-id="${t.id}"><button class="btn-ghost" type="submit">CLEAR PARTNER</button></form>`;
  } else if (me.partnerRequestUserId) {
    current = `<p class="text-sm">Waiting for <b>${esc(me.requestedPartnerName)}</b> to accept.</p>
      <form class="mt-2" data-form="TOURNAMENTUNPAIR" data-id="${t.id}"><button class="btn-ghost" type="submit">CANCEL REQUEST</button></form>`;
  }
  let ask = "";
  if (!me.confirmedPartnerUserId) {
    const choices = t.partnerChoices || [];
    ask = choices.length
      ? `<form class="mt-3 flex flex-wrap items-end gap-2" data-form="TOURNAMENTPARTNER" data-id="${t.id}">
        <label class="block text-xs font-bold tracking-widest text-muted">PARTNER
          <select name="partnerUserId" class="mt-1" aria-label="Partner" required>
            ${choices
              .map(
                (player) =>
                  `<option value="${player.userId}"${Number(player.userId) === Number(me.partnerRequestUserId) ? " selected" : ""}>${esc(player.name)} · avg ${esc(player.avg)} · ${esc(player.bandLabel)}</option>`
              )
              .join("")}
          </select>
        </label>
        <button class="btn-gold" type="submit">${me.partnerRequestUserId ? "CHANGE REQUEST" : "ASK TO PARTNER"}</button>
      </form>`
      : `<p class="mt-2 text-sm text-muted">When someone else signs up, you can ask them to partner.</p>`;
  }
  return panel(
    `<h2 class="text-lg font-bold">Your partner</h2>
    <p class="mt-1 text-sm text-muted">You each sign up on your own. A pair counts only after the other player accepts.</p>
    <div class="mt-3">${current}${incoming}${ask}</div>`,
    "mt-6"
  );
}
function teamPlayersFrom(form) {
  const node = form?.querySelector("[data-team-players]");
  if (!node) return [];
  const raw = node.tagName === "TEXTAREA" ? node.value : node.textContent;
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function teamOptionList(players, selected) {
  const opts = (players || []).map((player) => {
    const bits = [player.name, `avg ${player.avg}`];
    if (player.divisionLabel && player.divisionLabel !== "No division") bits.push(player.divisionLabel);
    if (player.poolName && player.poolId && player.poolId !== "all") bits.push(player.poolName);
    const picked = Number(selected) === Number(player.userId) ? " selected" : "";
    return `<option value="${player.userId}" data-pool="${esc(player.poolId || "all")}"${picked}>${esc(bits.join(" · "))}</option>`;
  });
  return `<option value="">Blank seat</option>${opts.join("")}`;
}
function syncTeamForm(form) {
  if (!form) return;
  const selects = [...form.querySelectorAll("[data-team-slot]")];
  for (const card of form.querySelectorAll("[data-team-card]")) {
    const slots = [...card.querySelectorAll("[data-team-slot]")];
    const pools = slots
      .map((select) => [...select.options].find((opt) => opt.value && opt.value === select.value)?.dataset.pool)
      .filter(Boolean);
    const pool = pools.find((id) => id && id !== "all") || "";
    if (pool) {
      for (const select of slots) {
        if (!select.value) continue;
        const option = [...select.options].find((opt) => opt.value === select.value);
        if (option?.dataset.pool && option.dataset.pool !== pool) select.value = "";
      }
    }
  }
  const chosen = new Map();
  for (const select of selects) {
    if (select.value) chosen.set(select.value, select);
  }
  for (const card of form.querySelectorAll("[data-team-card]")) {
    const slots = [...card.querySelectorAll("[data-team-slot]")];
    const pool =
      slots
        .map((select) => [...select.options].find((opt) => opt.value && opt.value === select.value)?.dataset.pool)
        .find((id) => id && id !== "all") || "";
    for (const select of slots) {
      for (const opt of select.options) {
        if (!opt.value) {
          opt.hidden = false;
          opt.disabled = false;
          continue;
        }
        const owner = chosen.get(opt.value);
        const taken = Boolean(owner && owner !== select);
        const wrongPool = Boolean(pool && opt.dataset.pool && opt.dataset.pool !== pool);
        opt.hidden = taken || wrongPool;
        opt.disabled = taken || wrongPool;
      }
    }
    const filled = slots.filter((select) => select.value).length;
    const label = card.querySelector("p");
    if (label) label.textContent = filled === 2 ? "TEAM" : filled === 0 ? "BLANK TEAM" : "BLANK SEAT";
  }
}
function addTeamCard(form) {
  const board = form?.querySelector("[data-team-cards]");
  if (!board) return;
  board.querySelector("[data-team-empty]")?.remove();
  const card = document.createElement("div");
  card.className = "team-card";
  card.setAttribute("data-team-card", "");
  const options = teamOptionList(teamPlayersFrom(form), "");
  card.innerHTML = `<p class="text-xs font-bold tracking-widest text-muted">BLANK TEAM</p>
    <select data-team-slot aria-label="Player 1">${options}</select>
    <select data-team-slot aria-label="Player 2">${options}</select>
    <button class="btn-ghost" type="button" data-act="remove-team-card">REMOVE CARD</button>`;
  board.appendChild(card);
  syncTeamForm(form);
}
function tournamentTeamEditor(t) {
  if (!t.canManage || t.format !== "doubles" || t.status === "complete" || t.teamsLocked) return "";
  const players = t.teamPlayers || [];
  const hasBracket = Boolean(t.bracket) || (t.draws || []).length > 0;
  const intro = hasBracket
    ? "The bracket is live. Change who is on a team and save, and the bracket is drawn again from these cards. Seeds follow the new team averages, so a place you already switched on the bracket is replaced. To keep the pairs and only trade places, use Switch teams on the bracket. This stops once a result is saved."
    : t.partnerMode === "choose"
      ? "Confirmed partners are filled in. A player without a partner stays on a card with a blank seat. Choose a player for that seat, then save."
      : t.partnerMode === "random"
        ? t.nameWheel !== false
          ? "Draw partners to spin each side's wheel in order. Each pair is one player from each side of the cutoff. Move anyone you want, then generate the bracket."
          : "Random partners are paired when you generate the bracket, one from each side of the cutoff. You can still fill the cards yourself before that."
        : t.nameWheel !== false
          ? "Make even teams to spin the wheel. It lands on each player, pairing the highest average with the lowest. Move anyone you want, then generate the bracket."
          : "Make even teams to pair the highest average with the lowest. Move anyone you want, then generate the bracket.";
  const cards = (t.teamCards || [])
    .map((card) => {
      const ids = card.playerIds || [];
      const openSeat = !ids[0] || !ids[1];
      return `<div class="team-card" data-team-card>
      <p class="text-xs font-bold tracking-widest text-muted">${openSeat ? "BLANK SEAT" : "TEAM"}</p>
      <select data-team-slot aria-label="Player 1">${teamOptionList(players, ids[0])}</select>
      <select data-team-slot aria-label="Player 2">${teamOptionList(players, ids[1])}</select>
      <button class="btn-ghost" type="button" data-act="remove-team-card">REMOVE CARD</button>
    </div>`;
    })
    .join("");
  return panel(
    `<h2 class="text-lg font-bold">Teams</h2>
    <p class="mt-1 text-sm text-muted">${esc(intro)}</p>
    ${
      hasBracket
        ? `<p class="mt-2 text-sm gold">Saving these cards updates the live bracket.</p>`
        : t.teamEdits
          ? `<p class="mt-2 text-sm gold">These team edits are saved. Generating the bracket uses these cards.</p>`
          : ""
    }
    <form class="mt-4 space-y-3" data-form="TOURNAMENTTEAMS" data-id="${t.id}">
      <textarea hidden data-team-players>${esc(JSON.stringify(players || []))}</textarea>
      <div class="team-board" data-team-cards>${cards || `<p class="text-sm text-muted" data-team-empty>No team cards yet. Add a blank team or make even teams.</p>`}</div>
      <div class="flex flex-wrap gap-2">
        <button class="btn-ghost" type="button" data-act="add-team-card">ADD BLANK TEAM</button>
        <button class="btn-gold" type="submit">${hasBracket ? "SAVE TEAMS AND UPDATE BRACKET" : "SAVE TEAMS"}</button>
      </div>
    </form>
    <div class="mt-3 flex flex-wrap gap-2">
      ${t.partnerMode === "random" && t.nameWheel !== false ? `<form data-form="TOURNAMENTDRAW" data-id="${t.id}"><button class="btn-gold" type="submit">DRAW ON THE WHEEL</button></form>` : ""}
      <form data-form="TOURNAMENTBALANCE" data-id="${t.id}"><button class="btn-gold" type="submit">MAKE EVEN TEAMS</button></form>
      ${t.teamEdits && t.status === "open" ? `<form data-form="TOURNAMENTTEAMSCLEAR" data-id="${t.id}"><button class="btn-ghost" type="submit">CLEAR TEAM EDITS</button></form>` : ""}
    </div>`,
    "mt-6"
  );
}
function thirdPlaceOption(player, selected) {
  const nick = player.nickname ? ` (${player.nickname})` : "";
  const picked = Number(selected) === Number(player.userId) ? " selected" : "";
  return `<option value="${player.userId}"${picked}>${esc(player.name)}${esc(nick)}</option>`;
}
function tournamentThirdPlaceForm(t) {
  if (!t.canManage) return "";
  const choices = t.thirdPlaceChoices || [];
  const saved = t.thirdPlace || null;
  const savedIds = saved?.playerIds || [];
  const pools = t.thirdPlacePools || [];
  const intro =
    "No third-place match is required. Choose the two players who finished 3rd together. Both names share the one 3rd step on the home winners podium for 48 hours after the tournament is completed. This is not 3rd and 4th.";
  if (choices.length < 2) {
    return `<div class="mt-5 border-t border-white/10 pt-4">
      <h3 class="text-base font-bold">3rd place pair</h3>
      <p class="mt-1 text-sm text-muted">${esc(intro)} You can name them once two players have signed up or been placed.</p>
    </div>`;
  }
  const firstId = savedIds[0] || choices[0]?.userId;
  const secondId = savedIds[1] || choices.find((player) => Number(player.userId) !== Number(firstId))?.userId;
  const poolKnown = pools.some((pool) => String(pool.id) === String(saved?.poolId || ""));
  const poolField = pools.length
    ? `<label class="block text-xs font-bold tracking-widest text-muted">BRACKET
        <select name="poolId" class="mt-1" aria-label="Bracket for 3rd place" required>
          ${poolKnown ? "" : `<option value="" disabled selected>Choose a bracket</option>`}
          ${pools
            .map((pool) => `<option value="${esc(pool.id)}"${String(saved?.poolId || "") === String(pool.id) ? " selected" : ""}>${esc(pool.name)}</option>`)
            .join("")}
        </select>
      </label>`
    : "";
  const savedLine = saved?.players?.length
    ? `<p class="mt-2 text-sm gold">Saved 3rd: ${esc(saved.players.map((player) => player.name).join(" and "))}.</p>`
    : "";
  return `<div class="mt-5 border-t border-white/10 pt-4">
    <h3 class="text-base font-bold">3rd place pair</h3>
    <p class="mt-1 text-sm text-muted">${esc(intro)}</p>
    ${savedLine}
    <form class="mt-3 space-y-3" data-form="TOURNAMENTTHIRD" data-id="${t.id}">
      ${poolField}
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block text-xs font-bold tracking-widest text-muted">FIRST PLAYER
          <select name="playerA" class="mt-1" aria-label="First 3rd-place player" required>${choices.map((player) => thirdPlaceOption(player, firstId)).join("")}</select>
        </label>
        <label class="block text-xs font-bold tracking-widest text-muted">SECOND PLAYER
          <select name="playerB" class="mt-1" aria-label="Second 3rd-place player" required>${choices.map((player) => thirdPlaceOption(player, secondId)).join("")}</select>
        </label>
      </div>
      <button class="btn-gold" type="submit">SAVE 3RD PLACE</button>
    </form>
    ${saved ? `<form class="mt-2" data-form="TOURNAMENTTHIRDCLEAR" data-id="${t.id}"><button class="btn-ghost" type="submit">CLEAR 3RD PLACE</button></form>` : ""}
  </div>`;
}
function avgPoolMoveLabel(side) {
  return side === "high" ? "MOVE TO \u2212 AVG" : "MOVE TO + AVG";
}
function avgPoolPlayerRow(player, side) {
  const to = side === "high" ? "low" : "high";
  const moved =
    player.signedUpBand && player.signedUpBand !== side
      ? ` <span class="text-muted">signed up ${player.signedUpBand === "high" ? "+" : "\u2212"}</span>`
      : "";
  return `<div class="avg-pool-player" data-pool-player data-user-id="${Number(player.userId)}">
    <span class="min-w-0">${esc(player.name)} <span class="text-muted">avg ${esc(player.avg)}</span>${moved}</span>
    <button class="btn-ghost" type="button" data-act="move-avg-pool" data-to="${to}">${avgPoolMoveLabel(side)}</button>
  </div>`;
}
function syncAvgPools(board) {
  if (!board) return;
  const counts = {};
  for (const side of ["high", "low"]) {
    const list = board.querySelector(`[data-pool-list="${side}"]`);
    const rows = list ? [...list.querySelectorAll("[data-pool-player]")] : [];
    counts[side] = rows.length;
    const countNode = board.querySelector(`[data-pool-count="${side}"]`);
    if (countNode) countNode.textContent = String(rows.length);
    if (!list) continue;
    const empty = list.querySelector("[data-pool-empty]");
    if (!rows.length && !empty) {
      const note = document.createElement("p");
      note.className = "text-sm text-muted";
      note.dataset.poolEmpty = "";
      note.textContent = "No one in this pool.";
      list.appendChild(note);
    } else if (rows.length && empty) empty.remove();
  }
  const even = board.querySelector("[data-pool-even]");
  if (!even) return;
  const match = counts.high === counts.low;
  even.textContent = match ? "The pools are even." : "The pools are not even yet.";
  even.classList.toggle("gold", match);
  even.classList.toggle("text-muted", !match);
}
function tournamentAvgPools(t) {
  const pools = t.avgPools;
  if (!t.canManage || !pools) return "";
  const intro =
    pools.kind === "draw"
      ? "Move players between the + avg and \u2212 avg pools so the two sides match before the name draw. A player stays in one pool. Draw on the wheel uses these pools."
      : "Move players between the + avg and \u2212 avg pools so the two pools match. Each pool has its own bracket. A player stays in one pool.";
  const column = (side, label, people) => {
    const rows = (people || []).map((player) => (pools.editable ? avgPoolPlayerRow(player, side) : `<div class="avg-pool-player"><span class="min-w-0">${esc(player.name)} <span class="text-muted">avg ${esc(player.avg)}</span></span></div>`)).join("");
    return `<div class="avg-pool-col">
      <h3 class="text-xs font-bold tracking-widest gold">${label} · <span data-pool-count="${side}">${(people || []).length}</span></h3>
      <p class="text-xs text-muted">${esc(side === "high" ? pools.highLabel : pools.lowLabel)}</p>
      <div data-pool-list="${side}">${rows || `<p class="text-sm text-muted" data-pool-empty>No one in this pool.</p>`}</div>
    </div>`;
  };
  const board = `<div data-avg-pools>
    <p class="mt-1 text-sm text-muted">${esc(intro)}</p>
    <p class="mt-2 text-sm ${pools.even ? "gold" : "text-muted"}" data-pool-even>${pools.even ? "The pools are even." : "The pools are not even yet."}</p>
    ${pools.lockedReason ? `<p class="mt-2 text-sm text-muted">${esc(pools.lockedReason)}</p>` : ""}
    <div class="avg-pool-board mt-3">
      ${column("high", "+ avg", pools.high)}
      ${column("low", "\u2212 avg", pools.low)}
    </div>
  </div>`;
  if (!pools.editable) return `<div class="mt-5 border-t border-white/10 pt-4"><h3 class="text-base font-bold">Average pools</h3>${board}</div>`;
  if (!(pools.high || []).length && !(pools.low || []).length) {
    return `<div class="mt-5 border-t border-white/10 pt-4">
      <h3 class="text-base font-bold">Average pools</h3>
      <p class="mt-1 text-sm text-muted">${esc(intro)} No one has signed up yet.</p>
    </div>`;
  }
  return `<div class="mt-5 border-t border-white/10 pt-4">
    <h3 class="text-base font-bold">Average pools</h3>
    <form class="mt-3 space-y-3" data-form="TOURNAMENTPOOLS" data-id="${t.id}">
      ${board}
      <button class="btn-gold" type="submit">SAVE POOLS</button>
    </form>
  </div>`;
}
function homePodiumDismiss(t) {
  if (!isOwner() || t.status !== "complete") return "";
  if (t.homePodiumHidden) {
    return `<div class="mt-5 border-t border-white/10 pt-4">
      <h3 class="text-base font-bold">Remove winners from Home</h3>
      <p class="mt-1 text-sm text-muted">The winners post is already off the Home page. Players, results, and the winner on this page stay.</p>
    </div>`;
  }
  return `<div class="mt-5 border-t border-white/10 pt-4">
    <h3 class="text-base font-bold">Remove winners from Home</h3>
    <p class="mt-1 text-sm text-muted">This only takes the winners podium off the landing page. Players, results, the bracket, and the winner on this page stay.</p>
    <form class="mt-3" data-form="TOURNAMENTHOMEPODIUM" data-id="${t.id}">
      <button class="btn-ghost" type="submit">REMOVE WINNERS FROM HOME</button>
    </form>
  </div>`;
}
function tournamentStaffPanel(t) {
  if (!t.canManage) return "";
  const editing = Number(state.editingTournamentId) === Number(t.id);
  const hasBracket = Boolean(t.bracket) || (t.draws || []).length > 0;
  const generate =
    t.status === "complete"
      ? ""
      : `<form data-form="TOURNAMENTBRACKET" data-id="${t.id}">
        ${hasBracket ? `<input type="hidden" name="replace" value="1">` : ""}
        <button class="btn-gold" type="submit">${hasBracket ? "REGENERATE BRACKET" : "GENERATE BRACKET"}</button>
      </form>`;
  const edit = editing
    ? `<form class="mt-4 space-y-3" data-form="EDITTOURNAMENT" data-id="${t.id}">
        <input name="title" maxlength="80" required value="${esc(t.title)}" aria-label="Title">
        <input name="startsAt" type="datetime-local" required value="${esc(toLocalInputFromInstant(t.startsAt))}" aria-label="Start date and time">
        <div class="grid gap-3 sm:grid-cols-2">
          <input name="capacity" inputmode="numeric" placeholder="Player limit (optional)" aria-label="Player limit" value="${t.capacity ?? ""}">
          <input name="bestOf" inputmode="numeric" placeholder="Best of (optional)" aria-label="Best of" value="${t.bestOf ?? ""}">
        </div>
        <textarea name="description" rows="4" aria-label="Description">${esc(t.description || "")}</textarea>
        <div class="flex flex-wrap gap-2">
          <button class="btn-gold" type="submit">SAVE</button>
          <button class="btn-ghost" type="button" data-act="edit-tournament" data-id="${t.id}">CANCEL</button>
        </div>
      </form>`
    : `<div class="mt-3"><button class="btn-ghost" type="button" data-act="edit-tournament" data-id="${t.id}">EDIT DETAILS</button></div>`;
  return panel(
    `<h2 class="text-lg font-bold">Staff</h2>
    <p class="mt-1 text-sm text-muted">${t.nameWheel !== false ? "The name wheels stay up until you generate the bracket. That replaces the wheels and starts the tournament." : "Generate the bracket when signup is done. That starts the tournament."} Even doubles pairs the highest average with the lowest. Random doubles uses one wheel for each side of the cutoff and spins those wheels in order. Saved team edits are used when you generate. Once the bracket is up, switch two teams on it to trade their places. Pairings stay as they are. That stays open until a result is saved. On the bracket, pick the winner of each match.</p>
    <div class="mt-3 flex flex-wrap gap-2">${generate}
      <form data-form="DELETETOURNAMENT" data-id="${t.id}"><button class="btn-ghost" type="submit">REMOVE</button></form>
    </div>
    ${edit}
    ${tournamentAvgPools(t)}
    ${tournamentThirdPlaceForm(t)}
    ${homePodiumDismiss(t)}`,
    "mt-6"
  );
}
function staffPartnerName(t, entry) {
  const mine = Number(entry.userId);
  const card = (t.teamCards || []).find((item) => (item.playerIds || []).map(Number).includes(mine));
  const otherId = card ? (card.playerIds || []).map(Number).find((id) => id && id !== mine) : null;
  if (otherId) {
    const person = (t.teamPlayers || t.entries || []).find((item) => Number(item.userId) === otherId);
    if (person?.name) return person.name;
  }
  const team = (t.teams || []).find((item) => (item.playerIds || []).map(Number).includes(mine));
  const other = (team?.players || []).find((item) => Number(item.userId) !== mine);
  return other?.name || "";
}
function entrantPartner(t, entry) {
  if (t.format !== "doubles" || t.partnerMode !== "choose") return "";
  if (entry.confirmedPartnerUserId) return `with ${entry.partnerName}`;
  if (entry.partnerRequestUserId) return `asked ${entry.requestedPartnerName}`;
  const staffName = staffPartnerName(t, entry);
  if (staffName) return `paired with ${staffName}`;
  return "no partner yet";
}
function tournamentEntrants(t) {
  const showBand = t.format === "doubles" && (t.partnerMode === "random" || t.poolMode === "avg");
  const rows = (t.entries || [])
    .map((entry) => {
      const pill = showBand ? bandPill(entry) : "";
      const where = [t.poolMode && t.poolMode !== "none" ? entry.poolName : "", entry.divisionLabel || ""].filter(Boolean).join(" · ");
      return `<div class="split-row border-b border-white/10 py-2 text-sm">
      <span class="min-w-0">${esc(entry.name)} ${pill} <span class="text-muted">avg ${esc(entry.avg)}${where ? ` · ${esc(where)}` : ""}</span></span>
      <span class="text-muted">${esc(entrantPartner(t, entry))}</span>
    </div>`;
    })
    .join("");
  return panel(`<h2 class="text-lg font-bold">Signed up</h2><div class="mt-3">${rows || `<p class="text-sm text-muted">No one yet.</p>`}</div>`, "mt-6");
}
function tournamentUnpaired(t) {
  const list = t.unpaired || [];
  if (!list.length) return "";
  const reason =
    t.partnerMode === "choose"
      ? "These players were not on a complete team when the bracket was made."
      : t.partnerMode === "even"
        ? "These players sat out so the remaining teams could be paired evenly."
        : t.poolMode && t.poolMode !== "none"
          ? "These players were left out of their pool."
          : "These players were left out because the two sides of the average split were uneven.";
  const rows = list
    .map((entry) => `<div class="py-1 text-sm">${esc(entry.name)} ${t.format === "doubles" ? bandPill(entry) : ""} <span class="text-muted">avg ${esc(entry.avg)}</span></div>`)
    .join("");
  return panel(`<h2 class="text-lg font-bold">Left out of the draw</h2><p class="mt-1 text-sm text-muted">${esc(reason)}</p><div class="mt-3">${rows}</div>`, "mt-6");
}
function bracketSide(team, match) {
  const winner = team && match.winnerTeamId === team.id;
  const score = team && match.teamAId === team.id ? match.scoreA : team && match.teamBId === team.id ? match.scoreB : null;
  const label = team ? team.name : match.status === "pending" ? "Waiting" : "Bye";
  const seed = team?.seed ? `<span class="bracket-seed">#${team.seed}</span>` : "";
  const scoreText = score == null || score === "" ? "" : `<span class="bracket-score">${esc(score)}</span>`;
  return `<div class="bracket-side${winner ? " winner" : ""}">${seed}<span class="bracket-name">${esc(label)}</span>${scoreText}</div>`;
}
function tournamentResultForm(t, match) {
  if (!t.canManage || !match.teamA || !match.teamB) return "";
  if (match.status !== "pending" && match.status !== "complete") return "";
  const button = (team) => {
    const won = match.winnerTeamId === team.id;
    const label = won ? `${team.name} won` : `${team.name} wins`;
    return `<button class="${won ? "btn-gold" : "btn-ghost"}" type="submit" name="winnerTeamId" value="${esc(team.id)}">${esc(label)}</button>`;
  };
  return `<form class="bracket-result" data-form="TOURNAMENTRESULT" data-id="${t.id}" data-match="${esc(match.id)}">
    <p class="text-xs font-bold tracking-widest text-muted">WIN / LOSS</p>
    ${button(match.teamA)}
    ${button(match.teamB)}
  </form>`;
}
function bracketMarkup(t, bracket) {
  return (bracket?.rounds || [])
    .map((round) => {
      const matches = (round.matches || []).filter((match) => match.status !== "empty");
      if (!matches.length) return "";
      return `<div class="bracket-round">
      <h3 class="bracket-round-name">${esc(round.name)}</h3>
      ${matches.map((match) => `<div class="bracket-match">${bracketSide(match.teamA, match)}${bracketSide(match.teamB, match)}${tournamentResultForm(t, match)}</div>`).join("")}
    </div>`;
    })
    .join("");
}
function bracketSwapForm(t, draw) {
  if (!t.canManage) return "";
  if (t.teamsLocked || t.status === "complete") {
    return `<p class="mt-4 text-sm text-muted">Teams stay in these places once a result is saved.</p>`;
  }
  const teams = (draw.teams || []).filter((team) => team?.id);
  if (teams.length < 2) return "";
  const options = teams
    .slice()
    .sort((a, b) => (Number(a.seed) || 0) - (Number(b.seed) || 0) || String(a.name || "").localeCompare(String(b.name || "")))
    .map((team) => `<option value="${esc(team.id)}">${team.seed ? `#${esc(team.seed)} ` : ""}${esc(team.name || "Team")}</option>`)
    .join("");
  return `<form class="mt-4 space-y-3" data-form="TOURNAMENTSWAP" data-id="${t.id}">
    <h3 class="text-base font-bold">Switch teams</h3>
    <p class="text-sm text-muted">Trade two teams' places in this bracket. Who is on each team stays the same. The matchups change. This stops once a result is saved.</p>
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="block text-xs font-bold tracking-widest text-muted">THIS TEAM
        <select name="teamId" class="mt-1" aria-label="Team to move" required>
          <option value="" disabled selected>Choose a team</option>
          ${options}
        </select>
      </label>
      <label class="block text-xs font-bold tracking-widest text-muted">TRADES PLACES WITH
        <select name="withTeamId" class="mt-1" aria-label="Team to switch with" required>
          <option value="" disabled selected>Choose a team</option>
          ${options}
        </select>
      </label>
    </div>
    <button class="btn-gold" type="submit">SWITCH TEAMS</button>
  </form>`;
}
function bracketSection(t, draw) {
  const rounds = bracketMarkup(t, draw.bracket);
  if (!rounds) return "";
  const winner = draw.championName ? `<p class="mb-4 text-lg font-bold gold">Winner: ${esc(draw.championName)}</p>` : "";
  const title = draw.name ? `Bracket · ${draw.name}` : "Bracket";
  return `<section class="mt-6">
    <h2 class="text-lg font-bold">${esc(title)}</h2>
    <p class="mt-1 text-sm text-muted">Single elimination. Scroll sideways on a phone.</p>
    ${winner}
    ${bracketSwapForm(t, draw)}
    <div class="bracket mt-4">${rounds}</div>
  </section>`;
}
function tournamentBracket(t) {
  if ((t.draws || []).length) return t.draws.map((draw) => bracketSection(t, draw)).join("");
  if (!t.bracket) return "";
  return bracketSection(t, { name: "", poolId: "all", championName: t.championName, bracket: t.bracket, teams: t.teams || [] });
}
function tournamentWatchKey(t) {
  const bits = [t?.status || "", t?.wheel?.reveal?.id || "", t?.championName || ""];
  const pushBracket = (bracket) => {
    for (const round of bracket?.rounds || []) {
      for (const match of round.matches || []) {
        bits.push(`${match.id}:${match.status}:${match.teamAId || ""}:${match.teamBId || ""}:${match.winnerTeamId || ""}`);
      }
    }
  };
  pushBracket(t?.bracket);
  for (const draw of t?.draws || []) pushBracket(draw.bracket);
  bits.push((t?.entries || []).map((entry) => entry.userId).join("."));
  bits.push((t?.thirdPlace?.playerIds || []).join("."));
  return bits.join("|");
}
function wheelFace(players) {
  return `<div class="wheel-stage" data-tournament-wheel>
      <div class="wheel-pointer" aria-hidden="true"></div>
      <div class="wheel-rotor" data-wheel-rotor>${wheelSvg(players)}</div>
    </div>`;
}
function tournamentWheel(t) {
  const wheel = t.wheel || { players: [], reveal: null };
  const players = wheel.players || [];
  const wheels = Array.isArray(wheel.wheels) && wheel.wheels.length ? wheel.wheels : null;
  const payload = {
    doubles: t.format === "doubles",
    multi: Boolean(wheels),
    players,
    wheels: (wheels || []).map((item) => ({ id: item.id, name: item.name, players: item.players || [] })),
    reveal: wheel.reveal || null,
  };
  const canSpin = t.canManage && t.format === "doubles" && t.status !== "complete" && !t.teamsLocked;
  const blurb = wheels
    ? t.poolMode === "division"
      ? "Each division pool has its own wheels, one for each side of the cutoff. Draw partners and the pools spin in order. Each pair is one landing from each of that pool's wheels."
      : "Each side of the cutoff has its own wheel. Draw partners and the wheels spin in order, one player from each side."
    : t.format === "doubles"
      ? "Every player who signed up is on the wheel. Make even teams and it spins, landing on each player in the draw."
      : "Every player who signed up is on the wheel. The bracket replaces it when the tournament starts.";
  const spin =
    canSpin && t.partnerMode === "random"
      ? `<form class="mt-4 flex justify-center" data-form="TOURNAMENTDRAW" data-id="${t.id}"><button class="btn-gold" type="submit">DRAW ON THE WHEEL</button></form>`
      : canSpin && t.partnerMode !== "choose"
        ? `<form class="mt-4 flex justify-center" data-form="TOURNAMENTBALANCE" data-id="${t.id}"><button class="btn-gold" type="submit">MAKE EVEN TEAMS</button></form>`
        : "";
  const faces = wheels
    ? `<div class="wheel-grid" data-tournament-wheels>${wheels
        .map((item) => {
          const names = (item.players || []).map((player) => `<li>${esc(player.name)}</li>`).join("");
          return `<div class="wheel-card" data-wheel-id="${esc(item.id)}">
            <h3 class="wheel-card-name">${esc(item.name)}</h3>
            ${wheelFace(item.players || [])}
            ${names ? `<ul class="wheel-names">${names}</ul>` : `<p class="wheel-names">No one in this pool yet.</p>`}
          </div>`;
        })
        .join("")}</div>`
    : `${wheelFace(players)}${players.length ? `<ul class="wheel-names">${players.map((player) => `<li>${esc(player.name)}</li>`).join("")}</ul>` : ""}`;
  const idle = wheels
    ? players.length
      ? "Each pool is on its own wheel."
      : "No one has signed up yet."
    : players.length
      ? "Every signed-up player is on the wheel."
      : "No one has signed up yet.";
  return panel(
    `<h2 class="text-lg font-bold">${wheels && wheels.length > 1 ? "Name wheels" : "Name wheel"}</h2>
    <p class="mt-1 text-sm text-muted">${esc(blurb)}</p>
    ${faces}
    <p class="wheel-live" data-wheel-live aria-live="polite">${idle}</p>
    <ol class="wheel-drawn" data-wheel-teams></ol>
    ${spin}
    <div hidden data-wheel-state>${esc(JSON.stringify(payload))}</div>`,
    "mt-6"
  );
}
function tournamentStage(t) {
  if ((t.draws || []).length || t.bracket) return tournamentBracket(t);
  if (t.nameWheel !== false) return tournamentWheel(t);
  return "";
}
function tournamentBands(t) {
  if (t.poolMode === "avg" || t.poolMode === "division") {
    const rows = (t.poolCounts || []).map((pool) => `${pool.count} in ${pool.name}`).join(" · ");
    return rows ? `<p class="mt-2 text-sm text-muted">Signed up: ${esc(rows)}. Each pool has its own bracket.</p>` : "";
  }
  if (t.format !== "doubles" || t.partnerMode !== "random" || !t.bandCounts) return "";
  const split = t.avgSplit ?? 50;
  return `<p class="mt-2 text-sm text-muted">Signed up: ${t.bandCounts.high} in ${split}+ · ${t.bandCounts.low} in ${split}-.</p>`;
}
function tournamentPoolList(t) {
  if (t.poolMode !== "division" || !(t.pools || []).length) return "";
  const rows = t.pools.map((pool) => `${pool.name}: ${(pool.divisionNames || []).join(", ")}`).join(" · ");
  return `<p class="mt-2 text-sm text-muted">${esc(rows)}</p>`;
}
function tournamentPoolNote(t) {
  if (!t.viewer || t.format !== "doubles" || t.partnerMode !== "random") return "";
  const split = t.avgSplit ?? 50;
  return `<p class="mt-2 text-sm">Your profile average is ${esc(t.viewer.avg)} (${esc(t.viewer.bandLabel)}). ${esc(split)}+ is an average of ${esc(split)} or higher. That side is set when you sign up. Staff can move players between the pools before the name draw.</p>`;
}
async function pageTournaments() {
  const d = await api("/api/tournaments");
  const cards = (d.tournaments || []).map(tournamentCard).join("");
  return layout(
    `<div class="mx-auto max-w-3xl px-4 py-10">
      <h1 class="page-title font-extrabold">Tournaments</h1>
      <p class="mt-2 text-sm text-muted">Open a tournament to sign up.${d.canManage ? " Staff can post a new event from this page." : ""}</p>
      ${pageFlash()}
      ${d.canManage ? tournamentPostForm(d) : ""}
      <div class="mt-6 space-y-3">${cards || `<p class="text-sm text-muted">No tournaments posted yet.</p>`}</div>
    </div>`,
    { arena: true }
  );
}
async function pageTournament(id) {
  const d = await api(`/api/tournaments/${id}`);
  const t = d.tournament;
  return layout(
    `<div class="mx-auto max-w-5xl px-4 py-10" data-tournament-page="${t.id}" data-tournament-watch="${esc(tournamentWatchKey(t))}">
      <a href="/tournaments" class="gold text-sm font-bold">← Tournaments</a>
      <div class="mt-4 flex flex-wrap items-start justify-between gap-3">
        <h1 class="page-title font-extrabold">${esc(t.title)}</h1>
        <span class="text-xs font-bold tracking-widest gold">${esc(tournamentStatusLabel(t.status))}</span>
      </div>
      <p class="mt-2 text-sm text-muted">${tournamentMeta(t).map((bit) => esc(bit)).join(" · ")}</p>
      <p class="mt-1 text-xs text-muted">Posted by ${esc(t.postedByName)}</p>
      ${pageFlash()}
      ${t.description ? `<div class="mt-4 text-sm leading-relaxed">${multilineText(t.description)}</div>` : ""}
      <p class="mt-4 text-sm text-muted">${esc(tournamentRules(t))}</p>
      ${tournamentBands(t)}
      ${tournamentPoolList(t)}
      ${tournamentPoolNote(t)}
      ${tournamentActions(t)}
      ${tournamentStage(t)}
      ${tournamentPartnerPanel(t)}
      ${tournamentStaffPanel(t)}
      ${tournamentTeamEditor(t)}
      ${tournamentEntrants(t)}
      ${tournamentUnpaired(t)}
    </div>`,
    { arena: true }
  );
}

function matchRoute(path) {
  const q = path.split("?")[0].split("#")[0];
  if (q === "/") return ["home"];
  if (q === "/regionals") return ["regionals"];
  let m = q.match(/^\/regionals\/([^/]+)$/);
  if (m) return ["regional", m[1]];
  m = q.match(/^\/regionals\/([^/]+)\/leagues\/(\d+)$/);
  if (m) return ["league", m[1], m[2]];
  if (q === "/sign-in") return ["signin"];
  if (q === "/apply" || q === "/sign-up") return ["signup"];
  if (q === "/invite") return ["invite"];
  if (q === "/forgot-password") return ["forgot"];
  if (q === "/dashboard") return ["dashboard"];
  if (q === "/my-matches") return ["matches"];
  if (q === "/dartcounter") return ["dartcounter"];
  if (q === "/rules") return ["rules"];
  if (q === "/about" || q === "/contact") return ["about"];
  if (q === "/announcements") return ["news"];
  if (q === "/players") return ["players"];
  if (q === "/tournaments") return ["tournaments"];
  m = q.match(/^\/tournaments\/(\d+)$/);
  if (m) return ["tournament", m[1]];
  if (q === "/admin") return ["admin"];
  m = q.match(/^\/division-chats\/(\d+)$/);
  if (m) return ["divisionchat", m[1]];
  if (q === "/main-chat") return ["mainchat"];
  m = q.match(/^\/player\/(\d+)$/);
  if (m) return ["player", m[1]];
  return ["home"];
}

const wheelTimers = [];
function clearWheelTimers() {
  for (const id of wheelTimers) clearTimeout(id);
  wheelTimers.length = 0;
}
function mountTournamentWheel() {
  clearWheelTimers();
  const stage = document.querySelector("[data-tournament-wheel]");
  if (!stage) {
    state.wheelSpinning = null;
    return;
  }
  const box = stage.closest(".glass") || stage.parentElement;
  let payload = {};
  try {
    payload = JSON.parse(box?.querySelector("[data-wheel-state]")?.textContent || "{}");
  } catch {
    payload = {};
  }
  const live = box?.querySelector("[data-wheel-live]");
  const teamsEl = box?.querySelector("[data-wheel-teams]");
  const reveal = payload.reveal;
  const say = (text) => {
    if (live) live.textContent = text;
  };
  const names = new Map();
  const remember = (list) => {
    for (const player of list || []) names.set(Number(player.userId), player.name);
  };
  remember(payload.players);
  for (const wheel of payload.wheels || []) remember(wheel.players);
  remember(reveal?.satOut);
  const paint = (pairsDone) => {
    if (!teamsEl || !reveal) return;
    const pairs = reveal.pairs || [];
    const items = pairs.slice(0, pairsDone).map((pair, index) => {
      const label = pair.map((id) => names.get(Number(id)) || "Player").join(" & ");
      return `<li><span>Team ${index + 1}</span><b>${esc(label)}</b></li>`;
    });
    if (pairsDone >= pairs.length && (reveal.satOut || []).length) {
      items.push(`<li><span>Sat out</span><b>${esc(reveal.satOut.map((person) => person.name).join(", "))}</b></li>`);
    }
    teamsEl.innerHTML = items.join("");
  };
  const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const rotors = new Map();
  if (payload.multi) {
    for (const card of box.querySelectorAll("[data-wheel-id]")) {
      const wheel = (payload.wheels || []).find((item) => String(item.id) === String(card.dataset.wheelId));
      const players = wheel?.players || [];
      const rotor = card.querySelector("[data-wheel-rotor]");
      const rotation = players.length ? wheelStopRotation(0, players.length) : 0;
      if (rotor) {
        rotor.style.transition = "none";
        rotor.style.transform = `rotate(${rotation}deg)`;
      }
      rotors.set(String(card.dataset.wheelId), { card, rotor, players, rotation });
    }
  }
  const singleRotor = stage.querySelector("[data-wheel-rotor]");
  const singlePlayers = payload.players || [];
  let singleRotation = singlePlayers.length ? wheelStopRotation(0, singlePlayers.length) : 0;
  if (!payload.multi && singleRotor) {
    singleRotor.style.transition = "none";
    singleRotor.style.transform = `rotate(${singleRotation}deg)`;
  }
  const spinTo = (wheelId, userId, ms, snap = false) => {
    const reduced = reducedMotion();
    if (payload.multi) {
      const wheel = rotors.get(String(wheelId));
      if (!wheel?.rotor) return;
      const index = wheel.players.findIndex((player) => Number(player.userId) === Number(userId));
      if (index < 0) return;
      for (const other of rotors.values()) other.card.classList.toggle("is-active", other === wheel && !snap);
      if (snap) {
        wheel.rotation = wheelStopRotation(index, wheel.players.length);
        wheel.rotor.style.transition = "none";
        wheel.rotor.style.transform = `rotate(${wheel.rotation}deg)`;
        return;
      }
      const turns = reduced ? 0 : ms < 700 ? 1 : 4;
      wheel.rotation = nextWheelRotation(wheel.rotation, index, wheel.players.length, turns);
      wheel.rotor.style.transition = reduced ? "none" : `transform ${Math.max(0, ms)}ms cubic-bezier(.12,.75,.12,1)`;
      wheel.rotor.style.transform = `rotate(${wheel.rotation}deg)`;
      return;
    }
    const index = singlePlayers.findIndex((player) => Number(player.userId) === Number(userId));
    if (index < 0 || !singleRotor) return;
    if (snap) {
      singleRotation = wheelStopRotation(index, singlePlayers.length);
      singleRotor.style.transition = "none";
      singleRotor.style.transform = `rotate(${singleRotation}deg)`;
      return;
    }
    const turns = reduced ? 0 : ms < 700 ? 1 : 4;
    singleRotation = nextWheelRotation(singleRotation, index, singlePlayers.length, turns);
    singleRotor.style.transition = reduced ? "none" : `transform ${Math.max(0, ms)}ms cubic-bezier(.12,.75,.12,1)`;
    singleRotor.style.transform = `rotate(${singleRotation}deg)`;
  };
  const signedUp = payload.multi
    ? (payload.wheels || []).some((wheel) => (wheel.players || []).length)
    : singlePlayers.length > 0;
  if (!signedUp) {
    say("No one has signed up yet.");
    state.wheelSpinning = null;
    return;
  }
  const spins = payload.multi && Array.isArray(reveal?.spins) && reveal.spins.length ? reveal.spins : null;
  if (payload.multi && !spins) {
    say("Each pool is on its own wheel. Draw partners and the wheels spin in order.");
    state.wheelSpinning = null;
    return;
  }
  if (!payload.multi && !reveal?.order?.length) {
    say(payload.doubles ? "Every signed-up player is on the wheel. It spins when even teams are drawn." : "Every signed-up player is on the wheel.");
    state.wheelSpinning = null;
    return;
  }
  const sequence = spins || (reveal.order || []).map((userId) => ({ wheelId: "", userId }));
  let started = Date.parse(reveal.startedAt);
  const force = String(state.wheelForcePlay || "") === String(reveal.id);
  if (force) {
    started = Date.now();
    state.wheelForcePlay = null;
    (box?.querySelector("[data-tournament-wheels]") || stage).scrollIntoView({ behavior: "smooth", block: "center" });
  }
  const step = Number(reveal.stepMs) || 2200;
  const spinMs = Math.max(450, Math.round(step * 0.72));
  const count = sequence.length;
  const finish = (snap) => {
    if (snap) {
      if (payload.multi) {
        const last = new Map();
        for (const spin of sequence) last.set(String(spin.wheelId), spin.userId);
        for (const [wheelId, userId] of last) spinTo(wheelId, userId, 0, true);
      } else spinTo("", sequence[count - 1]?.userId, 0, true);
    }
    for (const wheel of rotors.values()) wheel.card.classList.remove("is-active");
    paint((reveal.pairs || []).length);
    say("Teams are set. The bracket appears here when the tournament is ready to start.");
    state.wheelSpinning = null;
    if (state.tournamentDirty) {
      state.tournamentDirty = false;
      render();
    }
  };
  const playIndex = (index, into) => {
    const spin = sequence[index];
    const wheel = (payload.wheels || []).find((item) => String(item.id) === String(spin.wheelId));
    const name = names.get(Number(spin.userId)) || "Player";
    const remain = Math.max(280, spinMs - into);
    const already = into >= spinMs;
    spinTo(spin.wheelId, spin.userId, already ? 0 : remain, already);
    if (payload.multi && !already) say(`Spinning ${wheel?.name || "the wheel"}`);
    const timer = setTimeout(() => {
      say(payload.multi ? `${wheel?.name || "Wheel"} landed on ${name}` : `Landed on ${name}`);
      if (index % 2 === 1) paint((index + 1) / 2);
    }, already ? 0 : remain);
    wheelTimers.push(timer);
  };
  const plan = wheelPlan(Date.now(), started, count, step);
  if (plan.phase === "done") {
    finish(true);
    return;
  }
  state.wheelSpinning = reveal.id;
  if (plan.phase === "wait") {
    say(payload.multi ? "The wheels are about to spin." : "The wheel is about to spin.");
    wheelTimers.push(setTimeout(() => mountTournamentWheel(), plan.delayMs + 20));
    return;
  }
  paint(plan.donePairs);
  playIndex(plan.index, plan.into || 0);
  for (let index = plan.index + 1; index < count; index++) {
    const at = started + index * step;
    wheelTimers.push(setTimeout(() => playIndex(index, 0), Math.max(0, at - Date.now())));
  }
  const endAt = started + count * step;
  wheelTimers.push(setTimeout(() => finish(false), Math.max(0, endAt - Date.now()) + 40));
}
let tournamentPollGen = 0;
function stopTournamentWatch() {
  tournamentPollGen += 1;
  if (state.tournamentPoll) clearInterval(state.tournamentPoll);
  state.tournamentPoll = null;
}
function startTournamentWatch() {
  stopTournamentWatch();
  const page = document.querySelector("[data-tournament-page]");
  if (!page) return;
  const id = page.dataset.tournamentPage;
  const gen = tournamentPollGen;
  state.tournamentPoll = setInterval(() => refreshTournament(gen, id), 2500);
}
async function refreshTournament(gen, id) {
  if (gen !== tournamentPollGen || state.rendering || state.wheelHold) return;
  const page = document.querySelector("[data-tournament-page]");
  if (!page || page.dataset.tournamentPage !== String(id)) return;
  const active = document.activeElement;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT")) return;
  try {
    const data = await api(`/api/tournaments/${id}`);
    if (gen !== tournamentPollGen) return;
    const next = tournamentWatchKey(data.tournament);
    const current = document.querySelector("[data-tournament-page]")?.dataset.tournamentWatch || "";
    if (next === current) return;
    const bracketLive = Boolean(data.tournament.bracket) || (data.tournament.draws || []).length > 0;
    const sameReveal = String(data.tournament.wheel?.reveal?.id || "") === String(state.wheelSpinning || "");
    if (state.wheelSpinning && sameReveal && !bracketLive) {
      state.tournamentDirty = true;
      return;
    }
    state.tournamentDirty = false;
    render();
  } catch {
    /* keep the open tournament page */
  }
}
function chatNoticeKey(items) {
  return (items || []).map((item) => `${item.fixtureId}:${item.count}:${item.latestAt || ""}`).join("|");
}
let chatPollGen = 0;
function stopChatWatch() {
  chatPollGen += 1;
  if (state.chatPoll) clearInterval(state.chatPoll);
  state.chatPoll = null;
}
async function loadStatsAlerts() {
  if (!state.user) {
    state.statsAlerts = [];
    return;
  }
  try {
    const data = await api("/api/my-fixtures?alerts=1");
    state.statsAlerts = data.alerts || [];
  } catch {
    state.statsAlerts = state.statsAlerts || [];
  }
}
function statsAlertKey(items) {
  return (items || []).map((item) => `${item.fixtureId}:${item.kind}:${item.source}:${item.note || ""}`).join("|");
}
async function loadChatNotices() {
  if (!state.user) {
    state.chatUnread = [];
    state.divisionChatUnread = [];
    state.divisionChats = [];
    state.mainChatUnread = 0;
    return;
  }
  try {
    const data = await api("/api/fixtures/chats?summary=1");
    state.chatUnread = data.unread || [];
  } catch {
    state.chatUnread = state.chatUnread || [];
  }
  try {
    const listed = await api("/api/division-chats");
    state.divisionChats = listed.chats || [];
    state.divisionChatUnread = (listed.chats || [])
      .filter((chat) => Number(chat.unread) > 0)
      .map((chat) => ({
        leagueId: chat.leagueId,
        leagueName: chat.leagueName,
        displayName: chat.displayName,
        count: chat.unread,
      }));
  } catch {
    state.divisionChats = state.divisionChats || [];
    state.divisionChatUnread = state.divisionChatUnread || [];
  }
  try {
    if (canOpenMainChat()) {
      const listed = await api("/api/main-chat?summary=1");
      state.mainChatUnread = Number(listed.chat?.unread || 0);
    } else {
      state.mainChatUnread = 0;
    }
  } catch {
    state.mainChatUnread = state.mainChatUnread || 0;
  }
}
function startChatWatch() {
  stopChatWatch();
  if (!state.user) return;
  const gen = chatPollGen;
  state.chatPoll = setInterval(() => refreshChatNotices(gen), 12000);
}
async function refreshChatNotices(gen) {
  if (gen !== chatPollGen || !state.user || state.rendering) return;
  const active = document.activeElement;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT")) return;
  try {
    const data = await api("/api/fixtures/chats?summary=1");
    if (gen !== chatPollGen) return;
    const next = data.unread || [];
    let popupChanged = false;
    if (state.chatOpen) {
      try {
        const chatData = await api(`/api/fixtures/${state.chatOpen}/chat`);
        if (gen !== chatPollGen) return;
        const prev = JSON.stringify({
          messages: state.chatPopup?.messages || [],
          locked: Boolean(state.chatPopup?.locked),
          canPost: Boolean(state.chatPopup?.canPost),
        });
        const incoming = JSON.stringify({
          messages: chatData.chat?.messages || [],
          locked: Boolean(chatData.chat?.locked),
          canPost: Boolean(chatData.chat?.canPost),
        });
        if (prev !== incoming) {
          state.chatPopup = chatData.chat;
          state.chatPopupError = "";
          popupChanged = true;
        }
      } catch {
        /* keep the open chat as it is */
      }
    }
    const openMainChat = currentMainChatOpen();
    if (openMainChat) {
      try {
        const chatData = await api("/api/main-chat");
        if (gen !== chatPollGen) return;
        const prev = JSON.stringify({
          messages: state.mainChat?.messages || [],
          canPost: Boolean(state.mainChat?.canPost),
        });
        const incoming = JSON.stringify({
          messages: chatData.chat?.messages || [],
          canPost: Boolean(chatData.chat?.canPost),
        });
        if (prev !== incoming) {
          state.mainChat = chatData.chat;
          state.mainChatError = "";
          popupChanged = true;
        }
      } catch {
        /* keep the open Main chat as it is */
      }
    }
    const openDivisionId = currentDivisionChatId();
    if (openDivisionId) {
      try {
        const chatData = await api(`/api/division-chats/${openDivisionId}`);
        if (gen !== chatPollGen) return;
        const prev = JSON.stringify({
          messages: state.divisionChat?.messages || [],
          canPost: Boolean(state.divisionChat?.canPost),
        });
        const incoming = JSON.stringify({
          messages: chatData.chat?.messages || [],
          canPost: Boolean(chatData.chat?.canPost),
        });
        if (prev !== incoming) {
          state.divisionChat = chatData.chat;
          state.divisionChatError = "";
          popupChanged = true;
        }
      } catch {
        /* keep the open division chat as it is */
      }
    }
    const visible = state.chatOpen ? next.filter((item) => Number(item.fixtureId) !== Number(state.chatOpen)) : next;
    let nextAlerts = state.statsAlerts || [];
    try {
      const alertData = await api("/api/my-fixtures?alerts=1");
      if (gen !== chatPollGen) return;
      nextAlerts = alertData.alerts || [];
    } catch {
      nextAlerts = state.statsAlerts || [];
    }
    const alertsChanged = statsAlertKey(nextAlerts) !== statsAlertKey(state.statsAlerts);
    let nextDivisionUnread = state.divisionChatUnread || [];
    let nextDivisionChats = state.divisionChats || [];
    try {
      const listed = await api("/api/division-chats");
      if (gen !== chatPollGen) return;
      nextDivisionChats = listed.chats || [];
      nextDivisionUnread = nextDivisionChats
        .filter((chat) => Number(chat.unread) > 0)
        .map((chat) => ({
          leagueId: chat.leagueId,
          leagueName: chat.leagueName,
          displayName: chat.displayName,
          count: chat.unread,
        }));
      if (openDivisionId) {
        nextDivisionUnread = nextDivisionUnread.filter((item) => Number(item.leagueId) !== Number(openDivisionId));
      }
    } catch {
      nextDivisionUnread = state.divisionChatUnread || [];
      nextDivisionChats = state.divisionChats || [];
    }
    const divisionChanged =
      JSON.stringify(nextDivisionUnread) !== JSON.stringify(state.divisionChatUnread || []) ||
      JSON.stringify(nextDivisionChats.map((chat) => `${chat.leagueId}:${chat.unread}`)) !==
        JSON.stringify((state.divisionChats || []).map((chat) => `${chat.leagueId}:${chat.unread}`));
    let nextMainUnread = state.mainChatUnread || 0;
    try {
      if (canOpenMainChat()) {
        const listed = await api("/api/main-chat?summary=1");
        if (gen !== chatPollGen) return;
        nextMainUnread = openMainChat ? 0 : Number(listed.chat?.unread || 0);
      } else {
        nextMainUnread = 0;
      }
    } catch {
      nextMainUnread = state.mainChatUnread || 0;
    }
    const mainChanged = Number(nextMainUnread) !== Number(state.mainChatUnread || 0);
    if (!popupChanged && !alertsChanged && !divisionChanged && !mainChanged && chatNoticeKey(visible) === chatNoticeKey(state.chatUnread)) return;
    state.chatUnread = visible;
    state.statsAlerts = nextAlerts;
    state.divisionChatUnread = nextDivisionUnread;
    state.divisionChats = nextDivisionChats;
    state.mainChatUnread = nextMainUnread;
    render();
  } catch {
    /* leave the current notices in place */
  }
}
async function render() {
  if (state.rendering) {
    state.renderAgain = true;
    return;
  }
  state.rendering = true;
  stopChatWatch();
  stopTournamentWatch();
  clearWheelTimers();
  stopPodiumConfetti();
  const app = document.getElementById("app");
  const route = matchRoute(state.path + location.search);
  try {
    if ((state.path.split("?")[0] || "/") === "/apply") {
      go("/sign-up");
      return;
    }
    if (["dashboard", "matches", "admin", "dartcounter", "divisionchat", "mainchat"].includes(route[0]) && !state.user) {
      go("/sign-in");
      return;
    }
    if (route[0] === "admin" && !isStaff()) {
      go("/dashboard");
      return;
    }
    await loadNavTree();
    await loadStandingsTicker();
    await loadLeagueNotice();
    if (route[0] === "dartcounter" && !state.dartcounterSignIn) {
      go("/my-matches");
      return;
    }
    await loadNewsMeta();
    await loadTournamentBubble();
    await loadChatNotices();
    await loadStatsAlerts();
    if (route[0] !== "players") state.playerCard = null;
    const map = {
      home: pageHome,
      regionals: pageRegionals,
      regional: () => pageRegional(route[1]),
      league: () => pageLeague(route[1], route[2]),
      signin: () => pageSignIn(),
      signup: () => pageSignUp(),
      invite: () => pageInvite(),
      forgot: () => pageForgotPassword(),
      dashboard: pageDashboard,
      dartcounter: pageDartcounter,
      matches: pageMyMatches,
      player: () => pagePlayer(route[1]),
      rules: pageRules,
      about: () => pageAbout(),
      news: pageNews,
      players: pagePlayers,
      tournaments: pageTournaments,
      tournament: () => pageTournament(route[1]),
      admin: pageAdmin,
      divisionchat: () => pageDivisionChat(route[1]),
      mainchat: pageMainChat,
    };
    const routeKey = currentRouteKey();
    const inplace = Boolean(lastPaintedRoute) && lastPaintedRoute === routeKey && !honorHashScroll;
    const keepScroll = window.scrollY;
    app.innerHTML = await map[route[0]]();
    const fixtureId = new URLSearchParams(location.search).get("fixture");
    if (fixtureId) {
      const el = document.getElementById(`fixture-${fixtureId}`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const hash = location.hash.slice(1) || (location.pathname === "/contact" ? "contact" : "");
    if (hash && honorHashScroll) {
      if (!revealDeskSection(hash)) {
        const el = document.getElementById(hash);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } else if (inplace) {
      window.scrollTo(0, keepScroll);
    } else if (!hash) {
      window.scrollTo(0, 0);
    }
    lastPaintedRoute = routeKey;
    honorHashScroll = false;
    if (route[0] === "admin") {
      syncDeskJumpOffset();
      requestAnimationFrame(() => syncDeskJumpOffset());
      queueAdminScan();
    }
    document.querySelectorAll(".match-chat-log, .division-chat-log").forEach((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const divisionComposer = document.querySelector('.division-chat-composer textarea[name="body"]');
    if (divisionComposer && (state.divisionChatNotice || state.mainChatNotice)) {
      divisionComposer.focus({ preventScroll: true });
    }
    if (divisionComposer) renderMentionPicker(divisionComposer);
    document.querySelectorAll('form[data-form="POSTTOURNAMENT"]').forEach(syncTournamentForm);
    document.querySelectorAll('form[data-form="TOURNAMENTTEAMS"]').forEach(syncTeamForm);
    mountTournamentWheel();
    mountPodiumConfetti();
    startTournamentWatch();
    startChatWatch();
  } catch (err) {
    app.innerHTML = layout(`<div class="px-4 py-20 text-center sm:px-6"><p class="gold">${esc(err.message)}</p></div>`, { arena: true });
  } finally {
    state.rendering = false;
    if (state.renderAgain) {
      state.renderAgain = false;
      render();
    }
  }
}

document.addEventListener("keydown", (e) => {
  if (e.target?.matches?.("[data-mention-input]") && state.chatMention?.choices?.length) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const count = state.chatMention.choices.length;
      const delta = e.key === "ArrowDown" ? 1 : -1;
      state.chatMention.index = (Number(state.chatMention.index) + delta + count) % count;
      renderMentionPicker(e.target);
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      applyMentionChoice(state.chatMention.index || 0);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      hideMentionPicker();
      return;
    }
  }
  if (e.key === "Enter" && !e.shiftKey && e.target?.matches?.('.division-chat-composer textarea[name="body"]')) {
    e.preventDefault();
    e.target.form?.requestSubmit();
    return;
  }
  if (e.key === "Escape" && state.chatMenuOpen) {
    state.chatMenuOpen = false;
    render();
    return;
  }
  if (e.key === "Escape" && state.chatSettingsOpen) {
    state.chatSettingsOpen = false;
    render();
    return;
  }
  if (e.key === "Escape" && state.menu) {
    state.menu = false;
    render();
    return;
  }
  if (e.key !== "Escape") return;
  if (state.playerCard) {
    state.playerCard = null;
    render();
    return;
  }
  if (!state.chatOpen) return;
  state.chatOpen = null;
  state.chatPopup = null;
  state.chatPopupError = "";
  state.chatNotice = "";
  render();
});

document.addEventListener("click", async (e) => {
  const deskTabBtn = e.target.closest("[data-desk-tab-btn]");
  if (deskTabBtn) {
    e.preventDefault();
    setDeskTab(deskTabBtn.getAttribute("data-desk-tab-btn"));
    const tabs = document.querySelector(".desk-tabs");
    if (tabs) {
      const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--site-nav-offset")) || 72;
      const top = tabs.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
    return;
  }
  const mentionPick = e.target.closest("[data-act=pick-mention]");
  if (mentionPick) {
    e.preventDefault();
    applyMentionChoice(Number(mentionPick.dataset.index) || 0);
    return;
  }
  if (e.target.closest("[data-act=toggle-chat-settings]")) {
    e.preventDefault();
    state.chatSettingsOpen = !state.chatSettingsOpen;
    render();
    return;
  }
  if (e.target.closest("[data-act=toggle-chat-menu]")) {
    e.preventDefault();
    state.chatMenuOpen = !state.chatMenuOpen;
    render();
    return;
  }
  if (state.chatMenuOpen && !e.target.closest("[data-chat-menu]")) {
    state.chatMenuOpen = false;
    if (!e.target.closest("a[href]")) {
      render();
      return;
    }
  }
  const openPlayerCard = e.target.closest("[data-act=open-player-card]");
  if (openPlayerCard) {
    e.preventDefault();
    state.playerCard = { id: Number(openPlayerCard.dataset.id), flipped: false };
    render();
    return;
  }
  if (e.target.closest("[data-act=close-player-card]")) {
    e.preventDefault();
    state.playerCard = null;
    render();
    return;
  }
  const flipPlayerCard = e.target.closest("[data-act=flip-player-card]");
  if (flipPlayerCard) {
    e.preventDefault();
    if (state.playerCard) state.playerCard = { ...state.playerCard, flipped: !state.playerCard.flipped };
    render();
    return;
  }
  const podiumPick = e.target.closest("[data-act=podium-pick]");
  if (podiumPick) {
    e.preventDefault();
    state.podiumEventId = Number(podiumPick.dataset.id);
    render();
    return;
  }
  const pushEnable = e.target.closest("[data-act=push-enable]");
  if (pushEnable) {
    e.preventDefault();
    try {
      await enableThisPhoneAlerts();
    } catch (err) {
      state.error = err.message || "Could not enable alerts";
      state.notice = "";
      render();
    }
    return;
  }
  const pushStop = e.target.closest("[data-act=push-stop]");
  if (pushStop) {
    e.preventDefault();
    try {
      await stopThisPhoneAlerts();
    } catch (err) {
      state.error = err.message || "Could not stop alerts";
      state.notice = "";
      render();
    }
    return;
  }
  const intentBtn = e.target.closest('form[data-form="DROPLEAGUE"] button[name="intent"]');
  if (intentBtn) {
    const form = intentBtn.closest("form");
    let hidden = form?.querySelector('input[type="hidden"][name="intent"]');
    if (form && !hidden) {
      hidden = document.createElement("input");
      hidden.type = "hidden";
      hidden.name = "intent";
      form.appendChild(hidden);
    }
    if (hidden) hidden.value = intentBtn.value;
  }
  const fmtBtn = e.target.closest("[data-act=news-fmt]");
  if (fmtBtn) {
    e.preventDefault();
    applyNewsToolbar(fmtBtn.closest("form")?.querySelector("textarea[name=body]"), fmtBtn.dataset.fmt);
    return;
  }
  const emojiToggle = e.target.closest("[data-act=news-emoji-toggle]");
  if (emojiToggle) {
    e.preventDefault();
    const picker = emojiToggle.closest(".news-emoji-wrap")?.querySelector("[data-news-emoji-picker]");
    if (!picker) return;
    const open = picker.classList.contains("hidden");
    document.querySelectorAll("[data-news-emoji-picker]").forEach((el) => el.classList.add("hidden"));
    document.querySelectorAll("[data-act=news-emoji-toggle]").forEach((el) => el.setAttribute("aria-expanded", "false"));
    if (open) {
      picker.classList.remove("hidden");
      emojiToggle.setAttribute("aria-expanded", "true");
    }
    return;
  }
  const emojiBtn = e.target.closest("[data-act=news-emoji]");
  if (emojiBtn) {
    e.preventDefault();
    applyNewsToolbar(emojiBtn.closest("form")?.querySelector("textarea[name=body]"), "emoji", emojiBtn.dataset.emoji);
    emojiBtn.closest(".news-emoji-wrap")?.querySelector("[data-news-emoji-picker]")?.classList.add("hidden");
    emojiBtn.closest(".news-emoji-wrap")?.querySelector("[data-act=news-emoji-toggle]")?.setAttribute("aria-expanded", "false");
    return;
  }
  if (!e.target.closest(".news-emoji-wrap")) {
    document.querySelectorAll("[data-news-emoji-picker]").forEach((el) => el.classList.add("hidden"));
    document.querySelectorAll("[data-act=news-emoji-toggle]").forEach((el) => el.setAttribute("aria-expanded", "false"));
  }
  const openChat = e.target.closest("[data-act=open-chat]");
  if (openChat) {
    e.preventDefault();
    openFixtureChat(openChat.dataset.id);
    return;
  }
  if (e.target.closest("[data-act=close-chat]")) {
    e.preventDefault();
    state.chatOpen = null;
    state.chatPopup = null;
    state.chatPopupError = "";
    state.chatNotice = "";
    render();
    return;
  }
  const toggle = e.target.closest("[data-act=toggle-password]");
  if (toggle) {
    e.preventDefault();
    const wrap = toggle.closest(".password-wrap");
    const input = wrap?.querySelector("input");
    if (!input) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    toggle.textContent = show ? "Hide" : "Show";
    toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
    return;
  }
  const editFixture = e.target.closest("[data-act=edit-fixture]");
  if (editFixture) {
    e.preventDefault();
    const id = Number(editFixture.dataset.id);
    state.editingFixtureId = Number(state.editingFixtureId) === id ? null : id;
    state.deskFolds = { ...(state.deskFolds || {}), "manage-fixtures": true };
    render();
    return;
  }
  const noticeFixture = e.target.closest("[data-act=notice-fixture]");
  if (noticeFixture) {
    e.preventDefault();
    const id = Number(noticeFixture.dataset.id);
    state.noticeFixtureId = Number(state.noticeFixtureId) === id ? null : id;
    const fold = noticeFixture.closest("[data-notice-league-id]");
    if (fold) {
      const leagueId = Number(fold.getAttribute("data-notice-league-id"));
      const cur = Array.isArray(state.noticeLeagueOpenIds) ? state.noticeLeagueOpenIds.map(Number) : [];
      state.noticeLeagueOpenIds = [...new Set([...cur, leagueId])];
    }
    state.deskFolds = { ...(state.deskFolds || {}), "fixture-notices": true };
    render();
    return;
  }
  const movePool = e.target.closest("[data-act=move-avg-pool]");
  if (movePool) {
    e.preventDefault();
    const row = movePool.closest("[data-pool-player]");
    const board = movePool.closest("[data-avg-pools]");
    const to = movePool.dataset.to === "low" ? "low" : "high";
    const list = board?.querySelector(`[data-pool-list="${to}"]`);
    if (!row || !list) return;
    const next = to === "high" ? "low" : "high";
    movePool.dataset.to = next;
    movePool.textContent = avgPoolMoveLabel(to);
    list.appendChild(row);
    syncAvgPools(board);
    return;
  }
  const addTeam = e.target.closest("[data-act=add-team-card]");
  if (addTeam) {
    e.preventDefault();
    addTeamCard(addTeam.closest("form"));
    return;
  }
  const removeTeam = e.target.closest("[data-act=remove-team-card]");
  if (removeTeam) {
    e.preventDefault();
    const form = removeTeam.closest("form");
    removeTeam.closest("[data-team-card]")?.remove();
    const board = form?.querySelector("[data-team-cards]");
    if (board && !board.querySelector("[data-team-card]")) {
      board.innerHTML = `<p class="text-sm text-muted" data-team-empty>No team cards yet. Add a blank team or make even teams.</p>`;
    }
    syncTeamForm(form);
    return;
  }
  const addPool = e.target.closest("[data-act=add-pool]");
  if (addPool) {
    e.preventDefault();
    const form = addPool.closest("form");
    const list = form?.querySelector("[data-pool-builder-list]");
    const sample = list?.querySelector("[data-pool]");
    if (!list || !sample) return;
    const next = sample.cloneNode(true);
    const count = list.querySelectorAll("[data-pool]").length + 1;
    const name = next.querySelector("[data-pool-name]");
    if (name) {
      name.value = `Pool ${count}`;
      name.setAttribute("aria-label", `Pool ${count} name`);
    }
    next.querySelectorAll("[data-pool-league]").forEach((box) => {
      box.checked = false;
    });
    list.appendChild(next);
    syncTournamentForm(form);
    return;
  }
  const removePool = e.target.closest("[data-act=remove-pool]");
  if (removePool) {
    e.preventDefault();
    const form = removePool.closest("form");
    if ((form?.querySelectorAll("[data-pool]") || []).length <= 2) {
      window.alert("Keep at least two pools.");
      return;
    }
    removePool.closest("[data-pool]")?.remove();
    return;
  }
  const editTournament = e.target.closest("[data-act=edit-tournament]");
  if (editTournament) {
    e.preventDefault();
    const id = Number(editTournament.dataset.id);
    state.editingTournamentId = Number(state.editingTournamentId) === id ? null : id;
    render();
    return;
  }
  const editDivision = e.target.closest("[data-act=edit-division]");
  if (editDivision) {
    e.preventDefault();
    const id = Number(editDivision.dataset.id);
    state.editingDivisionId = Number(state.editingDivisionId) === id ? null : id;
    const fold = editDivision.closest("[data-structure-id]");
    if (fold) rememberStructureOpen(fold.getAttribute("data-structure-id"));
    state.deskFolds = { ...(state.deskFolds || {}), regions: true };
    await render();
    document.querySelector(".structure-div-edit input")?.focus();
    return;
  }
  const pick = e.target.closest("[data-act=pick-result]");
  if (pick) {
    e.preventDefault();
    state.selectedResultId = Number(pick.dataset.id);
    render();
    return;
  }
  const joinLink = e.target.closest("[data-act=join-link]");
  if (joinLink) {
    // Native target=_blank opens Messenger. Do not cancel the click or rebuild
    // the page: a scripted popup was blocked on phones, so the card only
    // recorded a request and the chat never opened.
    markJoinLinkOpened(joinLink.dataset.link);
    refreshJoinCommunityControls();
    return;
  }
  const skipCommunity = e.target.closest("[data-act=skip-community]");
  if (skipCommunity) {
    e.preventDefault();
    try {
      await finishCommunityJoin("/dashboard");
    } catch (err) {
      state.error = err.message || "Could not continue";
      render();
    }
    return;
  }
  const copyInvite = e.target.closest("[data-act=copy-invite]");
  if (copyInvite) {
    e.preventDefault();
    const url = inviteUrl();
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = copyInvite.closest("div")?.querySelector(".invite-url") || document.querySelector(".invite-url");
      if (input) {
        input.focus();
        input.select();
        try {
          document.execCommand("copy");
        } catch {
          /* ignore */
        }
      }
    }
    state.inviteCopied = true;
    keepHubFold("hub-invite");
    render();
    return;
  }
  const a = e.target.closest("a");
  if (a && isInternalNav(a)) {
    const next = new URL(a.href);
    if (next.pathname === location.pathname && next.hash) {
      e.preventDefault();
      state.menu = false;
      if (!revealDeskSection(next.hash.slice(1))) {
        const target = document.getElementById(next.hash.slice(1));
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      history.replaceState({}, "", next.pathname + next.search + next.hash);
      honorHashScroll = false;
      return;
    }
    e.preventDefault();
    go(a.pathname + a.search + a.hash);
    return;
  }
  if (e.target.closest("[data-act=open-menu]")) {
    state.menu = true;
    render();
  }
  if (e.target.closest("[data-act=close-menu]")) {
    state.menu = false;
    render();
  }
  if (e.target.closest("[data-act=toggle-notice]")) {
    state.noticeOpen = !state.noticeOpen;
    render();
  }
  if (e.target.closest("[data-act=logout]")) {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {}
    clearToken();
    state.user = null;
    go("/");
  }
  const faq = e.target.closest("[data-faq]");
  if (faq) {
    const body = faq.querySelector(".faq-a");
    if (body) body.classList.toggle("hidden");
  }
  const regionBtn = e.target.closest("[data-act=signup-region]");
  if (regionBtn) {
    state.signup.regional = regionBtn.dataset.region;
    state.error = "";
    render();
  }
  if (e.target.closest("[data-act=signup-back]")) {
    const form = e.target.closest("form");
    if (form) Object.assign(state.signup, Object.fromEntries(new FormData(form).entries()));
    state.signup.step = Math.max(1, (state.signup.step || 1) - 1);
    state.error = "";
    render();
    return;
  }
  if (e.target.closest("[data-act=reset-email-again]")) {
    e.preventDefault();
    state.reset = { email: state.reset?.email || "", sent: false };
    state.error = "";
    state.notice = "";
    render();
  }
});

document.addEventListener("input", (e) => {
  if (e.target.dataset.numeric === "avg") {
    e.target.value = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
  }
  if (e.target.matches("textarea.news-body-input")) {
    refreshNewsPreview(e.target.closest("form"));
  }
  const chatForm = e.target.closest("form[data-form=MATCHCHAT]");
  if (chatForm && e.target.name === "body") {
    state.chatDrafts = { ...(state.chatDrafts || {}), [chatForm.dataset.id]: e.target.value };
  }
  const divisionChatForm = e.target.closest("form[data-form=DIVISIONCHAT]");
  if (divisionChatForm && e.target.name === "body") {
    state.divisionChatDrafts = { ...(state.divisionChatDrafts || {}), [divisionChatForm.dataset.id]: e.target.value };
  }
  const mainChatForm = e.target.closest("form[data-form=MAINCHAT]");
  if (mainChatForm && e.target.name === "body") {
    state.mainChatDraft = e.target.value;
  }
  if (e.target.matches?.("[data-mention-input]")) {
    state.chatMention = { ...(state.chatMention || {}), index: 0 };
    renderMentionPicker(e.target);
  }
});

document.addEventListener("change", async (e) => {
  const postField = e.target.closest('form[data-form="POSTTOURNAMENT"] input, form[data-form="POSTTOURNAMENT"] select');
  if (postField) {
    const form = postField.closest("form");
    if (postField.matches("[data-pool-league]") && postField.checked) {
      form.querySelectorAll("[data-pool-league]").forEach((other) => {
        if (other !== postField && other.value === postField.value) other.checked = false;
      });
    }
    syncTournamentForm(form);
  }
  const teamSlot = e.target.closest("[data-team-slot]");
  if (teamSlot) syncTeamForm(teamSlot.closest("form"));
  const fixtureWeek = e.target.closest("[data-act=fixture-week]");
  if (fixtureWeek) {
    const params = new URLSearchParams({ tab: "fixtures" });
    if (fixtureWeek.value) params.set("week", fixtureWeek.value);
    go(`/regionals/${fixtureWeek.dataset.slug}/leagues/${fixtureWeek.dataset.league}?${params}`);
    return;
  }
  const overrideLeague = e.target.closest("[data-act=override-league]");
  if (overrideLeague) {
    state.overrideLeagueId = overrideLeague.value;
    state.overrideFixtureId = null;
    state.deskFolds = { ...(state.deskFolds || {}), "overwrite-stats": true };
    render();
    return;
  }
  const overrideMatch = e.target.closest("[data-act=override-match]");
  if (overrideMatch) {
    state.overrideFixtureId = Number(overrideMatch.value) || null;
    state.deskFolds = { ...(state.deskFolds || {}), "overwrite-stats": true };
    render();
    return;
  }
  const fixtureField = e.target.closest("[data-act=fixture-mode], [data-act=fixture-league]");
  if (fixtureField) {
    const form = fixtureField.closest("form");
    if (!form) return;
    const fd = Object.fromEntries(new FormData(form).entries());
    const prev = state.fixtureBuilder || {};
    const leagueChanged = String(fd.leagueId || "") !== String(prev.leagueId || "");
    state.fixtureBuilder = {
      mode: fd.mode === "individual" ? "individual" : "season",
      leagueId: fd.leagueId || "",
      season: fd.season || prev.season || "1",
      startDate: fd.startDate || prev.startDate || "",
      week: fd.week || prev.week || "1",
      date: fd.date || prev.date || "",
      doubleRound: Boolean(fd.doubleRound),
      replaceScheduled: Boolean(fd.replaceScheduled),
      skipVisitorAccept: Boolean(fd.skipVisitorAccept),
      homeId: leagueChanged ? "" : fd.homeId || prev.homeId || "",
      awayId: leagueChanged ? "" : fd.awayId || prev.awayId || "",
    };
    render();
    return;
  }
  const input = e.target.closest("input[data-draft-slot]");
  if (!input || input.type !== "file") return;
  const file = input.files?.[0];
  const id = Number(input.dataset.draftId);
  const slot = Number(input.dataset.draftSlot);
  if (!id || !(slot === 1 || slot === 2)) return;
  if (!state.shotDrafts) state.shotDrafts = {};
  if (!file) {
    state.shotDrafts[id] = { ...(state.shotDrafts[id] || {}), [slot]: null };
    render();
    return;
  }
  try {
    const image = await fileToDataUrl(file);
    state.shotDrafts[id] = { ...(state.shotDrafts[id] || {}), [slot]: image };
    state.error = "";
    render();
  } catch (err) {
    state.error = err.message || "Could not read that photo";
    render();
  }
});

document.addEventListener("submit", async (e) => {
  const form = e.target.closest("form[data-form]");
  if (!form) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(form).entries());
  if (e.submitter?.name && fd[e.submitter.name] == null) fd[e.submitter.name] = e.submitter.value;
  const kind = form.dataset.form;
  try {
    if (kind === "SIGN IN") {
      const remember = form.querySelector('input[name="remember"]')?.checked === true;
      const d = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ ...fd, remember }) });
      storeToken(d.token, remember || d.remember === true);
      state.user = d.user;
      syncTimezone();
      go(afterAuthPath(d.user));
    } else if (kind === "SEND RESET CODE") {
      const email = String(fd.email || "").trim();
      await api("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
      state.reset = { email, sent: true };
      state.notice = "If that email is registered, we sent a 6-digit reset code. Enter it below with a new password.";
      state.error = "";
      render();
    } else if (kind === "SAVE NEW PASSWORD") {
      if (String(fd.newPassword || "") !== String(fd.confirmPassword || "")) {
        state.error = "New password and confirmation do not match.";
        render();
        return;
      }
      const d = await api("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ email: fd.email, code: fd.code, newPassword: fd.newPassword }),
      });
      storeToken(d.token, true);
      state.user = d.user;
      state.reset = { email: "", sent: false };
      syncTimezone();
      const dest = afterAuthPath(d.user);
      history.pushState({}, "", dest);
      state.path = dest;
      state.menu = false;
      state.error = "";
      state.notice = "Password updated. You’re signed in.";
      honorHashScroll = true;
      render();
    } else if (kind === "SIGNUP") {
      Object.assign(state.signup, fd);
      const step = Number(form.dataset.step || state.signup.step || 1);
      if (step === 1) {
        await api("/api/auth/check-signup", { method: "POST", body: JSON.stringify({ email: state.signup.email }) });
      }
      if (step === 2) {
        state.signup.regional = "international";
      }
      if (step === 3) {
        await api("/api/auth/check-signup", { method: "POST", body: JSON.stringify({ dartcounterName: state.signup.dartcounterName }) });
      }
      if (step === 5) {
        const avg = String(state.signup.avg || "").replace(/[^0-9.]/g, "");
        if (!avg) {
          state.error = "Enter your 3DA using numbers.";
          render();
          return;
        }
        state.signup.avg = avg;
        const d = await api("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ ...state.signup, timezone: BROWSER_TZ }),
        });
        storeToken(d.token, true);
        state.user = d.user;
        state.signup = { step: 1, name: "", email: "", password: "", regional: "", dartcounterName: "", nickname: "", avg: "", clicked: {} };
        go(afterAuthPath(d.user));
      } else {
        state.signup.step = step + 1;
        state.error = "";
        render();
      }
    } else if (kind === "JOINCOMMUNITY") {
      await finishCommunityJoin("/dashboard");
    } else if (kind === "CREATE ACCOUNT") {
      const d = await api("/api/auth/register", { method: "POST", body: JSON.stringify({ ...fd, timezone: BROWSER_TZ }) });
      storeToken(d.token, true);
      state.user = d.user;
      go(afterAuthPath(d.user));
    } else if (kind === "UPLOADBOTH" || kind === "UPLOAD") {
      const id = form.dataset.id;
      const draft = state.shotDrafts?.[id] || {};
      const image1 = draft[1];
      const image2 = draft[2];
      if (!image1 || !image2) throw new Error("Choose both screenshots and check the previews before submitting");
      await api(`/api/my-fixtures/${id}/screenshots`, { method: "POST", body: JSON.stringify({ image1, image2, ...fd }) });
      delete state.shotDrafts[id];
      state.notice = "Result submitted. The other player must verify these stats. After that an admin approves them onto the table.";
      render();
    } else if (kind === "SCANSTATS") {
      state.selectedResultId = Number(form.dataset.id);
      state.overrideFixtureId = Number(form.dataset.id);
      state.deskFolds = { ...(state.deskFolds || {}), "overwrite-stats": true };
      state.notice = "Scanning screenshots…";
      render();
      const overview = await api("/api/admin/overview");
      const fixture = overview.fixtures.find((f) => f.id === Number(form.dataset.id));
      if (!fixture) throw new Error("Fixture not found");
      const extracted = await ocrFixtureStats(fixture);
      if (extracted?._empty) throw new Error("Could not read any text from those screenshots. Enter the stats by hand.");
      await api(`/api/my-fixtures/${form.dataset.id}/extracted-stats`, { method: "POST", body: JSON.stringify(extracted || {}) });
      if (!hasNumericExtracted(extracted)) throw new Error("Read text from the screenshots but could not map it to the fields. Enter the stats by hand from the shots.");
      state.selectedResultId = fixture.id;
      state.notice = "Stats extracted. Check every number, then verify to add them to the table.";
      render();
    } else if (kind === "MATCHCHAT") {
      const text = String(fd.body || "").trim();
      if (!text) throw new Error("Write a message first");
      const data = await api(`/api/fixtures/${form.dataset.id}/chat`, { method: "POST", body: JSON.stringify({ body: text }) });
      if (state.chatDrafts) delete state.chatDrafts[form.dataset.id];
      state.chatOpen = Number(form.dataset.id);
      state.chatPopup = data.chat;
      state.chatPopupError = "";
      consumeShownChats([data.chat]);
      state.chatNotice = inThisMatch(data.chat)
        ? "Message sent. Your opponent has been notified."
        : "Message sent. Both players have been notified.";
      render();
    } else if (kind === "CHATNOTIFY") {
      const notify = fd.notify === "mentions" ? "mentions" : "all";
      if (form.dataset.kind === "main") {
        const data = await api("/api/main-chat/settings", { method: "POST", body: JSON.stringify({ notify }) });
        state.mainChat = data.chat;
        state.mainChatNotice = notify === "mentions" ? "Main chat will notify you only when you are tagged." : "Main chat will notify you of new messages.";
      } else {
        const data = await api(`/api/division-chats/${form.dataset.id}/settings`, { method: "POST", body: JSON.stringify({ notify }) });
        state.divisionChat = data.chat;
        state.divisionChatNotice = notify === "mentions" ? "This chat will notify you only when you are tagged." : "This chat will notify you of new messages.";
      }
      state.chatSettingsOpen = false;
      render();
    } else if (kind === "DIVISIONCHAT") {
      const text = String(fd.body || "").trim();
      if (!text) throw new Error("Write a message first");
      const data = await api(`/api/division-chats/${form.dataset.id}`, { method: "POST", body: JSON.stringify({ body: text }) });
      if (state.divisionChatDrafts) delete state.divisionChatDrafts[form.dataset.id];
      state.divisionChat = data.chat;
      state.divisionChatError = "";
      state.divisionChatNotice = "Message sent.";
      state.divisionChatUnread = (state.divisionChatUnread || []).filter((item) => Number(item.leagueId) !== Number(form.dataset.id));
      render();
    } else if (kind === "MAINCHAT") {
      const text = String(fd.body || "").trim();
      if (!text) throw new Error("Write a message first");
      const data = await api("/api/main-chat", { method: "POST", body: JSON.stringify({ body: text }) });
      state.mainChatDraft = "";
      state.mainChat = data.chat;
      state.mainChatError = "";
      state.mainChatNotice = "Message sent.";
      state.mainChatUnread = 0;
      render();
    } else if (kind === "PROPOSE") {
      await api(`/api/fixtures/${form.dataset.id}/propose`, { method: "POST", body: JSON.stringify({ ...fd, tz: BROWSER_TZ }) });
      state.notice = "Date and time proposed. The visiting player must accept it before the result can be submitted.";
      render();
    } else if (kind === "ACCEPTTIME") {
      await api(`/api/fixtures/${form.dataset.id}/accept-time`, { method: "POST", body: "{}" });
      state.notice = "Kickoff time agreed. Either player can now submit screenshots and stats.";
      render();
    } else if (kind === "VERIFYSTATS") {
      await api(`/api/fixtures/${form.dataset.id}/verify-stats`, { method: "POST", body: "{}" });
      state.notice = "Stats verified. A division admin will approve them onto the league table.";
      render();
    } else if (kind === "DISPUTESTATS") {
      await api(`/api/fixtures/${form.dataset.id}/dispute-stats`, { method: "POST", body: JSON.stringify(fd) });
      state.notice = "Result sent back. Either player can submit screenshots and stats again.";
      render();
    } else if (kind === "GENERATE" || (kind === "FIXTURES" && fd.mode !== "individual")) {
      const d = await api("/api/admin/fixtures/generate", { method: "POST", body: JSON.stringify(fd) });
      state.notice = `Generated ${d.created} fixture${d.created === 1 ? "" : "s"} across ${d.weeks} week${d.weeks === 1 ? "" : "s"}${d.skipped ? ` (${d.skipped} already existed)` : ""}.`;
      render();
    } else if (kind === "HEADADMIN") {
      await api("/api/admin/assign-head-admin", { method: "POST", body: JSON.stringify(fd) });
      state.notice = "Head Admin assigned.";
      render();
    } else if (kind === "CONFIRM") {
      await api(`/api/admin/fixtures/${form.dataset.id}/result`, { method: "POST", body: JSON.stringify(fd) });
      state.selectedResultId = null;
      state.notice = "Approved. Match stats are now on the league table.";
      render();
    } else if (kind === "ASSIGN") {
      await api("/api/admin/assign-admin", { method: "POST", body: JSON.stringify(fd) });
      state.notice = "Division Admin assigned.";
      render();
    } else if (kind === "OWNER") {
      await api("/api/admin/assign-owner", { method: "POST", body: JSON.stringify(fd) });
      state.notice = "Owner added.";
      render();
    } else if (kind === "REVOKE" || kind === "REMOVE ADMIN") {
      const res = await api("/api/admin/revoke-admin", { method: "POST", body: JSON.stringify({ userId: form.dataset.id, role: form.dataset.role, leagueId: form.dataset.league }) });
      if (res.pending) {
        state.notice =
          form.dataset.role === "owner"
            ? "Owner removal requested. It takes effect only after that owner approves it."
            : "Division Admin removal requested. An owner must approve it before it takes effect.";
      } else {
        state.notice = form.dataset.role === "head_admin" ? "Head Admin role removed. Other roles were kept." : "Division Admin role removed for that league. Other roles were kept.";
      }
      render();
    } else if (kind === "APPROVE") {
      await api(`/api/admin/approvals/${form.dataset.id}/approve`, { method: "POST", body: "{}" });
      state.notice = "Request approved.";
      // Approving can change your own roles (e.g. an owner approving their own
      // removal), so refresh the current user before re-rendering.
      try {
        const me = await api("/api/auth/me");
        state.user = me.user;
      } catch {
        /* keep existing user if refresh fails */
      }
      render();
    } else if (kind === "REJECT") {
      await api(`/api/admin/approvals/${form.dataset.id}/reject`, { method: "POST", body: "{}" });
      state.notice = "Request dismissed.";
      render();
    } else if (kind === "PROFILE") {
      const d = await api("/api/account/profile", { method: "POST", body: JSON.stringify(fd) });
      state.user = d.user;
      keepHubFold("player-profile");
      state.notice = "Profile saved.";
      render();
    } else if (kind === "CONNECTDC") {
      const d = await api("/api/dartcounter/connect", { method: "POST", body: JSON.stringify({ email: fd.email, password: fd.password }) });
      if (d.user) state.user = d.user;
      state.notice = d.dartcounter?.status === "needs_reconnect" ? "Reconnect DartCounter." : "DartCounter connected. Confirm your profile, then sync matches.";
      render();
    } else if (kind === "DISCONNECTDC") {
      const d = await api("/api/dartcounter/disconnect", { method: "POST", body: "{}" });
      if (d.user) state.user = d.user;
      state.notice = "DartCounter disconnected. Your password was never stored.";
      render();
    } else if (kind === "SYNCDC") {
      if (state.dcSyncing) return;
      state.dcSyncing = true;
      state.error = "";
      state.notice = "Checking agreed league matches…";
      render();
      let imported = 0;
      let updated = 0;
      let skipped = 0;
      let last = {};
      try {
        for (let i = 0; i < 200; i += 1) {
          last = await api("/api/dartcounter/sync", { method: "POST", body: "{}" });
          imported += last.imported || 0;
          updated += last.updated || 0;
          skipped += last.skipped || 0;
          if (last.user) state.user = last.user;
          if (last.needsReconnect) {
            state.notice = "Reconnect DartCounter. Your saved login expired.";
            break;
          }
          if (last.error && last.done) {
            state.notice = last.error;
            break;
          }
          state.notice = last.message
            ? last.message
            : last.done
              ? `Check finished. Recorded ${imported}, updated ${updated}.`
              : `Checking agreed matches… ${last.remaining || 0} left.`;
          if (last.done) break;
        }
      } finally {
        state.dcSyncing = false;
      }
      render();
    } else if (kind === "JOINLEAGUE") {
      const d = await api("/api/account/league-request", { method: "POST", body: JSON.stringify({ kind: "join", regionalId: fd.regionalId, note: fd.note }) });
      state.user = d.user;
      keepHubFold("player-profile");
      state.notice = "Request sent to every admin and owner. They will place you in the second league.";
      render();
    } else if (kind === "DROPLEAGUE") {
      const all = fd.leagueId === "all";
      const injury = fd.intent === "injury";
      if (
        !window.confirm(
          injury
            ? all
              ? "Ask every admin and owner to place you on the injured list for all leagues? You stay in the division. Your fixtures become a vacancy once they confirm."
              : "Ask every admin and owner to place you on the injured list for this league? You stay in the division. Your fixtures become a vacancy once they confirm."
            : all
              ? "Ask every admin and owner to withdraw you from all leagues? You stay in them until they confirm."
              : "Ask every admin and owner to withdraw you from this league? You stay in it until they confirm."
        )
      ) {
        return;
      }
      const requestKind = injury ? "injury" : "drop";
      const d = await api("/api/account/league-request", {
        method: "POST",
        body: JSON.stringify(all ? { kind: requestKind, scope: "all", note: fd.note } : { kind: requestKind, leagueId: fd.leagueId, note: fd.note }),
      });
      state.user = d.user;
      state.notice = injury
        ? all
          ? "Injured-list request sent to every admin and owner for all of your leagues. You stay in the division until they confirm."
          : "Injured-list request sent to every admin and owner. You stay in the division until they confirm."
        : all
          ? "Withdraw request sent to every admin and owner for all of your leagues."
          : "Withdraw request sent to every admin and owner.";
      keepHubFold("player-profile");
      render();
    } else if (kind === "CANCELLEAGUE") {
      const d = await api("/api/account/league-request/cancel", { method: "POST", body: JSON.stringify({ id: fd.id }) });
      state.user = d.user;
      keepHubFold("player-profile");
      state.notice = "Request cancelled.";
      render();
    } else if (kind === "LEAGUERESOLVE") {
      const d = await api("/api/admin/league-requests/resolve", { method: "POST", body: JSON.stringify({ id: fd.id, action: fd.action }) });
      const byeCount = Number(d.byes) || 0;
      const byeNote = `${byeCount} unplayed match${byeCount === 1 ? " is a bye" : "es are byes"}`;
      state.notice =
        fd.action === "done"
          ? d.kind === "injury"
            ? byeCount
              ? `Placed on the injured list. Their fixtures are now a vacancy (${byeCount} unplayed). They stay in the division.`
              : "Placed on the injured list. They stay in the division."
            : byeCount
              ? `Player dropped. ${byeNote} until someone is placed in that division.`
              : "Player dropped from the requested league(s)."
          : "Request dismissed.";
      render();
    } else if (kind === "INJURE") {
      const d = await api("/api/admin/injury", { method: "POST", body: JSON.stringify(fd) });
      const byeCount = Number(d.byes) || 0;
      state.notice = byeCount
        ? `Placed on the injured list. Their fixtures are now a vacancy (${byeCount} unplayed). They stay in the division.`
        : "Placed on the injured list. They stay in the division.";
      render();
    } else if (kind === "CLEARINJURY") {
      const d = await api("/api/admin/injury/clear", { method: "POST", body: JSON.stringify(fd) });
      const restored = Number(d.restored) || 0;
      state.notice = restored
        ? `Returned from the injured list. ${restored} match${restored === 1 ? "" : "es"} restored.`
        : "Returned from the injured list.";
      render();
    } else if (kind === "STAFFPROFILE") {
      const d = await api("/api/account/staff-profile", {
        method: "POST",
        body: JSON.stringify(fd),
      });
      state.user = d.user;
      keepHubFold("hub-contact");
      state.notice = "Contact card saved. It is now on the About Us page.";
      render();
    } else if (kind === "ACCOUNT") {
      const d = await api("/api/account", { method: "POST", body: JSON.stringify(fd) });
      state.user = d.user;
      keepHubFold("hub-account");
      state.notice = "Account saved.";
      render();
    } else if (kind === "NOTIFY") {
      const emailOn = form.querySelector('input[name="email"]')?.checked === true;
      const smsOn = form.querySelector('input[name="sms"]')?.checked === true;
      const pushOn = form.querySelector('input[name="push"]')?.checked === true;
      const d = await api("/api/account/notifications", { method: "POST", body: JSON.stringify({ email: emailOn, sms: smsOn, push: pushOn }) });
      state.user = d.user;
      const parts = [];
      if (emailOn) parts.push("email");
      if (smsOn) parts.push("texts");
      if (pushOn) parts.push("lock-screen alerts");
      state.notice = parts.length ? `Saved. You'll get ${parts.join(", ")}.` : "Match alerts are off.";
      if (smsOn && !d.user?.phoneVerifiedAt) state.notice += " Texts start after you verify your number.";
      if (pushOn && !(Number(d.user?.pushDeviceCount) > 0)) state.notice += " Tap Enable alerts on this phone to register this browser.";
      keepHubFold("hub-alerts");
      render();
    } else if (kind === "PHONE") {
      const d = await api("/api/account/phone", { method: "POST", body: JSON.stringify({ phone: fd.phone }) });
      state.user = d.user;
      keepHubFold("hub-alerts");
      state.notice = d.dev
        ? "Number saved. Texting is not turned on yet, so no text was sent."
        : "We texted you a 6-digit code. It expires in 10 minutes.";
      render();
    } else if (kind === "PHONEVERIFY") {
      const d = await api("/api/account/phone/verify", { method: "POST", body: JSON.stringify({ code: fd.code }) });
      state.user = d.user;
      keepHubFold("hub-alerts");
      state.notice = "Phone number verified. You can turn on texts below.";
      render();
    } else if (kind === "PHONEREMOVE") {
      const d = await api("/api/account/phone/remove", { method: "POST", body: "{}" });
      state.user = d.user;
      keepHubFold("hub-alerts");
      state.notice = "Phone number removed. Texts are off.";
      render();
    } else if (kind === "AVATAR") {
      const file = form.querySelector('input[type="file"]')?.files?.[0];
      if (!file) throw new Error("Choose a photo");
      const image = await fileToAvatarDataUrl(file);
      const d = await api("/api/account/avatar", { method: "POST", body: JSON.stringify({ image }) });
      state.user = d.user;
      keepHubFold("player-profile");
      state.notice = "Profile picture updated.";
      render();
    } else if (kind === "SAVE" || kind === "RESULT") {
      throw new Error("Players upload a screenshot. Admins enter the official score.");
    } else if (kind === "PLACE") {
      const d = await api("/api/admin/place-player", { method: "POST", body: JSON.stringify(fd) });
      const titles = d.user?.leagueTitles || [];
      const seat = d.filledSeat;
      const placedIn = titles[titles.length - 1] || "that division";
      const seatNote = takenSeatNote(seat);
      if (seatNote) {
        state.notice = `Placed in ${placedIn}. ${seatNote}`;
      } else if ((d.user?.regionalIds || []).length > 1 && !d.fullyPlaced) {
        state.notice = `Placed in ${placedIn}. They can still be placed in their other league.`;
      } else {
        state.notice = "Player placed.";
      }
      render();
    } else if (kind === "ADD FIXTURE" || kind === "FIXTURE" || (kind === "FIXTURES" && fd.mode === "individual")) {
      await api("/api/admin/fixtures", { method: "POST", body: JSON.stringify(fd) });
      const bye = String(fd.homeId) === "bye" || String(fd.awayId) === "bye";
      state.notice = bye
        ? "Bye added for that week."
        : fd.skipVisitorAccept
          ? "Fixture created. Visitor accept is skipped for this match only."
          : "Fixture created.";
      render();
    } else if (kind === "FIXTURENOTICE") {
      const text = String(fd.text || "").trim();
      await api(`/api/admin/fixtures/${form.dataset.id}/notice`, { method: "POST", body: JSON.stringify({ text }) });
      const fold = form.closest("[data-notice-league-id]");
      if (fold) {
        const leagueId = Number(fold.getAttribute("data-notice-league-id"));
        const cur = Array.isArray(state.noticeLeagueOpenIds) ? state.noticeLeagueOpenIds.map(Number) : [];
        state.noticeLeagueOpenIds = [...new Set([...cur, leagueId])];
      }
      state.noticeFixtureId = text ? Number(form.dataset.id) : null;
      state.deskFolds = { ...(state.deskFolds || {}), "fixture-notices": true };
      state.notice = text ? "Fixture notice saved. Players can see it on that match." : "Fixture notice removed.";
      render();
    } else if (kind === "SKIPACCEPT") {
      await api(`/api/admin/fixtures/${form.dataset.id}/skip-accept`, { method: "POST", body: JSON.stringify(fd) });
      state.deskFolds = { ...(state.deskFolds || {}), "manage-fixtures": true };
      state.notice = fd.skipVisitorAccept === "1" ? "Visitor accept skipped for this match only." : "Visitor accept is required again for this match.";
      render();
    } else if (kind === "ADDPLAYER") {
      const d = await api("/api/admin/create-player", { method: "POST", body: JSON.stringify(fd) });
      const seat = d.filledSeat;
      const seatNote = takenSeatNote(seat);
      state.notice = seatNote ? `Player added. ${seatNote}` : "Player added.";
      render();
    } else if (kind === "UNPLACE") {
      const d = await api("/api/admin/unplace-player", { method: "POST", body: JSON.stringify(fd) });
      const byeCount = Number(d.byes) || 0;
      const byeNote = byeCount
        ? ` ${byeCount} unplayed match${byeCount === 1 ? " is a bye" : "es are byes"} until someone is placed in that division.`
        : "";
      state.notice = (fd.leagueId ? "Player removed from that league." : "Player removed from their leagues.") + byeNote;
      render();
    } else if (kind === "DELETEPLAYER") {
      if (!window.confirm("Delete this player? Their unplayed matches become byes until someone else is placed in the division. This cannot be undone.")) return;
      const d = await api("/api/admin/delete-player", { method: "POST", body: JSON.stringify(fd) });
      const byeCount = Number(d.byes) || 0;
      state.notice = byeCount
        ? `Player deleted. ${byeCount} unplayed match${byeCount === 1 ? " is a bye" : "es are byes"} until someone is placed in that division.`
        : "Player deleted.";
      render();
    } else if (kind === "DECLINESTATS") {
      await api(`/api/admin/fixtures/${form.dataset.id}/decline-stats`, { method: "POST", body: JSON.stringify({ note: fd.note || "" }) });
      state.selectedResultId = null;
      state.notice = "Stats declined. That fixture now has a resubmit request.";
      render();
    } else if (kind === "OVERRIDE" || kind === "SAVE STATS") {
      await api(`/api/admin/fixtures/${form.dataset.id}/result`, { method: "POST", body: JSON.stringify(fd) });
      state.overrideFixtureId = Number(form.dataset.id);
      state.deskFolds = { ...(state.deskFolds || {}), "overwrite-stats": true };
      state.notice = "Match stats saved. Table updated.";
      render();
    } else if (kind === "CLEARRESULT") {
      await api(`/api/admin/fixtures/${form.dataset.id}/clear`, { method: "POST", body: "{}" });
      state.overrideFixtureId = Number(form.dataset.id);
      state.deskFolds = { ...(state.deskFolds || {}), "overwrite-stats": true };
      state.notice = "Result cleared.";
      render();
    } else if (kind === "EDITFIXTURE") {
      await api(`/api/admin/fixtures/${form.dataset.id}`, { method: "POST", body: JSON.stringify(fd) });
      state.editingFixtureId = null;
      state.deskFolds = { ...(state.deskFolds || {}), "manage-fixtures": true };
      state.notice = "Fixture updated.";
      render();
    } else if (kind === "DELETEFIXTURE") {
      if (!window.confirm("Remove this match? This cannot be undone.")) return;
      await api(`/api/admin/fixtures/${form.dataset.id}/delete`, { method: "POST", body: "{}" });
      if (Number(state.overrideFixtureId) === Number(form.dataset.id)) state.overrideFixtureId = null;
      state.deskFolds = { ...(state.deskFolds || {}), "manage-fixtures": true, "overwrite-stats": deskFoldOpen("overwrite-stats") };
      state.notice = "Match deleted.";
      render();
    } else if (kind === "CLEARLEAGUE") {
      if (!window.confirm(`Delete all fixtures for the selected league${fd.season ? ` (season ${fd.season})` : ""}? This cannot be undone.`)) return;
      const res = await api("/api/admin/fixtures/clear-league", { method: "POST", body: JSON.stringify(fd) });
      state.overrideFixtureId = null;
      state.deskFolds = { ...(state.deskFolds || {}), "manage-fixtures": true };
      state.notice = `Removed ${res.removed} fixture${res.removed === 1 ? "" : "s"}.`;
      render();
    } else if (kind === "TESTEMAIL") {
      const res = await api("/api/admin/notifications/test", { method: "POST", body: "{}" });
      if (res.sent) state.notice = `Test email sent to ${res.to} via ${res.from}. Check your inbox (and spam).${res.warning ? ` Note: ${res.warning}` : ""}`;
      else if (res.dev) state.notice = "Email is NOT configured on the server (no EMAIL_API_KEY) — the message was only logged, not sent.";
      else state.notice = `Test email failed: ${res.error || "unknown error"} (from ${res.from}).${res.warning ? ` ${res.warning}` : ""}`;
      render();
    } else if (kind === "TESTSMS") {
      const res = await api("/api/admin/notifications/test-sms", { method: "POST", body: "{}" });
      if (res.sent) state.notice = `Test text sent from ${res.from}. Check your phone.`;
      else if (res.dev) state.notice = "Texting is NOT configured on the server (Twilio env vars missing) — the message was only logged, not sent.";
      else state.notice = res.error || "Test text failed.";
      render();
    } else if (kind === "TESTPUSH") {
      let endpoint = "";
      try {
        endpoint = await currentPushEndpoint();
      } catch {
        endpoint = "";
      }
      const res = await api("/api/admin/notifications/test-push", { method: "POST", body: JSON.stringify({ endpoint }) });
      if (res.sent) state.notice = "Test alert sent to this phone. Check the lock screen.";
      else if (res.dev) state.notice = "Phone alerts are NOT configured on the server (no VAPID keys) — the alert was only logged, not sent.";
      else state.notice = res.error || "Test alert failed.";
      render();
    } else if (kind === "PUBLISH" || kind === "NEWS") {
      await api("/api/admin/announcements", { method: "POST", body: JSON.stringify(fd) });
      state.notice = "Announcement posted.";
      render();
    } else if (kind === "ADDREGIONAL") {
      const res = await api("/api/admin/structure/regionals", { method: "POST", body: JSON.stringify({ name: fd.name, comingSoon: form.querySelector('input[name="comingSoon"]')?.checked === true }) });
      await loadNavTree(true);
      state.structureAddOpen = false;
      if (res.regional?.id) rememberStructureOpen(res.regional.id);
      state.notice = "Region added.";
      render();
    } else if (kind === "TOGGLEREGIONAL") {
      await api("/api/admin/structure/regionals/update", { method: "POST", body: JSON.stringify({ id: form.dataset.id, comingSoon: fd.comingSoon === "1" }) });
      await loadNavTree(true);
      rememberStructureOpen(form.dataset.id);
      state.notice = fd.comingSoon === "1" ? "Region marked coming soon." : "Region is now playable.";
      render();
    } else if (kind === "DELETEREGIONAL") {
      if (!window.confirm("Remove this region and all of its divisions? Players in those divisions are unplaced. This cannot be undone.")) return;
      await api("/api/admin/structure/regionals/delete", { method: "POST", body: JSON.stringify({ id: form.dataset.id }) });
      await loadNavTree(true);
      forgetStructureOpen(form.dataset.id);
      state.notice = "Region removed.";
      render();
    } else if (kind === "ADDLEAGUE") {
      await api("/api/admin/structure/leagues", { method: "POST", body: JSON.stringify({ regionalId: fd.regionalId, name: fd.name, format: fd.format }) });
      await loadNavTree(true);
      rememberStructureOpen(fd.regionalId);
      state.notice = "Division added.";
      render();
    } else if (kind === "DELETELEAGUE") {
      if (!window.confirm("Remove this division? Players in it are unplaced and its fixtures are deleted. This cannot be undone.")) return;
      await api("/api/admin/structure/leagues/delete", { method: "POST", body: JSON.stringify({ id: form.dataset.id }) });
      await loadNavTree(true);
      const fold = form.closest("[data-structure-id]");
      if (fold) rememberStructureOpen(fold.getAttribute("data-structure-id"));
      if (Number(state.editingDivisionId) === Number(form.dataset.id)) state.editingDivisionId = null;
      state.notice = "Division removed.";
      render();
    } else if (kind === "RENAMELEAGUE") {
      const name = String(fd.name || "").trim();
      await api("/api/admin/structure/leagues/update", { method: "POST", body: JSON.stringify({ id: form.dataset.id, name }) });
      await loadNavTree(true);
      const fold = form.closest("[data-structure-id]");
      if (fold) rememberStructureOpen(fold.getAttribute("data-structure-id"));
      state.deskFolds = { ...(state.deskFolds || {}), regions: true };
      state.editingDivisionId = null;
      state.notice = "Division renamed.";
      render();
    } else if (kind === "DELETENEWS") {
      if (!window.confirm("Delete this announcement? This cannot be undone.")) return;
      await api(`/api/admin/announcements/${form.dataset.id}/delete`, { method: "POST", body: "{}" });
      state.notice = "Announcement deleted.";
      render();
    } else if (kind === "POSTTOURNAMENT") {
      const posted = await api("/api/admin/tournaments", { method: "POST", body: JSON.stringify(tournamentPostPayload(form, fd)) });
      go(`/tournaments/${posted.tournament.id}`, "Tournament posted. Players can sign up from this page.");
    } else if (kind === "EDITTOURNAMENT") {
      await api(`/api/admin/tournaments/${form.dataset.id}/update`, { method: "POST", body: JSON.stringify({ ...fd, tz: BROWSER_TZ }) });
      state.editingTournamentId = null;
      state.error = "";
      state.notice = "Tournament updated.";
      render();
    } else if (kind === "DELETETOURNAMENT") {
      if (!window.confirm("Remove this tournament? Signups and the bracket will be deleted.")) return;
      await api(`/api/admin/tournaments/${form.dataset.id}/delete`, { method: "POST", body: "{}" });
      state.editingTournamentId = null;
      go("/tournaments", "Tournament removed.");
    } else if (kind === "TOURNAMENTSIGNUP") {
      await api(`/api/tournaments/${form.dataset.id}/signup`, { method: "POST", body: "{}" });
      state.error = "";
      state.notice = "You're signed up.";
      render();
    } else if (kind === "TOURNAMENTWITHDRAW") {
      if (!window.confirm("Leave this tournament?")) return;
      await api(`/api/tournaments/${form.dataset.id}/withdraw`, { method: "POST", body: "{}" });
      state.error = "";
      state.notice = "You left the tournament.";
      render();
    } else if (kind === "TOURNAMENTPARTNER") {
      const asked = await api(`/api/tournaments/${form.dataset.id}/partner`, { method: "POST", body: JSON.stringify(fd) });
      state.error = "";
      state.notice = asked.tournament?.me?.confirmedPartnerUserId ? "Partner confirmed." : "Partner request sent.";
      render();
    } else if (kind === "TOURNAMENTACCEPT") {
      await api(`/api/tournaments/${form.dataset.id}/partner/accept`, { method: "POST", body: JSON.stringify(fd) });
      state.error = "";
      state.notice = "Partner confirmed.";
      render();
    } else if (kind === "TOURNAMENTDECLINE") {
      await api(`/api/tournaments/${form.dataset.id}/partner/decline`, { method: "POST", body: JSON.stringify(fd) });
      state.error = "";
      state.notice = "Partner request declined.";
      render();
    } else if (kind === "TOURNAMENTUNPAIR") {
      await api(`/api/tournaments/${form.dataset.id}/partner/clear`, { method: "POST", body: "{}" });
      state.error = "";
      state.notice = "Partner cleared.";
      render();
    } else if (kind === "TOURNAMENTTEAMS" || kind === "TOURNAMENTTEAMSCLEAR") {
      const teams =
        kind === "TOURNAMENTTEAMSCLEAR"
          ? []
          : [...form.querySelectorAll("[data-team-card]")].map((card) => ({
              playerIds: [...card.querySelectorAll("[data-team-slot]")].map((select) => select.value).filter(Boolean),
            }));
      const savedTeams = await api(`/api/admin/tournaments/${form.dataset.id}/teams`, { method: "POST", body: JSON.stringify({ teams }) });
      const bracketLive = Boolean(savedTeams.tournament?.bracket) || (savedTeams.tournament?.draws || []).length > 0;
      state.error = "";
      state.notice =
        kind === "TOURNAMENTTEAMSCLEAR" ? "Team edits cleared." : bracketLive ? "Teams saved. The bracket now uses these teams." : "Teams saved.";
      render();
    } else if (kind === "TOURNAMENTPOOLS") {
      const board = form.querySelector("[data-avg-pools]");
      const ids = (side) => [...board.querySelectorAll(`[data-pool-list="${side}"] [data-pool-player]`)].map((row) => Number(row.dataset.userId));
      const saved = await api(`/api/admin/tournaments/${form.dataset.id}/pools`, {
        method: "POST",
        body: JSON.stringify({ high: ids("high"), low: ids("low") }),
      });
      const pools = saved.tournament?.avgPools;
      const again = !saved.needsRedraw
        ? ""
        : pools?.kind === "draw"
          ? " Draw on the wheel again so the name draw uses these pools."
          : saved.tournament?.status === "brackets"
            ? " Regenerate the bracket so it uses these pools."
            : " Make even teams again so the new pools are used.";
      const cleared = saved.pairsCleared ? " A pair that crossed pools was cleared." : "";
      state.error = "";
      state.notice = `${pools?.even ? "Pools saved. They are even." : "Pools saved."}${again}${cleared}`;
      render();
    } else if (kind === "TOURNAMENTBALANCE" || kind === "TOURNAMENTDRAW") {
      state.wheelHold = true;
      try {
        const path = kind === "TOURNAMENTDRAW" ? "draw" : "balance";
        const balanced = await api(`/api/admin/tournaments/${form.dataset.id}/teams/${path}`, { method: "POST", body: "{}" });
        state.wheelForcePlay = balanced.tournament?.wheel?.reveal?.id || null;
        state.error = "";
        state.notice = balanced.tournament?.wheel?.reveal
          ? kind === "TOURNAMENTDRAW"
            ? "The wheels are spinning in order. Each pair is one player from each side of the cutoff."
            : "The wheel is spinning. It stops on each player. Highest averages are paired with the lowest."
          : kind === "TOURNAMENTDRAW"
            ? "Partners drawn."
            : "Even teams saved.";
        await render();
      } finally {
        state.wheelHold = false;
      }
    } else if (kind === "TOURNAMENTBRACKET") {
      if (fd.replace === "1" && !window.confirm("Replace the current bracket and clear team edits? Teams go back to the automatic draw, and any switches are lost. This is blocked once a result is saved.")) return;
      if (fd.replace !== "1") {
        const teamForm = document.querySelector(`form[data-form="TOURNAMENTTEAMS"][data-id="${form.dataset.id}"]`);
        if (teamForm?.querySelector("[data-team-card]")) {
          const teams = [...teamForm.querySelectorAll("[data-team-card]")].map((card) => ({
            playerIds: [...card.querySelectorAll("[data-team-slot]")].map((select) => select.value).filter(Boolean),
          }));
          await api(`/api/admin/tournaments/${form.dataset.id}/teams`, { method: "POST", body: JSON.stringify({ teams }) });
        }
      }
      const drawn = await api(`/api/admin/tournaments/${form.dataset.id}/bracket`, {
        method: "POST",
        body: JSON.stringify({ replace: fd.replace === "1" }),
      });
      const left = Number(drawn.unpairedCount) || 0;
      state.error = "";
      state.notice = left
        ? `Bracket generated. ${left} player${left === 1 ? " was" : "s were"} left out of the draw.`
        : "Bracket generated.";
      render();
    } else if (kind === "TOURNAMENTSWAP") {
      if (!fd.teamId || !fd.withTeamId) {
        state.error = "Choose two teams to switch.";
        render();
        return;
      }
      if (fd.teamId === fd.withTeamId) {
        state.error = "Choose two different teams.";
        render();
        return;
      }
      if (!window.confirm("Switch these two teams? They trade places in the bracket.")) return;
      await api(`/api/admin/tournaments/${form.dataset.id}/bracket/swap`, {
        method: "POST",
        body: JSON.stringify({ teamId: fd.teamId, withTeamId: fd.withTeamId }),
      });
      state.error = "";
      state.notice = "Teams switched. They traded places in the bracket.";
      render();
    } else if (kind === "TOURNAMENTRESULT") {
      await api(`/api/admin/tournaments/${form.dataset.id}/matches/${form.dataset.match}`, { method: "POST", body: JSON.stringify(fd) });
      state.error = "";
      state.notice = "Result saved.";
      render();
    } else if (kind === "TOURNAMENTTHIRD") {
      const body = { playerIds: [fd.playerA, fd.playerB] };
      if (fd.poolId) body.poolId = fd.poolId;
      await api(`/api/admin/tournaments/${form.dataset.id}/third-place`, { method: "POST", body: JSON.stringify(body) });
      state.error = "";
      state.notice = "3rd place saved. Both players share the 3rd step on the home podium for 48 hours.";
      render();
    } else if (kind === "TOURNAMENTTHIRDCLEAR") {
      await api(`/api/admin/tournaments/${form.dataset.id}/third-place`, { method: "POST", body: JSON.stringify({ clear: true }) });
      state.error = "";
      state.notice = "3rd place cleared. The home podium follows the bracket again while its 48 hours are still open.";
      render();
    } else if (kind === "TOURNAMENTHOMEPODIUM") {
      await api(`/api/admin/tournaments/${form.dataset.id}/home-podium`, { method: "POST", body: "{}" });
      state.error = "";
      state.notice = "Winners removed from the Home page. This tournament page still shows the winner.";
      render();
    }
  } catch (err) {
    state.error = err.message;
    render();
  }
});

function matchAlertsPanel(u, pushReady) {
  const phone = u.phone || "";
  const verified = Boolean(u.phoneVerifiedAt);
  const phoneState = !phone ? "No number saved." : verified ? `${phone} is verified.` : `${phone} is not verified yet.`;
  const devices = Number(u.pushDeviceCount) || 0;
  const deviceLine = devices
    ? `${devices} phone${devices === 1 ? " is" : "s are"} registered for lock-screen alerts.`
    : "No phone is registered for lock-screen alerts yet.";
  return `<h2 class="text-lg font-bold">Match notifications</h2>
        <p class="mt-1 text-sm text-muted">Get a message when you have a new match, when one falls in the next week, about 30 minutes before an agreed kickoff, when your opponent writes in the arrange chat, and when you need to confirm stats or resubmit stats that were incorrect.</p>
        <form class="mt-4 space-y-3" data-form="NOTIFY">
          <label class="check-row"><input type="checkbox" name="email" ${u.notifyPrefs?.email === false ? "" : "checked"}> Email me about upcoming matches, arrange-chat messages, and stats to confirm or resubmit</label>
          <label class="check-row"><input type="checkbox" name="sms" ${u.notifyPrefs?.sms ? "checked" : ""}> Text me about upcoming matches, arrange-chat messages, and stats to confirm or resubmit</label>
          <p class="text-xs text-muted">Texts start after the number is verified.</p>
          <label class="check-row"><input type="checkbox" name="push" ${u.notifyPrefs?.push ? "checked" : ""}> Send lock-screen alerts on phones where I turned them on</label>
          <button class="btn-gold">SAVE PREFERENCES</button>
        </form>
        <form class="mt-6 space-y-3" data-form="PHONE">
          <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Phone number</label>
          <input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+447911123456" value="${esc(phone)}">
          <p class="text-sm ${verified ? "gold" : "text-muted"}">${esc(phoneState)}</p>
          <button class="btn-gold">Save &amp; text me a code</button>
        </form>
        ${
          phone && !verified
            ? `<form class="mt-4 space-y-3" data-form="PHONEVERIFY">
          <label class="block text-xs font-semibold uppercase tracking-widest text-muted">Code</label>
          <input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code">
          <button class="btn-gold">Verify</button>
        </form>`
            : ""
        }
        ${phone ? `<form class="mt-3" data-form="PHONEREMOVE"><button class="btn-ghost" type="submit">Remove number</button></form>` : ""}
        <div class="mt-6 space-y-3 border-t border-white/10 pt-5">
          <p class="text-sm text-muted">On iPhone, add the site to the Home Screen first (Share → Add to Home Screen), then open the league from that icon and tap Enable alerts.</p>
          <p class="text-sm text-muted">${esc(deviceLine)}</p>
          ${pushReady ? "" : `<p class="text-sm text-muted">Lock-screen alerts are not turned on yet.</p>`}
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn-gold" data-act="push-enable">Enable alerts on this phone</button>
            <button type="button" class="btn-ghost" data-act="push-stop">Stop alerts on this phone</button>
          </div>
        </div>`;
}
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function registerAlertsWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
async function currentPushEndpoint() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "";
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return sub?.endpoint || "";
}
function iosNeedsHomeScreen() {
  const ua = navigator.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  return ios && !standalone;
}
async function enableThisPhoneAlerts() {
  if (iosNeedsHomeScreen()) {
    throw new Error("On iPhone, add the site to the Home Screen first (Share → Add to Home Screen), then open the league from that icon and tap Enable alerts.");
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    throw new Error("This browser cannot show lock-screen alerts.");
  }
  const cfg = await api("/api/account/push/config");
  if (!cfg.configured || !cfg.publicKey) throw new Error("Phone alerts are not turned on yet.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Alerts stay off until you allow notifications.");
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(cfg.publicKey),
  });
  const d = await api("/api/account/push", { method: "POST", body: JSON.stringify(sub.toJSON()) });
  state.user = d.user;
  state.error = "";
  state.notice = "Alerts are on for this phone.";
  render();
}
async function stopThisPhoneAlerts() {
  let endpoint = "";
  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    endpoint = sub?.endpoint || "";
    if (sub) await sub.unsubscribe();
  }
  if (!endpoint) throw new Error("This phone was not registered for alerts.");
  const d = await api("/api/account/push/remove", { method: "POST", body: JSON.stringify({ endpoint }) });
  state.user = d.user;
  state.error = "";
  state.notice = "Alerts are off on this phone.";
  render();
}
async function boot() {
  registerAlertsWorker();
  const hadJsToken = Boolean(token());
  const remembered = wantsRemember() || Boolean((() => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return "";
    }
  })());
  try {
    const d = await api("/api/auth/me");
    state.user = d.user;
    if (d.token) storeToken(d.token, remembered || !hadJsToken);
    syncTimezone();
  } catch {
    if (hadJsToken) clearToken();
  }
  render();
}
boot();
