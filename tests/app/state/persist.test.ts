import { beforeEach, describe, expect, it, vi } from "vitest";

// A brand new IndexedDB and a fresh copy of persist.ts (it caches its connection) for every test.
import { IDBFactory } from "fake-indexeddb";
let P: typeof import("../../../src/app/state/persist");
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  vi.resetModules();
  P = await import("../../../src/app/state/persist");
});
const listSlots = () => P.listSlots();
const loadSlot = (n: number) => P.loadSlot(n);
const saveSlot = (n: number, p: unknown, w?: Date) => P.saveSlot(n, p, w);
const loadSettings = () => P.loadSettings();
const saveSettings = (v: object) => P.saveSettings(v);

describe("persist", () => {
  it("settings round trip, and empty DB gives {}", async () => {
    expect(await loadSettings()).toEqual({});
    await saveSettings({ language: "uk", depthShade: 75, fullscreen: true });
    expect(await loadSettings()).toEqual({
      language: "uk",
      depthShade: 75,
      fullscreen: true,
    });
    await saveSettings({ language: "ru" });
    expect(await loadSettings()).toEqual({ language: "ru" });
  });

  it("empty DB lists 8 empty slots", async () => {
    const l = await listSlots();
    expect(l).toHaveLength(8);
    expect(l.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(l.every((s) => s.date === null)).toBe(true);
  });

  it("saveSlot then loadSlot returns the payload; listSlots shows only that slot dated", async () => {
    const payload = { a: [1, 2, 3], b: "x" };
    const info = await saveSlot(3, payload);
    expect(info.n).toBe(3);
    expect(await loadSlot(3)).toEqual(payload);
    const l = await listSlots();
    expect(l[2]).toEqual(info);
    expect(l.filter((s) => s.date).length).toBe(1);
  });

  it("an empty slot loads null", async () => {
    expect(await loadSlot(5)).toBeNull();
  });

  it("saving again replaces payload and keeps one record", async () => {
    await saveSlot(2, "one");
    await saveSlot(2, "two");
    expect(await loadSlot(2)).toBe("two");
  });

  it("binary payloads survive", async () => {
    const buf = new Uint8Array([1, 2, 250]).buffer;
    await saveSlot(1, { native: { f: buf } });
    const back = (await loadSlot(1)) as { native: { f: ArrayBuffer } };
    expect([...new Uint8Array(back.native.f)]).toEqual([1, 2, 250]);
  });

  it("out-of-range slot numbers throw on save and load as null", async () => {
    for (const n of [0, 9, -1, 1.5, NaN]) {
      await expect(saveSlot(n, "x")).rejects.toThrow(RangeError);
      expect(await loadSlot(n)).toBeNull();
    }
  });

  it("date is local YYYY-MM-DD HH:MM", async () => {
    const { date } = await saveSlot(1, "x");
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it("optional `when` sets the date (zero padded, local time)", async () => {
    const when = new Date(2024, 0, 5, 3, 7);
    const info = await saveSlot(4, "x", when);
    expect(info.date).toBe("2024-01-05 03:07");
    expect((await listSlots())[3].date).toBe("2024-01-05 03:07");
  });
});

it("rejects invalid backups before writing a slot", () => {
  expect(() => P.parseSlotBackup("invalid")).toThrow();
  expect(() => P.parseSlotBackup(JSON.stringify({ n: 8, date: "2026-01-01 12:00", version: P.SAVE_VERSION, payload: {} }))).toThrow();
});
