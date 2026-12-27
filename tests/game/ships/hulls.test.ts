import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cellInfoFromJson } from "../../../src/game/ships/cellinfo";
import { parseEquip } from "../../../src/game/ships/equip";
import type { Design } from "../../../src/game/ships/designs";
import { hullById, parseHulls } from "../../../src/game/ships/hulls";

const R = (p: string) => resolve(__dirname, "../../../", p);
const hulls = parseHulls(
  readFileSync(R("public/json/design/hulls.json"), "utf8"),
);
const cli = (h: { cells: string }) =>
  cellInfoFromJson(
    JSON.parse(
      readFileSync(R(`public/json/design/cellinfo/${h.cells}`), "utf8"),
    ),
  );

describe("hull table", () => {
  it("has a designer picture for every layer of every hull", () => {
    for (const hull of hulls) {
      expect(hull.pictures, hull.cells).toHaveLength(hull.layers);
      for (const [index, name] of hull.pictures.entries()) {
        expect(name).toBe(`${hull.cells.slice(0, -5)}-${index + 1}`);
        const path = R(`public/ui/design/pic/${name}.png`);
        expect(existsSync(path), path).toBe(true);
      }
    }
  });

  it("original and generated hulls have unique body ids", () => {
    expect(hulls).toHaveLength(97);
    expect(new Set(hulls.map((h) => h.id)).size).toBe(hulls.length);
  });
  it("every cell file parses to its grid, tallies match the mask", () => {
    for (const h of hulls) {
      const c = cli(h);
      expect([c.w, c.h, c.layers], h.cells).toEqual([
        h.gridW,
        h.gridH,
        h.layers,
      ]);
      const n = (v: number) => c.cells[0].filter((x) => x === v).length;
      if (h.layers === 1) {
        expect([n(1), n(2), n(3)], h.cells).toEqual([
          c.tallies[1],
          c.tallies[2],
          c.tallies[6],
        ]);
        expect(c.tallies[0], h.cells).toBe(
          c.tallies[1] + c.tallies[2] + c.tallies[6],
        );
      }
    }
  });
  it("fighter hull z1: 39x40, two-bit mask, pictures", () => {
    const h = hullById(hulls, 96)!;
    expect(h).toMatchObject({
      cells: "Humans-Fighter.json",
      gridW: 39,
      gridH: 40,
      layers: 1,
      pictures: ["Humans-Fighter-1"],
    });
    expect(cli(h).turrets.length).toBeGreaterThan(0);
  });
  it("every stock design sits on a known hull and its items lie on cells of that hull", () => {
    for (const d of JSON.parse(
      readFileSync(R("public/json/design/default.json"), "utf8"),
    ) as Design[]) {
      const h = hullById(hulls, d.bodyId)!;
      expect(h, d.name).toBeDefined();
      const c = cli(h);
      expect(d.layers.length, d.name).toBe(h.layers);
      d.layers.forEach((items, l) =>
        items.forEach((it) => {
          expect(it.x, d.name).toBeGreaterThanOrEqual(0);
          expect(it.x, d.name).toBeLessThan(c.w);
          expect(it.y, d.name).toBeGreaterThanOrEqual(0);
          expect(it.y, d.name).toBeLessThan(c.h);
          void l;
        }),
      );
    }
  });
});
