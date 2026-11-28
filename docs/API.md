# API reference

One serverless function, `api/[...route].ts`, handles every path under `/api`. All paths below
are relative to it. Requests and responses are JSON unless stated otherwise.

## Rules that apply everywhere

- **Session**: every route except `POST /api/login` and `GET /api/health` returns `401
  {"error":"Sign in required."}` without a valid `ot_session` cookie.
- **Origin**: `POST`, `PUT`, `PATCH` and `DELETE` are rejected with `403
  {"error":"Cross-site request blocked."}` unless the request carries a same-origin signal
  (`Origin` matching the app, or `Sec-Fetch-Site: same-origin`).
- **Validation**: bodies and query strings are parsed by a strict Zod schema. Unknown keys,
  wrong types and out-of-range values return `422` with a message naming the field.
- **Body size**: request bodies over 2 MB return `413`.
- **Caching**: responses are `Cache-Control: no-store`.
- **Errors**: `{"error": "<sentence>"}`. Unexpected failures return
  `500 {"error":"Something went wrong. Please try again."}`.

## Authentication

| Route | Body | Result |
| --- | --- | --- |
| `POST /api/login` | `{"password": string}` | `200 {"authenticated":true}` and a `Set-Cookie` session; `401` on a wrong password; `429` with `Retry-After: 900` after five failures in 15 minutes |
| `POST /api/logout` | `{}` | `200 {"authenticated":false}`, cookie cleared |
| `GET /api/me` | – | `200 {"authenticated":true}`, or `401` when signed out |
| `GET /api/health` | – | `200 {"status":"ok","database":"ok"}`, or `503` when Mongo is unreachable |

The cookie is `ot_session`, `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age` seven days, and
`Secure` when the request arrived over HTTPS.

## Leads

### `GET /api/leads`

| Query | Type | Default | Notes |
| --- | --- | --- | --- |
| `q` | string, ≤200 | `""` | Case-insensitive match on company, contact, phone/email and notes |
| `status` | one of the statuses | `""` | `""` means all |
| `channel` | channel, `none`, `""` | `""` | `none` matches leads with no channel |
| `due` | `1` / `true` | off | Follow-up date on or before `today`, with an open status |
| `sort` | `followup` \| `recent` \| `company` | `followup` | Empty follow-up dates sort last |
| `page` | int ≥1 | `1` | |
| `limit` | int 1–1000 | `500` | The app requests `1000` |
| `today` | `YYYY-MM-DD` | server UTC date | The browser sends its local date so "due" matches what the user sees |

```json
{
  "items": [
    {
      "id": "66f0…",
      "company": "Al Noor Cleaning",
      "contact": "Facilities manager",
      "reach": "+971 4 000 0000",
      "channel": "WhatsApp",
      "sentOn": "2026-11-20",
      "nextOn": "2026-11-23",
      "status": "Sent",
      "notes": "",
      "createdAt": "2026-11-20T08:00:00.000Z",
      "updatedAt": "2026-11-20T08:00:00.000Z"
    }
  ],
  "total": 962,
  "page": 1,
  "limit": 1000,
  "hasMore": false,
  "summary": {
    "companies": 962,
    "messaged": 0,
    "replied": 0,
    "replyRate": null,
    "followUpsDue": 0
  },
  "today": "2026-11-28"
}
```

`summary` counts the whole collection, not the filtered page: `messaged` is every lead not
`Not sent`, `replied` is `Replied` + `Demo booked` + `Won`, `replyRate` is `replied / messaged`
or `null` when nothing has been sent, and `followUpsDue` uses the same rule as `due`.

The count, the page and the summary scan run in one `Promise.all`, so the request costs one
round-trip window rather than three.

### `POST /api/leads`

Body: `company` (required, ≤200), and optional `contact`, `reach` (≤200 each), `channel`,
`sentOn`, `nextOn` (`YYYY-MM-DD` or `""`), `status`, `notes` (≤2000). Returns `201 {"lead":
{…}}`.

### `PATCH /api/leads/:id`

Any subset of the create fields plus optional `today`. At least one field is required. Applies
`lib/lead-rules.ts`: status `Sent` with no date sent stamps `today` and, when no follow-up
exists, `today + 3 days`; a closed status (`Won`, `Not now`, `Stop`) clears `nextOn`. Returns
`200 {"lead": {…}}`. Unknown id → `404`.

### `DELETE /api/leads/:id`

`200 {"ok":true}`; `404` when the id does not exist.

### `DELETE /api/leads`

Delete all. Stores a `delete-all` snapshot first and returns `200 {"deleted": number}`.
Returns `422` when the list is too large to snapshot (over 12 MB) — nothing is deleted.

## Import, export and undo

| Route | Body / query | Result |
| --- | --- | --- |
| `GET /api/leads/export?today=YYYY-MM-DD` | – | `text/csv` attachment named `outreach-tracker-<today>.csv`, UTF-8 BOM, CRLF, every cell quoted, formula-injection guard applied |
| `POST /api/leads/import` | `{"mode":"add"\|"replace","rows":[lead…]}` (≤5000 rows) | `200 {"mode":"…","inserted":n}`. `replace` snapshots the old list first and refuses with `422` if it cannot |
| `GET /api/leads/undo` | – | `200 {"pending":{"kind":"import-replace"\|"delete-all","savedAt":ISO,"count":n}}` or `{"pending":null}` |
| `POST /api/leads/undo` | `{"kind":"import-replace"\|"delete-all"}` | `200 {"restored":n,"kind":"…"}`. Replaces the whole collection with the snapshot, then drops it. `404` when missing or expired, `409` on a kind mismatch |
| `DELETE /api/leads/undo` | – | Dismisses the newest pending snapshot: `200 {"ok":true,"kind":"…"}`, `404` when there is none |

Each destructive action owns its own slot in `settings`, so a second action cannot overwrite
the first one's undo. Snapshots expire after 30 days and are capped at 12 MB.

Export filenames and import headers use the human labels `Company`, `Contact`, `Phone or
email`, `Channel`, `Date sent`, `Next follow-up`, `Status`, `Notes`. Import accepts common
aliases (for example `name`, `phone`, `email`, `followup`, `comments`) and detects comma,
semicolon and tab delimiters.

## Backup reminder

| Route | Body | Result |
| --- | --- | --- |
| `GET /api/settings/backup` | – | `200 {"lastBackupOn":"YYYY-MM-DD"}` or `{"lastBackupOn":""}` when never downloaded |
| `POST /api/settings/backup` | `{"date":"YYYY-MM-DD"}` | `200 {"lastBackupOn":"…"}` |

The app calls the `POST` when the owner clicks **Download backup (CSV)**, then shows a banner
when the date is a week old or missing.

## Values

Statuses: `Not sent`, `Sent`, `Replied`, `Demo booked`, `Won`, `Not now`, `Stop`.
Open (can be due): `Not sent`, `Sent`, `Replied`.
Replied: `Replied`, `Demo booked`, `Won`.
Closed (follow-up cleared): `Won`, `Not now`, `Stop`.
Channels: `WhatsApp`, `Email`, `LinkedIn`, `Phone call`, or `""` for none.
