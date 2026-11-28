# Deploying Outreach Tracker

This guide takes you from an empty Atlas account to a working private app on Vercel.
Do the steps in order. Nothing here costs money on the free tiers.

You will end up with:

- one MongoDB Atlas database (`outreach_tracker`) holding your companies;
- one Vercel project serving the app and its `/api` functions;
- one password, known only to you, to open the app.

---

## 0. What you need first

- A free [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register) account.
- A free [GitHub](https://github.com/signup) account.
- A free [Vercel](https://vercel.com/signup) account, signed in with GitHub.
- Node.js 24 installed on your computer (needed once, to create the password hash).
- This project folder on your computer.

---

## 1. Create the database (MongoDB Atlas, free M0)

1. Sign in to Atlas and choose **Build a Database** (or **Create**).
2. Pick **M0 Free**, choose any region close to you, and name the cluster (for example
   `outreach`). Click **Create**.
3. When Atlas offers to create a database user, do it now (next step).

**Create the database user**

1. Go to **Database Access** → **Add New Database User**.
2. Authentication method: **Password**.
3. Username: something like `outreach-app`.
4. Password: let Atlas generate it (**Autogenerate Secure Password**) and copy it somewhere
   safe for a minute. This is the password that goes into your connection string.
5. **Database User Privileges**: choose **Specific Privileges** →
   **Read and write on a specific database** → database name `outreach_tracker`.
   Do not give this user admin rights; it only needs this one database.
6. Save the user.

> Nobody but the app uses this user. It is not your Atlas login.

---

## 2. Allow connections from Vercel

Vercel functions run from changing IP addresses, so an IP allow-list cannot work.

1. Go to **Network Access** → **Add IP Address**.
2. Enter `0.0.0.0/0` and describe it as "Vercel serverless".
3. Confirm.

`0.0.0.0/0` means "anywhere". Your data is still protected by:

- a long, random database password that only exists in Vercel's environment variables;
- TLS on the connection (the `mongodb+srv://` string always uses TLS);
- a database user that can only read and write the `outreach_tracker` database.

**Backups:** the free M0 tier has **no automatic backups**. The weekly
**Download backup (CSV)** in the app is your real safety net. The app shows a yellow reminder
when your last backup is a week old or older. Keep those CSV files somewhere you trust.

---

## 3. Copy the connection string

1. In Atlas, open your cluster → **Connect** → **Drivers**.
2. Copy the string that starts with `mongodb+srv://`.
3. Replace `<password>` with the database user's password from step 1.
4. Add the database name before the `?` so it looks like:

   ```
   mongodb+srv://outreach-app:YOURPASSWORD@cluster0.xxxxx.mongodb.net/outreach_tracker?retryWrites=true&w=majority
   ```

Keep this string private. It is a password.

---

## 4. Create the owner password hash

The app stores only a bcrypt hash of your password, never the password itself.

In this project folder, open a terminal and run (replace the text in quotes with your own
long password, at least 12 characters):

```bash
npm install
npm run hash-password -- "my very long password"
```

The command prints a line starting with `$2b$12$...`. Copy it. Nothing is written to disk.

---

## 5. Push the code to GitHub

1. Create a new **private** repository on GitHub (for example `outreach-tracker`). Do not
   add a README, `.gitignore` or licence; the project already has what it needs.
2. In this folder run:

   ```bash
   git init
   git add .
   git commit -m "Outreach Tracker"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/outreach-tracker.git
   git push -u origin main
   ```

`.env` is gitignored, so no secret can be committed. `.env.example` is only placeholders.

---

## 6. Create the Vercel project from the GitHub repository

1. In Vercel click **Add New… → Project**.
2. Choose **Import Git Repository** and pick your `outreach-tracker` repository
   (authorise Vercel to see it if asked).
3. Vercel detects **Vite**. Leave the defaults:
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Output directory: `dist`
4. Do **not** click Deploy yet; open **Environment Variables** first (next step).

---

## 7. Add the environment variables

Add these four (and optionally a fifth) under **Environment Variables**, for
**Production, Preview and Development**:

| Name | Value |
| --- | --- |
| `MONGO_URI` | the full `mongodb+srv://…` string from step 3 |
| `MONGO_DB` | `outreach_tracker` |
| `OWNER_PASSWORD_HASH` | the `$2b$12$…` line from step 4 |
| `JWT_SECRET` | a long random string, see below |
| `APP_ORIGIN` | optional: `https://your-project.vercel.app` |

Generate the signing secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste the output. Treat `JWT_SECRET` and `MONGO_URI` like passwords: never put them in the
repository, in a screenshot or in a chat message.

`APP_ORIGIN` is optional but recommended once you know your final URL: it is the exact origin
allowed to submit changes (CSRF protection).

---

## 8. Deploy

1. Click **Deploy**. The build takes a minute or two.
2. When it finishes, open the project URL. You should see the login page.
3. Enter the password you hashed in step 4 and sign in.
4. Add a company with **+ Add company**, then reload the page to prove the data is stored in
   Atlas. You can also open Atlas → **Browse Collections** → `outreach_tracker` → `leads`.

If the app says "Sign in required" forever, or the login page refuses every password, see
Troubleshooting below.

---

## 9. The weekly habit (important)

Once a week (or whenever the yellow reminder appears):

1. Click **Download backup (CSV)**.
2. Keep the file in your own storage (cloud drive, external disk).

The app records the date in a small `settings` document so it can remind you.

On M0 there are no Atlas backups, so this CSV is the copy you would restore from.

**Restoring:** use **Import CSV** → **Replace everything**. Before it replaces anything, the
server stores the old list and shows an **Undo import** button.

---

## 10. Run it on your own computer (optional)

For trying changes before deploying:

1. Create a file named `.env` in the project root, copying the names from `.env.example` and
   filling in real values. Vercel does not need it, and it is gitignored.
2. Start the frontend: `npm run dev` and open the printed `http://127.0.0.1:5173`.
   The Vite dev server does not run the `/api` functions.
3. To exercise the real API locally, use the Vercel CLI: `npx vercel dev` (it reads `.env`
   and serves the static app and the functions together).
4. Checks: `npm run typecheck`, `npm test`, `npm run test:e2e`.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Login always says "Incorrect password" | `OWNER_PASSWORD_HASH` is wrong or was truncated. Re-run `npm run hash-password -- "…"` and paste the whole line (it starts with `$2b$`). Changing the variable requires a redeploy. |
| "Something went wrong" on every request | `MONGO_URI` or `JWT_SECRET` is missing. Check the Vercel environment variables and redeploy. |
| Login works, list stays empty with an error | Atlas Network Access still blocks Vercel, or the database user cannot read `outreach_tracker`. Recheck step 1 (privileges) and step 2 (`0.0.0.0/0`). |
| "Too many failed attempts" | Five wrong passwords from the same address lock login for 15 minutes. Wait, then try again. |
| Changes are rejected as "Cross-site request blocked" | You opened the app through a different URL than `APP_ORIGIN`. Delete or correct `APP_ORIGIN`, or use that exact URL. |
| Yellow "Last backup" banner will not go away | The backup date is stored in Mongo. Clicking **Download backup (CSV)** while signed in updates it. |
| I need to change the password | Run `npm run hash-password` again, update `OWNER_PASSWORD_HASH` in Vercel, redeploy, sign in again. |
| I lost the password | Same as above: generate a new hash. There is no reset email by design. |

---

## What lives where

- **Frontend**: `src/` (Vite + React).
- **API**: one function, `api/[...route].ts`, routing every `/api` path; shared code in `lib/`.
- **Database** `outreach_tracker`:
  - `leads` — one document per company;
  - `loginattempts` — hashed IPs of failed logins, removed automatically by a TTL index;
  - `settings` — your last backup date, plus one undo slot per destructive action
    (`undo:import-replace`, `undo:delete-all`), so the two never overwrite each
    other. Undo copies expire after 30 days and are checked for size before a
    destructive action is allowed to run.
- **Security headers** are in `vercel.json`; the session cookie is httpOnly, Secure and
  SameSite=Strict and lasts seven days.
