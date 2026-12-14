// The player's own designs, kept in IndexedDB (own database, so persist.ts's schema stays untouched).
import type { Draft } from "./designData";

const DB = "remember-tomorrow-designs";
const STORE = "designs"; // key = design name

let dbp: Promise<IDBDatabase> | null = null;
const db = () =>
  (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore(STORE, { keyPath: "name" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));

/** Drop the cached connection (tests swap the IndexedDB factory under it). */
export const closeDesignDb = async () => {
  (await dbp?.catch(() => null))?.close();
  dbp = null;
};

const run = async <T>(
  mode: IDBTransactionMode,
  f: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> => {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(STORE, mode);
    const rq = f(tx.objectStore(STORE));
    tx.oncomplete = () => res(rq.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
};

export const listDesigns = (): Promise<Draft[]> =>
  run<Draft[]>("readonly", (s) => s.getAll()).catch(() => []);
export const saveDesign = (d: Draft) => run("readwrite", (s) => s.put(d));
export const deleteDesign = (name: string) =>
  run("readwrite", (s) => s.delete(name));
