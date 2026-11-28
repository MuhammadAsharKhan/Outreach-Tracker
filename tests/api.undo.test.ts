import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import { MongoClient, type Db } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

interface ApiResult {
  status: number;
  body: Record<string, unknown> & { items?: Array<Record<string, unknown>> };
}

let mongod: MongoMemoryServer;
let client: MongoClient;
let db: Db;
let server: http.Server;
let base = "";
let cookie = "";

async function api(method: string, path: string, body?: unknown): Promise<ApiResult> {
  const headers: Record<string, string> = {
    Origin: base,
    "Sec-Fetch-Site": "same-origin",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;

  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  for (const raw of response.headers.getSetCookie?.() ?? []) {
    const first = raw.split(";")[0];
    if (first.startsWith("ot_session=")) cookie = first;
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    parsed = { raw: text };
  }
  return { status: response.status, body: parsed as ApiResult["body"] };
}

const list = async () => (await api("GET", "/api/leads?limit=1000")).body.items ?? [];
const total = async () => (await api("GET", "/api/leads?limit=1000")).body.total as number;

async function seed(companies: string[]) {
  for (const company of companies) {
    await api("POST", "/api/leads", { company });
  }
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  process.env.MONGO_DB = "outreach_test";
  process.env.JWT_SECRET = "test-secret-value-that-is-long-enough";
  process.env.OWNER_PASSWORD_HASH = await bcrypt.hash("test-password", 4);

  const { default: handler } = await import("../api/[...route]");
  server = http.createServer((req, res) => {
    void (handler as unknown as (a: http.IncomingMessage, b: http.ServerResponse) => Promise<void>)(
      req,
      res,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  db = client.db("outreach_test");
}, 60000);

beforeEach(async () => {
  await db.collection("leads").deleteMany({});
  await db.collection<{ _id: string }>("settings").deleteMany({});
  await db.collection("loginattempts").deleteMany({});
  cookie = "";
  const login = await api("POST", "/api/login", { password: "test-password" });
  expect(login.status).toBe(200);
}, 20000);

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await client.close();
  await mongod.stop();
}, 20000);

describe("undo through the API", () => {
  it("restores every company after an import-replace", async () => {
    await seed(["Alpha Ltd", "Beta Ltd"]);
    const before = await list();

    const replaced = await api("POST", "/api/leads/import", {
      mode: "replace",
      rows: [{ company: "Imported Only" }],
    });
    expect(replaced.status).toBe(200);
    expect(await total()).toBe(1);

    const undo = await api("POST", "/api/leads/undo", { kind: "import-replace" });
    expect(undo.status).toBe(200);
    expect(undo.body.restored).toBe(2);

    expect(await list()).toEqual(before);
    expect((await api("POST", "/api/leads/undo", { kind: "import-replace" })).status).toBe(404);
  });

  it("restores every company after delete-all", async () => {
    await seed(["Alpha Ltd", "Beta Ltd"]);
    const before = await list();

    const deleted = await api("DELETE", "/api/leads");
    expect(deleted.status).toBe(200);
    expect(deleted.body.deleted).toBe(2);
    expect(await total()).toBe(0);

    const undo = await api("POST", "/api/leads/undo", { kind: "delete-all" });
    expect(undo.status).toBe(200);
    expect(undo.body.restored).toBe(2);
    expect(await list()).toEqual(before);
  });

  it("keeps both undos when a replace is followed by a delete-all", async () => {
    await seed(["Original One", "Original Two"]);
    const original = await list();

    await api("POST", "/api/leads/import", {
      mode: "replace",
      rows: [{ company: "Imported Row" }],
    });
    const replaced = await list();

    expect((await api("DELETE", "/api/leads")).body.deleted).toBe(1);
    expect(await total()).toBe(0);

    const pending = await api("GET", "/api/leads/undo");
    expect(pending.body.pending).toMatchObject({ kind: "delete-all", count: 1 });

    expect((await api("POST", "/api/leads/undo", { kind: "delete-all" })).body.restored).toBe(1);
    expect(await list()).toEqual(replaced);

    const next = await api("GET", "/api/leads/undo");
    expect(next.body.pending).toMatchObject({ kind: "import-replace", count: 2 });

    expect((await api("POST", "/api/leads/undo", { kind: "import-replace" })).body.restored).toBe(2);
    expect(await list()).toEqual(original);
    expect((await api("GET", "/api/leads/undo")).body.pending).toBeNull();
  });

  it("leaves the list untouched when the snapshot cannot be saved", async () => {
    const big = Array.from({ length: 7000 }, (_, index) => ({
      company: `Big ${index}`,
      contact: "",
      reach: "",
      channel: "",
      sentOn: "",
      nextOn: "",
      status: "Not sent",
      notes: "x".repeat(1900),
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    await db.collection("leads").insertMany(big);

    const deleted = await api("DELETE", "/api/leads");
    expect(deleted.status).toBe(422);
    expect(String(deleted.body.error)).toContain("CSV backup");

    expect(await db.collection("leads").countDocuments()).toBe(7000);
    expect(await db.collection<{ _id: string }>("settings").countDocuments({ _id: "undo:delete-all" })).toBe(0);
  }, 30000);

  it("answers 404 when there is no snapshot to undo", async () => {
    const undo = await api("POST", "/api/leads/undo", { kind: "delete-all" });
    expect(undo.status).toBe(404);
    expect(undo.body.error).toBe("There is no change to undo.");
  });

  it("drops a snapshot older than 30 days", async () => {
    await seed(["Stale Co"]);
    await api("DELETE", "/api/leads");

    await db
      .collection<{ _id: string }>("settings")
      .updateOne({ _id: "undo:delete-all" }, { $set: { savedAt: new Date(Date.now() - 31 * 86400000) } });

    const undo = await api("POST", "/api/leads/undo", { kind: "delete-all" });
    expect(undo.status).toBe(404);
    expect(await db.collection<{ _id: string }>("settings").countDocuments({ _id: "undo:delete-all" })).toBe(0);
  });

  it("clears the snapshot when the banner is dismissed", async () => {
    await seed(["Dismissed Co"]);
    await api("DELETE", "/api/leads");
    expect((await api("GET", "/api/leads/undo")).body.pending).toMatchObject({ kind: "delete-all" });

    const dismissed = await api("DELETE", "/api/leads/undo");
    expect(dismissed.status).toBe(200);
    expect(dismissed.body).toMatchObject({ ok: true, kind: "delete-all" });

    expect((await api("GET", "/api/leads/undo")).body.pending).toBeNull();
    expect((await api("POST", "/api/leads/undo", { kind: "delete-all" })).status).toBe(404);
  });
});
