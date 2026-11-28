import type { IncomingMessage, ServerResponse } from "node:http";
import { ObjectId, type Document, type Sort, type WithId } from "mongodb";
import {
  createSessionToken,
  clearSessionCookie,
  hashIp,
  sessionCookie,
  verifyPassword,
  verifySessionToken,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
} from "../lib/auth.js";
import {
  DEFAULT_STATUS,
  OPEN_STATUSES,
  REPLIED_STATUSES,
  type Channel,
  type Status,
} from "../lib/constants.js";
import { exportFileName, toCsv } from "../lib/csv.js";
import { isValidDate, todayUtc } from "../lib/dates.js";
import { getDb } from "../lib/db.js";
import {
  HttpError,
  clientIp,
  isSameOrigin,
  isSecureRequest,
  parseBody,
  parseQuery,
  readCookies,
  readJsonBody,
  sendCsv,
  sendError,
  sendJson,
} from "../lib/http.js";
import { applyStatusRules } from "../lib/lead-rules.js";
import {
  clearFailedAttempts,
  isLockedOut,
  recordFailedAttempt,
} from "../lib/rate-limit.js";
import {
  backupSchema,
  importSchema,
  leadCreateSchema,
  leadPatchSchema,
  leadsQuerySchema,
  loginSchema,
  type LeadPatchInput,
  type LeadsQuery,
  undoSchema,
} from "../lib/schemas.js";
import { escapeRegex } from "../lib/search.js";
import { clear, peek, save, take } from "../lib/undo.js";

interface LeadDoc {
  company: string;
  contact: string;
  reach: string;
  channel: Channel;
  sentOn: string;
  nextOn: string;
  status: Status;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

interface SettingsDoc {
  _id: string;
  lastBackupOn?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

interface LeadResponse {
  id: string;
  company: string;
  contact: string;
  reach: string;
  channel: Channel;
  sentOn: string;
  nextOn: string;
  status: Status;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

type ApiRequest = IncomingMessage & { body?: unknown };

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const PUBLIC_ROUTES = new Set(["POST /login", "GET /health"]);
const IMPORT_BATCH_SIZE = 500;

function leadsCollection() {
  return getDb().then((db) => db.collection<LeadDoc>("leads"));
}

function settingsCollection() {
  return getDb().then((db) => db.collection<SettingsDoc>("settings"));
}

function serializeLead(doc: WithId<LeadDoc>): LeadResponse {
  return {
    id: doc._id.toHexString(),
    company: doc.company ?? "",
    contact: doc.contact ?? "",
    reach: doc.reach ?? "",
    channel: doc.channel ?? "",
    sentOn: doc.sentOn ?? "",
    nextOn: doc.nextOn ?? "",
    status: doc.status ?? DEFAULT_STATUS,
    notes: doc.notes ?? "",
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : "",
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : "",
  };
}

function requireSession(req: IncomingMessage): void {
  const token = readCookies(req)[SESSION_COOKIE];
  if (!token || !verifySessionToken(token)) {
    throw new HttpError(401, "Sign in required.");
  }
}

function chunks<T>(items: T[], size: number): T[][] {
  const output: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    output.push(items.slice(index, index + size));
  }
  return output;
}

function todayFrom(value: string | null): string {
  return value && isValidDate(value) ? value : todayUtc();
}

function buildFilter(query: LeadsQuery, today: string): Document {
  const conditions: Document[] = [];

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    conditions.push({
      $or: [
        { company: pattern },
        { contact: pattern },
        { reach: pattern },
        { notes: pattern },
      ],
    });
  }
  if (query.status) conditions.push({ status: query.status });
  if (query.channel === "none") conditions.push({ channel: "" });
  else if (query.channel) conditions.push({ channel: query.channel });

  if (query.due === "1" || query.due === "true") {
    conditions.push({ nextOn: { $lte: today, $ne: "" }, status: { $in: [...OPEN_STATUSES] } });
  }

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0];
  return { $and: conditions };
}

async function login(req: ApiRequest, res: ServerResponse): Promise<void> {
  const body = parseBody(loginSchema, await readJsonBody(req));
  const db = await getDb();
  const ipHash = hashIp(clientIp(req));

  if (await isLockedOut(db, ipHash)) {
    res.setHeader("Retry-After", "900");
    throw new HttpError(429, "Too many failed attempts. Try again in 15 minutes.");
  }

  const ok = await verifyPassword(body.password);
  if (!ok) {
    await recordFailedAttempt(db, ipHash);
    throw new HttpError(401, "Incorrect password.");
  }

  await clearFailedAttempts(db, ipHash);
  res.setHeader(
    "Set-Cookie",
    sessionCookie(createSessionToken(), SESSION_TTL_SECONDS, isSecureRequest(req)),
  );
  sendJson(res, 200, { authenticated: true });
}

function logout(req: ApiRequest, res: ServerResponse): void {
  res.setHeader("Set-Cookie", clearSessionCookie(isSecureRequest(req)));
  sendJson(res, 200, { authenticated: false });
}

