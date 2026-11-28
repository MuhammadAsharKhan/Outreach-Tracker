import { ObjectId } from "mongodb";
import type { Db } from "mongodb";
import { describe, expect, it } from "vitest";
import { HttpError } from "../lib/http";
import { MAX_SNAPSHOT_BYTES, SNAPSHOT_TTL_MS, clear, peek, save, take } from "../lib/undo";

interface Row {
  _id: string;
  kind?: string;
  docs?: unknown[];
  savedAt?: Date;
  expiresAt?: Date;
}

type RowSet = { kind: string; docs: unknown[]; savedAt: Date; expiresAt: Date };

function fakeDb(seed: Row[] = []) {
  const store = new Map(seed.map((row) => [row._id, row]));
  const collection = {
    async updateOne(filter: { _id: string }, update: { $set: RowSet }, options?: { upsert?: boolean }) {
      if (!store.has(filter._id) && !options?.upsert) return { acknowledged: true };
      store.set(filter._id, { _id: filter._id, ...update.$set });
      return { acknowledged: true };
    },
    async findOne(filter: { _id: string }) {
      return store.get(filter._id) ?? null;
    },
    find(filter: { _id: { $in: string[] } }) {
      const rows = filter._id.$in
        .map((id) => store.get(id))
        .filter((row): row is Row => Boolean(row));
      return {
        sort() {
          rows.sort((a, b) => (b.savedAt?.getTime() ?? 0) - (a.savedAt?.getTime() ?? 0));
          return {
            async toArray() {
              return rows;
            },
          };
        },
      };
    },
    async deleteOne(filter: { _id: string }) {
      store.delete(filter._id);
      return { acknowledged: true, deletedCount: 1 };
    },
  };
  return { store, db: { collection: () => collection } as unknown as Db };
}

type LeadRow = { company: string };

function lead(company: string) {
  return { _id: new ObjectId(), company };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
    return 200;
  } catch (error) {
    return error instanceof HttpError ? error.status : -1;
  }
}

describe("undo snapshots", () => {
  it("saves and takes a snapshot with ids and fields intact", async () => {
    const { db } = fakeDb();
    const docs = [lead("Alpha"), lead("Beta")];

    await save<LeadRow>(db, "import-replace", docs);
    const snapshot = await take<LeadRow>(db, "import-replace");

    expect(snapshot.kind).toBe("import-replace");
    expect(snapshot.count).toBe(2);
    expect(snapshot.docs).toEqual(docs);
    expect(snapshot.docs[0]._id.toHexString()).toBe(docs[0]._id.toHexString());
  });

  it("keeps each action's snapshot when the other action runs (double save)", async () => {
    const { db, store } = fakeDb();

    await save<LeadRow>(db, "import-replace", [lead("Replaced A")]);
    await save<LeadRow>(db, "delete-all", [lead("Deleted B")]);
    await save<LeadRow>(db, "import-replace", [lead("Replaced C")]);

    expect([...store.keys()].sort()).toEqual(["undo:delete-all", "undo:import-replace"]);
    expect((await take<LeadRow>(db, "delete-all")).docs.map((d) => d.company)).toEqual(["Deleted B"]);
    expect((await take<LeadRow>(db, "import-replace")).docs.map((d) => d.company)).toEqual([
      "Replaced C",
    ]);
  });

  it("peeks at the newest snapshot", async () => {
    const now = Date.now();
    const { db } = fakeDb([
      {
        _id: "undo:import-replace",
        kind: "import-replace",
        docs: [],
        savedAt: new Date(now - 60_000),
        expiresAt: new Date(now),
      },
      {
        _id: "undo:delete-all",
        kind: "delete-all",
        docs: [],
        savedAt: new Date(now - 1_000),
        expiresAt: new Date(now),
      },
    ]);

    expect((await peek(db))?.kind).toBe("delete-all");
  });

  it("refuses a snapshot over the size limit and writes nothing", async () => {
    const { db, store } = fakeDb();
    const huge = [{ _id: new ObjectId(), company: "Huge", notes: "x".repeat(MAX_SNAPSHOT_BYTES) }];

    expect(await statusOf(save(db, "delete-all", huge))).toBe(422);
    expect(store.size).toBe(0);
  });

  it("treats a snapshot older than 30 days as gone and removes it", async () => {
    const stale = new Date(Date.now() - SNAPSHOT_TTL_MS - 1_000);
    const { db, store } = fakeDb([
      {
        _id: "undo:delete-all",
        kind: "delete-all",
        docs: [],
        savedAt: stale,
        expiresAt: new Date(stale.getTime() + SNAPSHOT_TTL_MS),
      },
    ]);

    expect(await statusOf(take(db, "delete-all"))).toBe(404);
    expect(store.size).toBe(0);
    expect(await peek(db)).toBeNull();
  });

  it("answers 409 when a slot holds a different action's snapshot", async () => {
    const { db } = fakeDb([
      {
        _id: "undo:import-replace",
        kind: "delete-all",
        docs: [],
        savedAt: new Date(),
        expiresAt: new Date(Date.now() + SNAPSHOT_TTL_MS),
      },
    ]);

    expect(await statusOf(take(db, "import-replace"))).toBe(409);
  });

  it("clears only the slot it is given", async () => {
    const { db, store } = fakeDb();
    await save<LeadRow>(db, "import-replace", [lead("Alpha")]);
    await save<LeadRow>(db, "delete-all", [lead("Beta")]);

    await clear(db, "delete-all");

    expect([...store.keys()]).toEqual(["undo:import-replace"]);
  });
});
