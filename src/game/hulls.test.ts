import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseCellInfo } from "./cellinfo";
import { parseEquip } from "./equip";
import { parseDesigns } from "./designs";
import { hullById, parseHulls } from "./hulls";

const R = (p: string) => resolve(__dirname, "../../../", p);
const hulls = parseHulls(readFileSync(R("web/public/design/hulls.json"), "utf8"));
const cli = (h: { cells: string }) => parseCellInfo(readFileSync(R(`web/public/design/cellinfo/${h.cells}`)));

describe("hull table (exported from the exe)", () => {
  it("94 hulls with unique body ids and a CELLINFO file each", () => {
    expect(hulls).toHaveLength(94);
    expect(new Set(hulls.map((h) => h.id)).size).toBe(94);
  });
  it("every cell file parses to its grid, all bytes consumed, tallies match the mask", () => {
    for (const h of hulls) {
      const c = cli(h);
      expect([c.w, c.h, c.layers], h.cells).toEqual([h.gridW, h.gridH, h.layers]);
      const n = (v: number) => c.cells[0].filter((x) => x === v).length;
      if (h.layers === 1) {
        expect([n(1), n(2), n(3)], h.cells).toEqual([c.tallies[1], c.tallies[2], c.tallies[6]]);
        expect(c.tallies[0], h.cells).toBe(c.tallies[1] + c.tallies[2] + c.tallies[6]);
      }
    }
  });
  it("fighter hull z1: 39x40, two-bit mask, pictures", () => {
    const h = hullById(hulls, 96)!;
    expect(h).toMatchObject({ cells: "z1.cli", gridW: 39, gridH: 40, layers: 1, pictures: ["Z2_1"] });
    expect(cli(h).turrets.length).toBeGreaterThan(0);
  });
  it("every stock design sits on a known hull and its items lie on cells of that hull", () => {
    const eq = parseEquip(readFileSync(R("game/equip.all")));
    for (const d of parseDesigns(readFileSync(R("game/DEFAULT.DS")), eq)) {
      const h = hullById(hulls, d.bodyId)!;
      expect(h, d.name).toBeDefined();
      const c = cli(h);
      expect(d.layers.length, d.name).toBe(h.layers);
      d.layers.forEach((items, l) => items.forEach((it) => {
        expect(it.x, d.name).toBeGreaterThanOrEqual(0); expect(it.x, d.name).toBeLessThan(c.w);
        expect(it.y, d.name).toBeGreaterThanOrEqual(0); expect(it.y, d.name).toBeLessThan(c.h);
        void l;
      }));
    }
  });
});
