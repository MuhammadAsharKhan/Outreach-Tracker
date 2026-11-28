# AGENTS.md

Instructions for anyone — human or agent — changing this repository. Read this before you run
anything.

## What this is

A private, single-owner outreach tracker holding a real list of ~962 UAE cleaning and
facilities companies. There is one live database and one deployed instance. Mistakes here
cost real contact data, so prefer the smallest correct change over a clever one.

Stack: Vite + React 18 + TypeScript, plain CSS, one Vercel function for `/api`, MongoDB Atlas.
No UI framework, no state library, no ORM, no CSS-in-JS.

## Commands

```bash
npm install
npm run dev            # frontend only, http://127.0.0.1:5173 — no /api
node .local-run.mjs    # app + real /api on http://127.0.0.1:3000 (gitignored harness)
npm run typecheck
npm test               # Vitest, tests/ (node environment)
npm run test:e2e       # Playwright, e2e/ — starts its own server on port 5174
npm run check          # typecheck + unit + e2e; run this before you call work done
npm run build
npm run hash-password -- "password"
```

`npm run check` is the acceptance gate. Report the result honestly: if a suite could not run,
say which one and why.

## Guardrails

- **Never point destructive commands at the live database.** `deleteMany({})` on
  `outreach_tracker.leads` destroys the owner's list. Use the app's own dialogs, or a scratch
  database name via `MONGO_DB`.
- e2e specs use their own server (port 5174) and a mock API, not the live data.
- **Do not commit secrets.** `MONGO_URI`, `JWT_SECRET` and `OWNER_PASSWORD_HASH` live in `.env`
  (gitignored) and in Vercel. `.env.example` is placeholders only.
- **Do not commit or push unless asked.** The owner asks for commits explicitly and in small
  steps; never push a rewrite of published history.
- Do not add dependencies if the standard library or an existing dependency covers it. Ask
  before introducing a framework, a component library or an ORM.

## Conventions

- TypeScript strict mode, `noUnusedLocals` and `noUnusedParameters` on. No `any`; no
  suppressions to silence a real type error.
- English only in code, copy and comments.
- `lib/` is shared: `constants`, `dates`, `csv-parse` are imported by the browser bundle, so
  those files must not import Node built-ins or the `mongodb` driver. Server-only files are
  `auth`, `db`, `http`, `rate-limit`, `undo` (and `schemas` is safe in both).
- Validation belongs in `lib/schemas.ts` (Zod, `.strict()`), not in route handlers. Route
  handlers parse, then act.
- Errors go through `HttpError`; messages are shown to the user, so write them as full
  sentences a non-developer understands.
- Dates are `YYYY-MM-DD` strings handled with `lib/dates.ts`. Never use `new Date(string)` for
  a date-only value; timezone shifts will bite.
- Status and channel values come from `lib/constants.ts`. Do not hard-code the strings again.
- CSS lives in `src/styles.css` using the existing tokens and the call-sheet system: pale
  paper, uppercase micro-labels, one amber signal, hue only for contact status. Do not add a
  second accent colour or a second font family. The phone layout lives in the `max-width:
  720px` and `520px` media blocks; keep desktop composition out of them.
- Accessibility is not optional: real `label`s, focus-visible rings, `role="alert"` /
  `role="status"` on live messages, and buttons that say what they do.

## Behaviour that must not regress

- `POST /login` and `GET /health` are the only routes open without a session.
- Writes without a same-origin signal return `403`.
- Moving a lead to `Sent` with no date sent fills today and a follow-up three days later;
  closing a lead (`Won`, `Not now`, `Stop`) clears the follow-up. This lives in
  `lib/lead-rules.ts` and is covered by tests.
- `Import → replace` and `Delete all` snapshot the old list first and abort if the snapshot
  cannot be stored, so an undo always exists.
- CSV export keeps the BOM, CRLF endings, quoted cells and the formula-injection guard.

## Where to look

- Request/response contract: [docs/API.md](docs/API.md).
- Atlas + Vercel setup and troubleshooting: [docs/DEPLOY.md](docs/DEPLOY.md).
- Threat model, accepted limitations, reporting: [SECURITY.md](SECURITY.md).
- Overview and scripts: [README.md](README.md).
