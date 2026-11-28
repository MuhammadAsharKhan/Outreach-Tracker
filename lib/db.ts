import { MongoClient, type Db } from "mongodb";
import { DATABASE_NAME } from "./constants.js";

// One promise per warm serverless instance: cold starts reuse the connection
// instead of opening a new one for every request.
let cached: Promise<Db> | null = null;

export function getDb(): Promise<Db> {
  if (!cached) {
    cached = connect().catch((error: unknown) => {
      cached = null;
      throw error;
    });
  }
  return cached;
}

async function connect(): Promise<Db> {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is not set");

  const client = new MongoClient(uri, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 8000,
    retryWrites: true,
  });

  await client.connect();
  const db = client.db(process.env.MONGO_DB || DATABASE_NAME);
  await ensureIndexes(db);
  return db;
}

async function ensureIndexes(db: Db): Promise<void> {
  try {
    await db.collection("leads").createIndexes([
      { key: { status: 1, nextOn: 1 }, name: "status_nextOn" },
      { key: { company: 1 }, name: "company" },
      { key: { contact: 1 }, name: "contact" },
      { key: { reach: 1 }, name: "reach" },
      { key: { nextOn: 1 }, name: "nextOn" },
      { key: { createdAt: -1 }, name: "createdAt" },
    ]);
    await db.collection("loginattempts").createIndexes([
      { key: { ipHash: 1, createdAt: 1 }, name: "ipHash_createdAt" },
      { key: { expiresAt: 1 }, name: "expiresAt_ttl", expireAfterSeconds: 0 },
    ]);
  } catch (error) {
    console.error("index_setup_failed", error instanceof Error ? error.message : "unknown");
  }
}
