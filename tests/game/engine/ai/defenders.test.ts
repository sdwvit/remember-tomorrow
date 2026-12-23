import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import {} from "../../../../src/game/engine/ai/model";
import type { Fleet, StarNode } from "../../../../src/game/engine/ai/model";
import { nearestFreeKeeper, starUrgency } from "../../../../src/game/engine/ai/defenders";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

const g0 = () =>
  buildGalaxy(
    parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
  );
const node = (
  g: ReturnType<typeof g0>,
  dist: number,
  defence: number,
): StarNode => {
  g.stars[0].defence = defence;
  return { dist, flags: 1, star: g.stars[0], next: null, list: [] };
};

describe("0049ebd0 starUrgency", () => {
  it("base term and the two floors", () => {
    const g = g0();
    const f = Math.fround;
    expect(starUrgency(node(g, 3, 10), 6, 4, 2)).toBe(5); // dist 3 >= 1: no floor, base = 3*10/6
    expect(starUrgency(node(g, 0, 10), 20, 4, 2)).toBe(
      f(((10 - 2) * 5) / (20 - 2) + 5),
    ); // dist 0, b < defence: first floor 7.22
    expect(starUrgency(node(g, 0, 3), 20, 8, 2)).toBe(
      f(((3 - 2) * 3) / (8 - 2) + 2),
    ); // b >= defence and b > c: second floor 2.5
    expect(starUrgency(node(g, 0, 2), 20, 2, 2)).toBe(0); // b == c == defence: no floor, base 0
    expect(starUrgency(node(g, 0, 1), 20, 8, 2)).toBe(0); // defence under c: no floor
  });
});

describe("00498e30 nearestFreeKeeper", () => {
  it("finds a free kind-8 group at the nearest star holding one", () => {
    const g = g0();
    const home = g.stars.find((s) => s.presence.has(0))!;
    const near = home.links[0].star;
    const grp = makeShipGroup(makeShipDesign(), { kind: 8 });
    const f: Fleet = {
      id: 1,
      name: "N1",
      groups: [grp],
      star: near,
      dest: null,
      route: [],
      progress: 0,
      hopLength: 0,
      owner: 0,
      owners: new Set([0]),
    };
    near.fleets.push(f);
    const r = nearestFreeKeeper(g, 0, home);
    expect(r?.fleet).toBe(f);
    expect(r?.group).toBe(grp);
    grp.target = home; // assigned: not free
    expect(nearestFreeKeeper(g, 0, home)).toBeNull();
  });
});
