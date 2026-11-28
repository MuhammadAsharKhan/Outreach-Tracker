import type { Db } from "mongodb";

export const MAX_ATTEMPTS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;
export const ATTEMPT_TTL_SECONDS = 15 * 60;

interface AttemptDoc {
  ipHash: string;
  createdAt: Date;
  expiresAt: Date;
}

function attempts(db: Db) {
  return db.collection<AttemptDoc>("loginattempts");
}

/** Locked while five failures from the same hashed IP are still inside the window. */
export async function isLockedOut(db: Db, ipHash: string): Promise<boolean> {
  const since = new Date(Date.now() - LOCKOUT_MS);
  const count = await attempts(db).countDocuments({ ipHash, createdAt: { $gte: since } });
  return count >= MAX_ATTEMPTS;
}

export async function recordFailedAttempt(db: Db, ipHash: string): Promise<void> {
  const now = new Date();
  await attempts(db).insertOne({
    ipHash,
    createdAt: now,
    expiresAt: new Date(now.getTime() + LOCKOUT_MS),
  });
}

export async function clearFailedAttempts(db: Db, ipHash: string): Promise<void> {
  await attempts(db).deleteMany({ ipHash });
}
