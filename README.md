# Outreach Tracker

A private, single-owner log for company outreach. One password opens it, every company you
contact lives in one table, and a follow-up date tells you who to chase today.

It holds a real list of UAE cleaning and facilities companies, so it is built to be small,
boring and hard to break: no accounts, no sharing, no third-party analytics.

- **Frontend** — Vite + React 18, TypeScript, plain CSS (no framework).
- **API** — one serverless function (`api/[...route].ts`) on Vercel.
- **Database** — MongoDB Atlas, database `outreach_tracker`.
- **Auth** — one bcrypt password, signed httpOnly cookie, no sign-up flow.

## What it does

| Area | Behaviour |
| --- | --- |
| List | 962-row-capable table of companies with contact, phone/email, channel, date sent, next follow-up, status and notes |
| Summary | Five tiles: companies, messaged, replied, reply rate, follow-ups due |
| Filters | Free-text search, status, channel, "due today or overdue", three sort orders |
| Editing | Add/edit dialog; changing status to `Sent` stamps today and a +3 day follow-up |
| Import | CSV in (comma, semicolon or tab), header aliases, `add` or `replace` |
| Export | CSV download with a UTF-8 BOM and formula-injection guards |
| Undo | `Import → replace` and `Delete all` keep a server-side snapshot with an Undo button |
| Backup nudge | Yellow banner once the last CSV download is a week old or missing |
| Theme | Light by default, dark available, choice remembered per browser |

## Quick start

Requires Node.js 24 (see `engines` in `package.json`) and a MongoDB connection string.

```bash
npm install
cp .env.example .env        # then fill in the values below
npm run dev                 # http://127.0.0.1:5173
```

`npm run dev` serves the frontend only; `/api` is not available there. To exercise the real
API handler on your machine, either use `npx vercel dev`, or start the local harness that
bundles `api/` and `lib/` with the Vite middleware:

```bash
node .local-run.mjs         # http://127.0.0.1:3000, both app and /api
```

`.local-run.mjs` is gitignored because it reads your local `.env`.

### Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `MONGO_URI` | yes | Atlas connection string, e.g. `mongodb+srv://user:pass@cluster/outreach_tracker?retryWrites=true&w=majority` |
| `MONGO_DB` | no | Database name, defaults to `outreach_tracker` |
| `OWNER_PASSWORD_HASH` | yes | bcrypt hash, produced by `npm run hash-password -- "your password"` |
| `JWT_SECRET` | yes | HMAC signing secret, 16+ characters (32 random bytes recommended) |
| `APP_ORIGIN` | no | Exact public origin allowed to submit changes, e.g. `https://your-app.vercel.app` |

Never commit `.env`. `.env.example` contains placeholders only.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on `127.0.0.1:5173` (frontend only) |
| `npm run build` | Typecheck, then build to `dist/` |
| `npm run preview` | Serve the built frontend |
| `npm run typecheck` | `tsc --noEmit` over `src`, `api`, `lib`, `tests`, `e2e` |
| `npm test` | Vitest unit tests in `tests/` |
| `npm run test:e2e` | Playwright tests in `e2e/`, own server on port 5174 |
| `npm run check` | All three: typecheck, unit tests, e2e |
| `npm run hash-password -- "…"` | Print a bcrypt hash for `OWNER_PASSWORD_HASH` |

## Project layout

```
api/[...route].ts   every /api route: auth, leads, import/export, undo, settings
lib/                shared server + client-safe logic
  auth.ts           session token (HS256), bcrypt verify, cookie helpers, IP hashing
  db.ts             cached Mongo connection and index creation
  http.ts           JSON/CSV responses, body limits, origin checks, Zod parsing
  schemas.ts        every request body and query shape
  constants.ts      statuses, channels, which statuses are open/closed/replied
  lead-rules.ts     the only business rule: Sent stamps dates, closed clears follow-up
  csv.ts            CSV writing with BOM and formula-injection guards
  csv-parse.ts      CSV reading with delimiter detection and header aliases
  dates.ts          YYYY-MM-DD arithmetic with no local-time shifting
  undo.ts           per-action snapshots, 12 MB guard, 30-day expiry
  rate-limit.ts     five failed logins per hashed IP, 15-minute lockout
  search.ts         regex escaping for the search box
src/                React app
  App.tsx           loading → signed-out → signed-in
  components/       Login, Tracker, Toolbar, Tiles, LeadTable, LeadDialog,
                    ImportDialog, DeleteAllDialog, ThemeToggle
  styles.css        the whole design system, including the phone layout
scripts/            hash-password.mjs
tests/              Vitest (node environment)
e2e/                Playwright, with a mock API
docs/               DEPLOY.md, API.md
```

`lib/` is imported by both the API and the React app (`constants`, `dates`, `csv-parse`), so it
must stay free of Node-only imports except in the files the frontend never touches.

## Data model

Database `outreach_tracker`:

- `leads` — one document per company: `company`, `contact`, `reach`, `channel`, `sentOn`,
  `nextOn`, `status`, `notes`, `createdAt`, `updatedAt`.
- `loginattempts` — hashed IPs of failed logins, removed by a TTL index.
- `settings` — `_id: "app"` holds `lastBackupOn`; `_id: "undo:import-replace"` and
  `_id: "undo:delete-all"` hold undo snapshots.

Indexes are created on first connection in `lib/db.ts` and failures there are logged, not
fatal.

## Design

The look is a call sheet: pale paper, uppercase micro-labels, one amber signal, and hue used
only for contact status. A single type family (Archivo, self-hosted in `public/fonts/`) carries
the hierarchy through its width axis. Light is the default; dark is a token swap on
`data-theme`. Below 720 px the table becomes stacked cards and dialogs fill the screen.

## Deployment

Step-by-step Atlas and Vercel instructions live in [docs/DEPLOY.md](docs/DEPLOY.md). The API
contract is in [docs/API.md](docs/API.md). Security notes are in [SECURITY.md](SECURITY.md).

## Licence

Private project, no licence granted. All rights reserved.
