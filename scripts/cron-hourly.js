#!/usr/bin/env node
// Hourly Railway cron: ask the live website to sync every connected DartCounter player.
// Start command: node scripts/cron-hourly.js
import { normalizeSyncUrl } from "../server/cronHourly.js";

const secret = String(process.env.CRON_SECRET || "").trim();
if (!secret) {
  console.error("CRON_SECRET is missing. Set the same value on the web service and this cron service.");
  process.exit(1);
}

let syncUrl;
try {
  syncUrl = normalizeSyncUrl(process.env.SYNC_URL);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(String(process.env.SYNC_URL || "").trim())) {
  console.warn(`SYNC_URL had no https:// prefix. Using ${syncUrl}`);
}

let response;
try {
  response = await fetch(syncUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: "application/json",
    },
  });
} catch (err) {
  console.error(`Cron request failed: ${err?.cause?.code || err?.code || err?.message || "error"}`);
  process.exit(1);
}

const text = await response.text();
console.log(`${response.status} ${text}`);
if (!response.ok) process.exit(1);
