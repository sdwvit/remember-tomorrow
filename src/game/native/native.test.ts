import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { decryptNative } from "../designs";
import { parseAiState } from "./aistate";
import { parseFleets } from "./fleets";
import { parseMonitor } from "./monitor";
import { parseScience } from "./science";
import { parseVersion } from "./version";

const raw = (slot: string, f: string) =>
  new Uint8Array(readFileSync(resolve(__dirname, "../fixtures", slot, f)));
const plain = (slot: string, f: string) => decryptNative(raw(slot, f));

describe.each(["native_save8", "native_save1"])(
  "native decoders on %s",
  (slot) => {
    it("version.num is plain text", () =>
      expect(parseVersion(raw(slot, "version.num"))).toBe(104));
    it("monitor.st", () => {
      const m = parseMonitor(plain(slot, "monitor.st"));
      expect(m.tail).toBe(slot === "native_save8" ? 2147483647 : -1); // SAVE1 stores 4294967295, atoi wraps
      expect(m.lines.every((l) => l.aux === 0)).toBe(true);
    });
    it("science.dat: 122 techs, 9 races", () => {
      const s = parseScience(plain(slot, "science.dat"));
      expect(s.techs).toHaveLength(122);
      expect(s.scientists).toHaveLength(9);
      expect(s.races).toHaveLength(9);
      for (const t of s.techs)
        expect([t.scientists.length, t.points.length, t.open.length]).toEqual([
          9, 9, 9,
        ]);
      expect(s.baseTechWindow).toHaveLength(4);
      expect(s.designToCreate).toHaveLength(9);
    });
    it("aistate.dat", () => {
      const a = parseAiState(plain(slot, "aistate.dat"));
      expect(a.races.length).toBe(
        a.aliveMask
          .toString(2)
          .split("")
          .filter((c) => c === "1").length - 1,
      ); // every living race but the player's
      for (const r of a.races) {
        expect(r.designs).toHaveLength(7);
        r.designs.forEach((d) => expect(d).toHaveLength(6));
      }
    });
    it("[Fleets]", () => {
      const f = parseFleets(plain(slot, "GALAXY.SCN"));
      for (const x of f) expect(x.ships.length).toBeGreaterThan(0);
    });
  },
);

describe("native_save8 values", () => {
  it("science.dat", () => {
    const s = parseScience(plain("native_save8", "science.dat"));
    expect(s.scientists.map((x) => x.count)).toEqual([
      24, 9, 24, 12, 16, 12, 37, 14, 16,
    ]);
    expect(s.scientists[4].target).toBe("SCALAGA");
    expect(s.saBar).toBe(4751);
    expect(s.appTechWindow.rows).toEqual([
      { weight: 1, tech: 4 },
      { weight: 1, tech: 16 },
      { weight: 1, tech: 5 },
      { weight: 1, tech: 13 },
    ]);
    expect(s.races[0].availGuns).toEqual([88]);
    expect(s.races[8].nameUseCount.slice(0, 3)).toEqual([1, 1, 1]);
    expect(s.designToCreate[0]).toEqual({ design: -1, extra: 0 });
  });
  it("aistate.dat", () => {
    const a = parseAiState(plain("native_save8", "aistate.dat"));
    expect(a.aliveMask).toBe(511);
    expect(a.idCounter).toBe(930);
    expect(a.humansFleetNum).toBe(235);
    expect(a.aiSkill).toBe(1);
    expect(a.races[0].designs[0]).toEqual([7, 10, 8, -1, -1, -1]);
    expect(a.races.flatMap((r) => r.invasionPlans).length).toBeGreaterThan(0);
  });
  it("fleets: 37 fleets, the first is N234 of the Urgans in orbit", () => {
    const f = parseFleets(plain("native_save8", "GALAXY.SCN"));
    expect(f).toHaveLength(37);
    expect(f[0]).toMatchObject({
      name: "N234",
      race: "Урганы",
      position: { kind: "orbit", star: "Спика" },
    });
    expect(f[0].ships[0]).toMatchObject({
      design: "Варан-SG0",
      designId: 68,
      n24: 313,
      fuel: 4755,
      target: null,
    });
    expect(
      f.some((x) => x.position.kind === "move" && x.position.distance === 1944),
    ).toBe(true);
  });
});
