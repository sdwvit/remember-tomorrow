// The player's own designs, kept in IndexedDB (own database, so persist.ts's schema stays untouched).
import type { Draft } from "./designData";

const DB = "remember-tomorrow-designs";
const STORE = "designs"; // key = design name
const HIDDEN = "hidden"; // stock designs the player deleted, key = "<bodyId>/<name>": the Constructor lists them no more

let dbp: Promise<IDBDatabase> | null = null;
const db = () =>
  (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const names = r.result.objectStoreNames;
      if (!names.contains(STORE)) {
        r.result.createObjectStore(STORE, { keyPath: "name" });
      }
      if (!names.contains(HIDDEN)) {
        r.result.createObjectStore(HIDDEN);
      }
    };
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
  store = STORE,
): Promise<T> => {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode);
    const rq = f(tx.objectStore(store));
    tx.oncomplete = () => res(rq.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
};

export const listDesigns = (): Promise<Draft[]> =>
  run<Draft[]>("readonly", (s) => s.getAll()).catch(() => []);
export const stockKey = (d: { bodyId: number; name: string }) => `${d.bodyId}/${d.name}`;
/** Save a design; a deleted stock design of its name and hull is listed again. */
export const saveDesign = async (d: Draft) => {
  await run("readwrite", (s) => s.put(d));
  await run("readwrite", (s) => s.delete(stockKey(d)), HIDDEN);
};
export const deleteDesign = (name: string) =>
  run("readwrite", (s) => s.delete(name));
/** The stock designs the player deleted ("<bodyId>/<name>"). */
export const listHiddenDesigns = (): Promise<string[]> =>
  run<IDBValidKey[]>("readonly", (s) => s.getAllKeys(), HIDDEN)
    .then((ks) => ks.map(String))
    .catch(() => []);
export const hideStockDesign = (d: { bodyId: number; name: string }) =>
  run("readwrite", (s) => s.put(true, stockKey(d)), HIDDEN);
