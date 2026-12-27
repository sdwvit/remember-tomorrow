// IndexedDB persistence: settings (one record) and 8 save slots (date + opaque payload).
export type SlotInfo = { n: number; date: string | null };
export const SLOT_COUNT = 8;

const DB_NAME = "remember-tomorrow";
const KV = "kv"; // key "settings" -> object
const SLOTS = "slots"; // key n -> { n, date, version, meta, payload }
const AUTO = "auto"; // key "current" -> { date, version, meta, payload }: the game as it was after the last committed command
export const SAVE_VERSION = 2; // version of the record format around the engine's own save (which carries its own version)
export type SaveMeta = { scenario?: string; revision?: number; slot?: number }; // slot: the save slot the game occupies (the autosave writes into it too)
export type SaveRecord = {
  date: string;
  version: number;
  meta: SaveMeta;
  payload: unknown;
};

let dbp: Promise<IDBDatabase> | null = null;
const db = () =>
  (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 2);
    r.onupgradeneeded = () => {
      const names = r.result.objectStoreNames; // upgrade from v1 keeps kv and slots
      if (!names.contains(KV)) {
        r.result.createObjectStore(KV);
      }
      if (!names.contains(SLOTS)) {
        r.result.createObjectStore(SLOTS, { keyPath: "n" });
      }
      if (!names.contains(AUTO)) {
        r.result.createObjectStore(AUTO);
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));

/** Drop the cached connection (tests swap the IndexedDB factory under it). */
export const closeDb = async () => {
  const d = await dbp?.catch(() => null);
  d?.close();
  dbp = null;
};

const run = async <T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode);
    const rq = f(tx.objectStore(store));
    tx.oncomplete = () => res(rq.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
};

export const loadSettings = async <T extends object>(): Promise<Partial<T>> => {
  try {
    return ((await run<T | undefined>(KV, "readonly", (s) => s.get("settings"))) ?? {}) as Partial<T>;
  } catch (e) {
    console.warn("loadSettings", e);
    return {};
  }
};

export const saveSettings = (v: object) =>
  run(KV, "readwrite", (s) => s.put(v, "settings")).catch((e) => console.warn("saveSettings", e));

const inRange = (n: number) => Number.isInteger(n) && n >= 1 && n <= SLOT_COUNT;

const stamp = (when?: Date) => {
  const p = (x: number) => String(x).padStart(2, "0");
  const t = when ?? new Date();
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
};

// One put in one transaction: the record (snapshot, version and slot metadata together) is written whole or not at all. A put that throws
// (a payload that cannot be cloned) or a transaction that aborts leaves the previous record exactly as it was, and the promise rejects.
const putAtomic = async (store: string, record: unknown, key?: IDBValidKey): Promise<void> => {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, "readwrite");
    tx.oncomplete = () => res();
    tx.onerror = tx.onabort = () => rej(tx.error ?? new Error("save aborted"));
    try {
      tx.objectStore(store).put(record, key);
    } catch (e) {
      try {
        tx.abort();
      } catch {
        /* already finished */
      }
      rej(e);
    }
  });
};

export const saveSlot = async (n: number, payload: unknown, when?: Date, meta: SaveMeta = {}): Promise<SlotInfo> => {
  if (!inRange(n)) {
    throw new RangeError(`slot ${n}`);
  }
  const date = stamp(when);
  await putAtomic(SLOTS, { n, date, version: SAVE_VERSION, meta, payload });
  return { n, date };
};

export const loadSlotRecord = async (n: number): Promise<SaveRecord | null> => {
  if (!inRange(n)) {
    return null;
  }
  const r = await run<SaveRecord | undefined>(SLOTS, "readonly", (s) => s.get(n));
  return r ?? null;
};

export const loadSlot = async (n: number): Promise<unknown | null> => {
  if (!inRange(n)) {
    return null;
  }
  return (await loadSlotRecord(n))?.payload ?? null;
};

export const listSlots = async (): Promise<SlotInfo[]> => {
  const all = await run<{ n: number; date: string }[]>(SLOTS, "readonly", (s) => s.getAll());
  return Array.from({ length: SLOT_COUNT }, (_, i) => ({
    n: i + 1,
    date: all.find((r) => r.n === i + 1)?.date ?? null,
  }));
};

// The autosave: written after every committed command so a reload gets the game back (and into the game's own slot, see host.ts).
export const saveAuto = (payload: unknown, meta: SaveMeta = {}, when?: Date) =>
  putAtomic(AUTO, { date: stamp(when), version: SAVE_VERSION, meta, payload }, "current");
export const clearAuto = async (): Promise<void> => void (await run(AUTO, "readwrite", (s) => s.delete("current")));
export const loadAuto = async (): Promise<SaveRecord | null> => {
  const r = await run<SaveRecord | undefined>(AUTO, "readonly", (s) => s.get("current"));
  return r ?? null;
};

export const deleteSlot = async (n: number) => {
  if (!inRange(n)) {
    throw new RangeError(`slot ${n}`);
  }
  await run(SLOTS, "readwrite", (s) => s.delete(n));
};

export const parseSlotBackup = (json: string): SaveRecord & { n: number } => {
  const record = JSON.parse(json);
  const engine = record?.payload?.engine;
  if (
    !inRange(record?.n) ||
    typeof record.date !== "string" ||
    !record.date ||
    record.version !== SAVE_VERSION ||
    typeof record.payload?.scenarioFile !== "string" ||
    engine?.version !== 1 ||
    typeof engine.scenario !== "string" ||
    !engine.scenario ||
    !Number.isInteger(engine.revision) ||
    !Number.isFinite(engine.seed)
  ) {
    throw new Error("Invalid save backup");
  }
  return record;
};

export const restoreSlot = (record: SaveRecord & { n: number }) => putAtomic(SLOTS, record);
