# Security policy

Outreach Tracker is a private, single-owner application. It stores one person's contact list
and is designed so that the only way in is the owner's password.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use GitHub's private reporting on this repository: **Security → Advisories → Report a
vulnerability** at
<https://github.com/MuhammadAsharKhan/Outreach-Tracker/security/advisories/new>.

Include what you did, what you expected, what happened, and any request or payload that
reproduces it. You will get an answer as soon as the owner sees it; there is no bug bounty.

## Supported versions

Only the current `main` branch is supported. Fixes are made there and deployed to the single
live instance.

## How access is controlled

| Control | Implementation |
| --- | --- |
| Password | One bcrypt hash (`OWNER_PASSWORD_HASH`, cost 12) compared server-side; the plaintext is never stored |
| Session | HS256 token in the `ot_session` cookie: `HttpOnly`, `SameSite=Strict`, `Secure` on HTTPS, 7-day expiry, HMAC compared in constant time |
| Session scope | Every `/api` route except `POST /api/login` and `GET /api/health` requires a valid token |
| Brute force | Five failed attempts per hashed IP within 15 minutes, then `429` with `Retry-After: 900`; attempt records expire by TTL index |
| CSRF | Writes (`POST`, `PUT`, `PATCH`, `DELETE`) must carry a matching `Origin` (or `Sec-Fetch-Site: same-origin`) and are otherwise rejected with `403` |
| Input validation | Every body and query string is parsed by a strict Zod schema; unknown keys are rejected, body size is capped at 2 MB |
| SQL/NoSQL injection | Mongo queries are built from typed fields only; the search term is regex-escaped before use |
| Response headers | CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, HSTS — set in `vercel.json` |
| Caching | API and CSV responses are `Cache-Control: no-store` |
| CSV injection | Cells starting with `=`, `@`, `-`, `+` (other than plain phone numbers), tab or CR are prefixed with `'` on export |
| Secrets | Only environment variables, never in the repository; `.env` is gitignored and `.env.example` holds placeholders |

## Secrets you must protect

`MONGO_URI` and `JWT_SECRET` are equivalent to passwords, and `OWNER_PASSWORD_HASH` is what
guards the app.

- Keep them in Vercel's environment variables (or your local, gitignored `.env`).
- Do not paste them into issues, chat messages, screenshots or logs.
- Rotate `JWT_SECRET` if it is ever exposed: every existing session becomes invalid, and the
  owner signs in again.
- Rotate the database password in Atlas if `MONGO_URI` leaks, then update the variable.

There is no reset email by design. To change the password, run
`npm run hash-password -- "new long password"`, replace `OWNER_PASSWORD_HASH`, and redeploy.

## Database access

The Atlas user should have read/write on **only** the `outreach_tracker` database, never admin
rights. Network access is `0.0.0.0/0` because Vercel functions run from changing addresses;
the protection is the password, TLS on the `mongodb+srv://` connection, and the restricted
user. `loginattempts` stores SHA-256 hashes of IP addresses salted with `JWT_SECRET`, never
raw addresses.

## Known limitations

These are accepted trade-offs for a single-owner tool, not oversights:

- No multi-factor authentication, no account recovery, no per-device session list.
- One shared password for one person; there are no user accounts or roles.
- No audit log of who changed which lead.
- The free Atlas M0 tier has no automatic backups. The weekly **Download backup (CSV)** is
  the only restore point, which is why the app nags about it.
- Rate limiting is keyed on the client IP, so a distributed attack is slowed, not stopped.
- Client-side protection is minimal by design: the server enforces every rule.

## Out of scope

Denial of service, issues that require an already-compromised browser or machine, and reports
about the free Atlas or Vercel tiers' own infrastructure should go to those providers.
