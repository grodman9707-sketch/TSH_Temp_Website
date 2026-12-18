# TSH Darts League

Competitive online darts league. Node 18+ ESM, built-in `http` server, vanilla JS frontend in `public/`, JSON store in `data/db.json`.

## Run locally

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Put that value in `.env` as `TOKEN_ENCRYPTION_KEY`, then:

```bash
node server/index.js
```

Health check: `GET /health` → `{"ok":true}` (default port `5173`).

The server does not load `.env` files by itself. Set variables in your shell or in Railway. Copy `.env.example` for the names.

## Environment variables

| Name | Required | Purpose |
|---|---|---|
| `TOKEN_ENCRYPTION_KEY` | Yes (DartCounter) | 64-character hex string (32 bytes). Encrypts DartCounter access tokens with AES-256-GCM. The process exits at startup if this is missing in production/Railway (or on a normal local start). |
| `PORT` | No | Listen port (default `5173`) |
| `HOST` | No | Listen host (default `0.0.0.0`) |
| `DATA_DIR` | No | Directory for `db.json`, sessions, uploads. Railway volume should be `/data`. |
| `DATABASE_URL` | No | Optional Postgres restore snapshots |
| `EMAIL_API_KEY` | No | Resend key for match reminder emails |
| `EMAIL_FROM` | No | From address for those emails |
| `LEAGUE_TIMEZONE` | No | Default `Europe/London` |
| `MATCH_REMINDER_MINUTES` | No | Default `30` |
| `GOOGLE_SHEETS_SPREADSHEET_ID` | No | Staff `IMPORTDATA` workbook |
| `AIRTABLE_TOKEN` / `AIRTABLE_BASE_ID` | No | Unused unless you turn Airtable sync back on |

Never commit `.env`. DartCounter passwords are used once for login and are not stored. Only the encrypted access token and DartCounter user id are saved.

## DartCounter sync

Logged-in players open **DartCounter** in the nav, enter their DartCounter email and password, then **Check agreed matches**. The site records a game only when it is 501 best of 9, between the two players on an agreed league fixture, and it was played on that agreed date. Other DartCounter games are ignored. League table results still use screenshot upload and admin verify.

Nightly/all-player sync (Railway cron start command):

```bash
node scripts/sync.js
```

That script syncs every connected player and exits.

## Tests

No test runner package. Run scripts directly:

```bash
node server/tokenCrypto.test.js
node server/dartcounterStats.test.js
node server/dartcounterSync.test.js
node server/app-js-syntax.test.js
```

There is no SQL migration. Starting the server runs `migrate()` and adds `dartcounterConnections` / `dartcounterMatches` arrays in `db.json` if they are missing.
