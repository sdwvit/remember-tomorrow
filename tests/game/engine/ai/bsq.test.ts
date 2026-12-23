import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { isOpenFrom, planetQualityValue } from "../../../../src/game/engine/ai/bsq";
import type { StarNode } from "../../../../src/game/engine/ai/model";

const g0 = () =>
  buildGalaxy(
    parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
    [],
    6,
  );

describe("BSQ helpers", () => {
  it("00496860 folds the planet modifiers (trunc toward zero) and the quality bonus (0 -> 20, 4 -> 0, else 10)", () => {
    const g = g0();
    g.planets = [
      Object.assign(
        new EconPlanet({ floats: { 0xac: 1.5, 0xb0: 0.75, 0xb4: 1.25 } }),
        { star: g.stars[0] },
      ),
    ];
    // trunc(125-100)/2 = 12, trunc(150-100)/2 = 25, trunc(-75+100) = 25 -> 12 + 25 - 25 = 12
    expect(planetQualityValue(g, 4, 0)).toBe(12);
    expect(planetQualityValue(g, 0, 0)).toBe(32);
    expect(planetQualityValue(g, 2, 0)).toBe(22);
  });
  it("00496f70: a lone node is open; a nearer neighbour sharing presence with the start star shields it", () => {
    const g = g0();
    const a: StarNode = {
      dist: 10,
      flags: 1,
      star: g.stars[0],
      next: null,
      list: [],
    };
    const b: StarNode = {
      dist: 5,
      flags: 1,
      star: g.stars[1],
      next: null,
      list: [],
    };
    expect(isOpenFrom(a, 1)).toBe(true);
    a.list = [{ node: b, dist: 5 }];
    a.star.presence = new Set([1, 2]);
    b.star.presence = new Set([2]);
    expect(isOpenFrom(a, 1)).toBe(false); // bit 2 is shared and is not the empire's own bit 1
    b.star.presence = new Set([1]);
    expect(isOpenFrom(a, 1)).toBe(true); // only the empire's own bit is shared
  });
});
