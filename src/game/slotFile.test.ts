import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";

let importSlotFile: (n: number, f: File) => Promise<boolean>;
let P: typeof import("../app/persist");
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  vi.resetModules();
  P = await import("../app/persist");
  importSlotFile = (await import("./slotFile")).importSlotFile;
});
const T1 = new Date(2023, 4, 6, 7, 8).getTime();
const file = (text: string) => new File([text], "slot.json", { lastModified: T1 });

describe("importSlotFile", () => {
  it("stores a slot file in that slot, its file time as the date, replacing what it held", async () => {
    await P.saveSlot(1, { mine: true }, new Date(2020, 0, 1, 0, 0));
    const p = { engine: { scenario: "e30=" }, scenarioFile: "X.SCN", race: "Humans" };
    expect(await importSlotFile(1, file(JSON.stringify(p)))).toBe(true);
    expect((await P.listSlots())[0].date).toBe("2023-05-06 07:08");
    expect(await P.loadSlot(1)).toEqual(p);
  });
  it("anything else leaves the slot as it was", async () => {
    await P.saveSlot(2, { mine: true });
    expect(await importSlotFile(2, file("not json"))).toBe(false);
    expect(await importSlotFile(2, file('{"native":{}}'))).toBe(false);
    expect(await P.loadSlot(2)).toEqual({ mine: true });
  });
});