async function health(res: ServerResponse): Promise<void> {
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    sendJson(res, 200, { status: "ok", database: "ok" });
  } catch (error) {
    console.error("health_check_failed", error instanceof Error ? error.message : "unknown");
    sendJson(res, 503, { status: "error", database: "unavailable" });
  }
}

async function listLeads(
  res: ServerResponse,
  params: URLSearchParams,
): Promise<void> {
  const query = parseQuery(leadsQuerySchema, params);
  const today = query.today || todayUtc();
  const leads = await leadsCollection();
  const filter = buildFilter(query, today);
  const skip = (query.page - 1) * query.limit;

  const sort: Sort = query.sort === "recent" ? { createdAt: -1, _id: -1 } : { company: 1, _id: 1 };
  const pipeline: Document[] = [
    { $match: filter },
    {
      $addFields: {
        sortNextOn: { $cond: [{ $eq: ["$nextOn", ""] }, "9999-12-31", "$nextOn"] },
      },
    },
    { $sort: { sortNextOn: 1, company: 1 } },
    { $skip: skip },
    { $limit: query.limit },
    { $project: { sortNextOn: 0 } },
  ];

  // Three reads, one round-trip window: the page, its count and the global
  // tile numbers used to run one after another against a remote database.
  const [total, docs, rows] = await Promise.all([
    leads.countDocuments(filter),
    query.sort === "followup"
      ? leads.aggregate<WithId<LeadDoc>>(pipeline).toArray()
      : leads.find(filter).sort(sort).skip(skip).limit(query.limit).toArray(),
    leads.find({}, { projection: { status: 1, nextOn: 1 } }).toArray(),
  ]);

  let messaged = 0;
  let replied = 0;
  let followUpsDue = 0;
  for (const row of rows) {
    const status = row.status ?? DEFAULT_STATUS;
    if (status !== "Not sent") messaged += 1;
    if (REPLIED_STATUSES.includes(status)) replied += 1;
    if (row.nextOn && row.nextOn <= today && OPEN_STATUSES.includes(status)) followUpsDue += 1;
  }

  sendJson(res, 200, {
    items: docs.map(serializeLead),
    total,
    page: query.page,
    limit: query.limit,
    hasMore: skip + docs.length < total,
    summary: {
      companies: rows.length,
      messaged,
      replied,
      replyRate: messaged === 0 ? null : replied / messaged,
      followUpsDue,
    },
    today,
  });
}

async function createLead(req: ApiRequest, res: ServerResponse): Promise<void> {
  const input = parseBody(leadCreateSchema, await readJsonBody(req));
  const leads = await leadsCollection();
  const now = new Date();
  const doc: LeadDoc = { ...input, createdAt: now, updatedAt: now };
  const result = await leads.insertOne(doc);
  sendJson(res, 201, { lead: serializeLead({ ...doc, _id: result.insertedId }) });
}

