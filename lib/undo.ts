import type { Db, Document, WithId } from "mongodb";
import { HttpError } from "./http.js";

export const UNDO_KINDS = ["import-replace", "delete-all"] as const;
export type UndoKind = (typeof UNDO_KINDS)[number];

/** BSON documents cap at 16 MB; this leaves headroom for keys and encoding. */
export const MAX_SNAPSHOT_BYTES = 12 * 1024 * 1024;

/** A snapshot older than this is treated as gone and removed when it is read. */
export const SNAPSHOT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface Snapshot<T extends Document> {
  kind: UndoKind;
  docs: WithId<T>[];
  savedAt: Date;
  count: number;
}

interface SnapshotDoc<T extends Document> {
  _id: string;
  kind: UndoKind;
  docs: WithId<T>[];
  savedAt: Date;
  expiresAt: Date;
}

/**
 * Each destructive action owns its own slot, so a second action can never
 * overwrite the first action's undo and no data becomes unrecoverable.
 */
function slot(kind: UndoKind): string {
  return `undo:${kind}`;
}

function collection<T extends Document>(db: Db) {
  return db.collection<SnapshotDoc<T>>("settings");
}

/** Size of the snapshot as stored, estimated before anything is written. */
export function estimateBytes(docs: unknown[]): number {
  return Buffer.byteLength(JSON.stringify(docs), "utf8");
}

function isExpired(savedAt: Date | undefined): boolean {
  if (!(savedAt instanceof Date)) return true;
  return Date.now() - savedAt.getTime() > SNAPSHOT_TTL_MS;
}

function toSnapshot<T extends Document>(doc: SnapshotDoc<T>): Snapshot<T> {
  const docs = doc.docs ?? [];
  return { kind: doc.kind, docs, savedAt: doc.savedAt, count: docs.length };
}

/**
 * Stores the list a destructive write is about to replace or remove. Refuses
 * with 422 before writing when the snapshot would not fit in one document, so
 * a failed snapshot can never be followed by a destructive write.
 */
export async function save<T extends Document>(
  db: Db,
  kind: UndoKind,
  docs: WithId<T>[],
): Promise<void> {
  if (estimateBytes(docs) > MAX_SNAPSHOT_BYTES) {
    throw new HttpError(
      422,
      "This list is too large to keep an undo copy of (over 12 MB). Download a CSV backup first, then remove rows in smaller batches.",
    );
  }

  const now = new Date();
  await collection<T>(db).updateOne(
    { _id: slot(kind) },
    {
      $set: {
        kind,
        docs,
        savedAt: now,
        expiresAt: new Date(now.getTime() + SNAPSHOT_TTL_MS),
      },
    },
    { upsert: true },
  );
}

/** The snapshot for one action; 404 when it is missing or expired. */
export async function take<T extends Document>(db: Db, kind: UndoKind): Promise<Snapshot<T>> {
  const doc = await collection<T>(db).findOne({ _id: slot(kind) });
  if (!doc) throw new HttpError(404, "There is no change to undo.");

  if (doc.kind !== kind) throw new HttpError(409, "That undo belongs to a different action.");

  if (isExpired(doc.savedAt)) {
    await clear(db, kind);
    throw new HttpError(404, "That undo has expired.");
  }

  return toSnapshot(doc);
}

/** The newest snapshot still valid, used for the banner. */
export async function peek<T extends Document>(db: Db): Promise<Snapshot<T> | null> {
  const docs = await collection<T>(db)
    .find({ _id: { $in: UNDO_KINDS.map(slot) } })
    .sort({ savedAt: -1 })
    .toArray();

  for (const doc of docs) {
    if (isExpired(doc.savedAt)) {
      await clear(db, doc.kind);
      continue;
    }
    return toSnapshot(doc);
  }

  return null;
}

/** Drops one action's snapshot once it has been restored or dismissed. */
export async function clear(db: Db, kind: UndoKind): Promise<void> {
  await db.collection<{ _id: string }>("settings").deleteOne({ _id: slot(kind) });
}
