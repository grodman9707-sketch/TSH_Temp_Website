#!/usr/bin/env node
// Sync DartCounter matches for every connected player, then exit.
// Railway cron: node scripts/sync.js
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { assertEncryptionKeyOrExit } from "../server/tokenCrypto.js";
import { ensureDartcounterCollections, syncAllConnectedPlayers } from "../server/dartcounterSync.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_ENVIRONMENT_NAME);

assertEncryptionKeyOrExit({ onRailway });

function resolveDataDir() {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (!onRailway) return path.join(root, "data");
  try {
    fs.mkdirSync("/data", { recursive: true });
    fs.accessSync("/data", fs.constants.W_OK);
    return "/data";
  } catch {
    return path.join(root, "data");
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  try {
    fs.renameSync(tmp, file);
  } catch {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
  }
}

const dbPath = path.join(resolveDataDir(), "db.json");
if (!fs.existsSync(dbPath)) {
  console.error(`No league database at ${dbPath}`);
  process.exit(1);
}

const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
ensureDartcounterCollections(db);

let results;
try {
  results = await syncAllConnectedPlayers(db);
} catch (err) {
  console.error("DartCounter cron failed:", err?.code || err?.message || "error");
  process.exit(1);
}

writeJson(dbPath, db);

const imported = results.reduce((n, r) => n + (r.imported || 0), 0);
const updated = results.reduce((n, r) => n + (r.updated || 0), 0);
const skipped = results.reduce((n, r) => n + (r.skipped || 0), 0);
const reconnect = results.filter((r) => r.needsReconnect).length;
console.log(
  `DartCounter sync finished: players=${results.length} imported=${imported} updated=${updated} skipped=${skipped} needs_reconnect=${reconnect}`
);
process.exit(0);