async function patchLead(
  req: ApiRequest,
  res: ServerResponse,
  id: string,
): Promise<void> {
  if (!ObjectId.isValid(id)) throw new HttpError(404, "Company not found.");
  const patch = parseBody(leadPatchSchema, await readJsonBody(req)) as LeadPatchInput;
  const { today: clientToday, ...fields } = patch;

  const leads = await leadsCollection();
  const _id = new ObjectId(id);
  const current = await leads.findOne({ _id });
  if (!current) throw new HttpError(404, "Company not found.");

  const today = clientToday || todayUtc();
  const updates = applyStatusRules(
    { status: current.status, sentOn: current.sentOn, nextOn: current.nextOn },
    fields,
    today,
  );

  const updated = await leads.findOneAndUpdate(
    { _id },
    { $set: { ...updates, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw new HttpError(404, "Company not found.");

  sendJson(res, 200, { lead: serializeLead(updated) });
}

async function deleteLead(res: ServerResponse, id: string): Promise<void> {
  if (!ObjectId.isValid(id)) throw new HttpError(404, "Company not found.");
  const leads = await leadsCollection();
  const result = await leads.deleteOne({ _id: new ObjectId(id) });
  if (result.deletedCount === 0) throw new HttpError(404, "Company not found.");
  sendJson(res, 200, { ok: true });
}

async function deleteAllLeads(res: ServerResponse): Promise<void> {
  const db = await getDb();
  const leads = db.collection<LeadDoc>("leads");
  const existing = await leads.find({}).toArray();

  if (existing.length > 0) {
    await save(db, "delete-all", existing);
    await leads.deleteMany({});
  }

  sendJson(res, 200, { deleted: existing.length });
}

async function exportLeads(res: ServerResponse, params: URLSearchParams): Promise<void> {
  const today = todayFrom(params.get("today"));
  const leads = await leadsCollection();
  const docs = await leads.find({}).sort({ company: 1, _id: 1 }).toArray();
  const csv = toCsv(
    docs.map((doc) => ({
      company: doc.company ?? "",
      contact: doc.contact ?? "",
      reach: doc.reach ?? "",
      channel: doc.channel ?? "",
      sentOn: doc.sentOn ?? "",
      nextOn: doc.nextOn ?? "",
      status: doc.status ?? DEFAULT_STATUS,
      notes: doc.notes ?? "",
    })),
  );
  sendCsv(res, exportFileName(today), csv);
}

async function importLeads(req: ApiRequest, res: ServerResponse): Promise<void> {
  const input = parseBody(importSchema, await readJsonBody(req));
  const db = await getDb();
  const leads = db.collection<LeadDoc>("leads");
  const now = new Date();
  const docs: LeadDoc[] = input.rows.map((row) => ({ ...row, createdAt: now, updatedAt: now }));

  if (input.mode === "replace") {
    const existing = await leads.find({}).toArray();
    if (existing.length > 0) await save(db, "import-replace", existing);
    await leads.deleteMany({});
  }

  let inserted = 0;
  for (const batch of chunks(docs, IMPORT_BATCH_SIZE)) {
    if (batch.length === 0) continue;
    await leads.insertMany(batch);
    inserted += batch.length;
  }

  sendJson(res, 200, { mode: input.mode, inserted });
}

async function undoLast(req: ApiRequest, res: ServerResponse): Promise<void> {
  const body = parseBody(undoSchema, await readJsonBody(req));
  const db = await getDb();
  const snapshot = await take<LeadDoc>(db, body.kind);

  const leads = db.collection<LeadDoc>("leads");
  await leads.deleteMany({});
  for (const batch of chunks(snapshot.docs, IMPORT_BATCH_SIZE)) {
    if (batch.length === 0) continue;
    await leads.insertMany(batch);
  }
  await clear(db, body.kind);

  sendJson(res, 200, { restored: snapshot.count, kind: snapshot.kind });
}

async function getUndo(res: ServerResponse): Promise<void> {
  const snapshot = await peek<LeadDoc>(await getDb());
  if (!snapshot) {
    sendJson(res, 200, { pending: null });
    return;
  }
  sendJson(res, 200, {
    pending: { kind: snapshot.kind, savedAt: snapshot.savedAt.toISOString(), count: snapshot.count },
  });
}

async function dismissUndo(res: ServerResponse): Promise<void> {
  const db = await getDb();
  const snapshot = await peek<LeadDoc>(db);
  if (!snapshot) throw new HttpError(404, "There is no change to undo.");
  await clear(db, snapshot.kind);
  sendJson(res, 200, { ok: true, kind: snapshot.kind });
}

async function getBackupSetting(res: ServerResponse): Promise<void> {
  const settings = await settingsCollection();
  const doc = await settings.findOne({ _id: "app" });
  const value = doc && typeof doc.lastBackupOn === "string" ? doc.lastBackupOn : "";
  sendJson(res, 200, { lastBackupOn: isValidDate(value) ? value : "" });
}

async function setBackupSetting(req: ApiRequest, res: ServerResponse): Promise<void> {
  const body = parseBody(backupSchema, await readJsonBody(req));
  const settings = await settingsCollection();
  await settings.updateOne(
    { _id: "app" },
    { $set: { lastBackupOn: body.date, updatedAt: new Date() } },
    { upsert: true },
  );
  sendJson(res, 200, { lastBackupOn: body.date });
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    const method = (req.method ?? "GET").toUpperCase();
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    // Vercel passes the matched route back as a query param: `...route` from
    // the filesystem catch-all and `path` from the splat rewrite in
    // vercel.json. The query schemas are strict, so drop them first.
    url.searchParams.delete("...route");
    url.searchParams.delete("path");
    const segments = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
    const route = `${method} /${segments.join("/")}`;

    if (WRITE_METHODS.has(method) && !isSameOrigin(req)) {
      throw new HttpError(403, "Cross-site request blocked.");
    }
    if (!PUBLIC_ROUTES.has(route)) requireSession(req);

    if (segments[0] === "leads" && segments.length === 2 && segments[1] !== "undo") {
      if (method === "PATCH") return await patchLead(req, res, segments[1]);
      if (method === "DELETE") return await deleteLead(res, segments[1]);
    }

    switch (route) {
      case "POST /login":
        return await login(req, res);
      case "POST /logout":
        return logout(req, res);
      case "GET /me":
        return sendJson(res, 200, { authenticated: true });
      case "GET /health":
        return await health(res);
      case "GET /leads":
        return await listLeads(res, url.searchParams);
      case "POST /leads":
        return await createLead(req, res);
      case "DELETE /leads":
        return await deleteAllLeads(res);
      case "GET /leads/export":
        return await exportLeads(res, url.searchParams);
      case "POST /leads/import":
        return await importLeads(req, res);
      case "GET /leads/undo":
        return await getUndo(res);
      case "POST /leads/undo":
        return await undoLast(req, res);
      case "DELETE /leads/undo":
        return await dismissUndo(res);
      case "GET /settings/backup":
        return await getBackupSetting(res);
      case "POST /settings/backup":
        return await setBackupSetting(req, res);
      default:
        throw new HttpError(404, "Not found.");
    }
  } catch (error) {
    if (res.writableEnded) return;
    if (error instanceof HttpError) {
      sendError(res, error.status, error.message);
      return;
    }
    console.error("api_error", error instanceof Error ? error.message : "unknown");
    sendError(res, 500, "Something went wrong. Please try again.");
  }
}
