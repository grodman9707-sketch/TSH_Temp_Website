const DC_ORIGIN = "https://api.dartcounter.net";
const DC_APP_ORIGIN = "https://app.dartcounter.net";
const DC_APP_REFERER = "https://app.dartcounter.net/";
const DETAIL_TIMEOUT_MS = 8000;
const LIST_TIMEOUT_MS = 15000;
const LOGIN_TIMEOUT_MS = 15000;

function dcHeaders(extra = {}) {
  return {
    origin: DC_APP_ORIGIN,
    referer: DC_APP_REFERER,
    Accept: "application/json",
    ...extra,
  };
}

function dartcounterError(message, code, status) {
  const err = new Error(message);
  err.code = code;
  if (status) err.status = status;
  return err;
}

async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function dcFetch(url, options, { fetchImpl = fetch, timeoutMs = LIST_TIMEOUT_MS } = {}) {
  let res;
  try {
    const signal = options.signal || (typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined);
    res = await fetchImpl(url, { ...options, signal });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw dartcounterError("DartCounter request timed out", "DC_TIMEOUT");
    }
    throw dartcounterError("DartCounter is unavailable", "DC_NETWORK");
  }
  if (res.status === 401) {
    throw dartcounterError("DartCounter authorization expired", "DC_UNAUTHORIZED", 401);
  }
  if (!res.ok) {
    throw dartcounterError(`DartCounter request failed (${res.status})`, "DC_HTTP", res.status);
  }
  const body = await parseJsonSafe(res);
  if (body == null) throw dartcounterError("DartCounter returned an invalid response", "DC_HTTP", res.status);
  return body;
}

export async function dartcounterLogin(login, password, { fetchImpl = fetch } = {}) {
  const email = String(login || "").trim();
  const pass = String(password || "");
  if (!email || !pass) throw dartcounterError("DartCounter email and password are required", "DC_INPUT", 400);
  const body = await dcFetch(
    `${DC_ORIGIN}/login`,
    {
      method: "POST",
      headers: dcHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ login: email, password: pass }),
    },
    { fetchImpl, timeoutMs: LOGIN_TIMEOUT_MS }
  );
  const accessToken = body?.access_token;
  const dcUserId = body?.user?.id;
  if (!accessToken || dcUserId == null || dcUserId === "") {
    throw dartcounterError("DartCounter login did not return an access token", "DC_HTTP");
  }
  return { accessToken: String(accessToken), dcUserId: dcUserId };
}

export async function listVerifiedMatches(accessToken, { fromDate, toDate, fetchImpl = fetch, limit = 50 } = {}) {
  const token = String(accessToken || "");
  if (!token) throw dartcounterError("DartCounter authorization expired", "DC_UNAUTHORIZED", 401);
  const matches = [];
  let page = 1;
  let lastPage = 1;
  while (page <= lastPage) {
    const url = new URL(`${DC_ORIGIN}/matches`);
    url.searchParams.set("is_verified", "1");
    url.searchParams.set("page", String(page));
    url.searchParams.set("limit", String(limit));
    if (fromDate) url.searchParams.set("from_date", fromDate);
    if (toDate) url.searchParams.set("to_date", toDate);
    const body = await dcFetch(
      url.toString(),
      { method: "GET", headers: dcHeaders({ Authorization: `Bearer ${token}` }) },
      { fetchImpl, timeoutMs: LIST_TIMEOUT_MS }
    );
    const rows = Array.isArray(body?.data) ? body.data : [];
    matches.push(...rows);
    lastPage = Math.max(1, Number(body?.last_page) || 1);
    page += 1;
    if (page > 200) break;
  }
  return matches;
}

export async function getMatchDetail(accessToken, matchId, { fetchImpl = fetch } = {}) {
  const token = String(accessToken || "");
  if (!token) throw dartcounterError("DartCounter authorization expired", "DC_UNAUTHORIZED", 401);
  const id = encodeURIComponent(String(matchId));
  return dcFetch(
    `${DC_ORIGIN}/matches/${id}`,
    { method: "GET", headers: dcHeaders({ Authorization: `Bearer ${token}` }) },
    { fetchImpl, timeoutMs: DETAIL_TIMEOUT_MS }
  );
}

export function matchListId(row) {
  return row?.id ?? row?.match_id ?? row?.matchId ?? null;
}

export function matchListPlayedAt(row) {
  return row?.played_at || row?.started_at || row?.created_at || row?.date || row?.datetime || "";
}
