import crypto from "crypto";

export function cronSecretConfigured(raw = process.env.CRON_SECRET) {
  return Boolean(String(raw || "").trim());
}

export function cronSecretFrom(req) {
  const header = String(req?.headers?.authorization || "");
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  const named = req?.headers?.["x-cron-secret"];
  if (named) return String(named).trim();
  return "";
}

export function cronSecretsEqual(expected, provided) {
  const a = Buffer.from(String(expected || ""), "utf8");
  const b = Buffer.from(String(provided || ""), "utf8");
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function cronSecretValid(provided, expected = process.env.CRON_SECRET) {
  const want = String(expected || "").trim();
  const got = String(provided || "").trim();
  if (!want || !got) return false;
  return cronSecretsEqual(want, got);
}

export function normalizeSyncUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) {
    const err = new Error("SYNC_URL is missing. Set it to https://tshdartsleague.up.railway.app/api/cron/dartcounter-sync");
    err.code = "SYNC_URL";
    throw err;
  }
  const withProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) ? value : `https://${value}`;
  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    const err = new Error(`SYNC_URL is not a valid URL: ${value}`);
    err.code = "SYNC_URL";
    throw err;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    const err = new Error(`SYNC_URL must start with https:// (got ${parsed.protocol})`);
    err.code = "SYNC_URL";
    throw err;
  }
  return parsed.toString();
}

export function summarizeSyncResults(results = []) {
  return {
    players: results.length,
    imported: results.reduce((n, r) => n + (Number(r.imported) || 0), 0),
    updated: results.reduce((n, r) => n + (Number(r.updated) || 0), 0),
    skipped: results.reduce((n, r) => n + (Number(r.skipped) || 0), 0),
    needsReconnect: results.filter((r) => r.needsReconnect).length,
  };
}
