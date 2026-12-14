import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";

// Fresh IndexedDB and fresh modules per test (persist.ts caches its connection).
let importNativeFiles: (n: number, files: File[]) => Promise<boolean>;
let P: typeof import("../app/persist");
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  vi.resetModules();
  P = await import("../app/persist");
  importNativeFiles = (await import("./nativeSaves")).importNativeFiles;
});
const listSlots = () => P.listSlots();
const loadSlot = (n: number) => P.loadSlot(n);
const saveSlot = (n: number, p: unknown, w?: Date) => P.saveSlot(n, p, w);

const file = (name: string, data: number[], modified: number) =>
  new File([new Uint8Array(data)], name, { lastModified: modified });
const T1 = new Date(2023, 4, 6, 7, 8).getTime();

describe("importNativeFiles", () => {
  it("stores the picked files as the native save of that slot, newest file time as date, replacing what it held", async () => {
    await saveSlot(1, { mine: true }, new Date(2020, 0, 1, 0, 0));
    const ok = await importNativeFiles(1, [
      file("GALAXY.SCN", [1, 2], T1 - 1000),
      file("ecosav.11", [3], T1),
    ]);
    expect(ok).toBe(true);
    expect((await listSlots())[0].date).toBe("2023-05-06 07:08");
    const p = (await loadSlot(1)) as { native: Record<string, ArrayBuffer> };
    expect(Object.keys(p.native).sort()).toEqual(["GALAXY.SCN", "ecosav.11"]);
    expect([...new Uint8Array(p.native["GALAXY.SCN"])]).toEqual([1, 2]);
  });

  it("files that are not a save (no GALAXY.SCN) leave the slot alone and report false", async () => {
    await saveSlot(2, { mine: true }, new Date(2020, 0, 1, 0, 0));
    expect(await importNativeFiles(2, [file("notes.txt", [1], T1)])).toBe(
      false,
    );
    expect(await loadSlot(2)).toEqual({ mine: true });
  });
});
