import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb";
import { ALL_TABLES, SCOPED_TABLES, type StorageAdapter, type TableName, type Tx } from "./adapter";

export const DB_NAME = "maple-creek-ids";
export const DB_VERSION = 3;

/** Add one numbered step per release. Never edit a step that has shipped. */
async function migrate(db: IDBPDatabase, from: number, tx: IDBPTransaction<unknown, string[], "versionchange">) {
  if (from < 1) {
    for (const name of ALL_TABLES) {
      const store = db.createObjectStore(name, { keyPath: "id" });
      if ((SCOPED_TABLES as string[]).includes(name)) store.createIndex("byTeam", "teamId");
    }
  }
  if (from < 2) {
    // Meeting ratings and messages to share. Older meetings simply have none.
    for (const s of await tx.objectStore("sessions").getAll())
      await tx.objectStore("sessions").put({ ...s, ratings: {}, messages: "" });
    for (const s of await tx.objectStore("snapshots").getAll())
      await tx.objectStore("snapshots").put({ ...s, recap: { ...s.recap, rating: null, messages: "" } });
  }
  // The issue inbox. A new database already has it from the first step.
  if (from < 3 && !db.objectStoreNames.contains("inbox")) db.createObjectStore("inbox", { keyPath: "id" }).createIndex("byTeam", "teamId");
}

export function createIdbAdapter(name = DB_NAME): StorageAdapter {
  let opened: Promise<IDBPDatabase> | null = null;
  const open = () => {
    opened ??= openDB(name, DB_VERSION, {
      upgrade: (db, from, _to, tx) => migrate(db, from, tx),
      // Let a newer tab upgrade instead of blocking it.
      blocking: (_c, _b, event) => (event.target as IDBDatabase).close(),
      terminated: () => (opened = null),
    }).catch((error: unknown) => {
      opened = null;
      throw error;
    });
    return opened;
  };

  return {
    async run(mode, fn) {
      const db = await open();
      const t = db.transaction(ALL_TABLES, mode === "read" ? "readonly" : "readwrite");
      const done = t.done.then(
        () => null,
        (error: unknown) => error ?? new Error("The browser could not save this change."),
      );
      const tx = {
        get: (table: TableName, id: string) => t.objectStore(table).get(id),
        all: (table: TableName) => t.objectStore(table).getAll(),
        byTeam: (table: TableName, teamId: string) => t.objectStore(table).index("byTeam").getAll(teamId),
        put: async (table: TableName, value: unknown) => void (await t.objectStore(table).put!(value)),
        add: async (table: TableName, value: unknown) => void (await t.objectStore(table).add!(value)),
        remove: async (table: TableName, id: string) => void (await t.objectStore(table).delete!(id)),
      } as unknown as Tx;
      try {
        const result = await fn(tx);
        const failure = await done;
        if (failure) throw failure;
        return result;
      } catch (error) {
        try {
          t.abort();
        } catch {
          // Already finished or aborted.
        }
        await done;
        throw error;
      }
    },
    async close() {
      if (opened) (await opened).close();
      opened = null;
    },
  };
}
