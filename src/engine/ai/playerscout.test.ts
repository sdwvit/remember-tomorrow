import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../game/scenarioFull";
import { buildGalaxy } from "./galaxy";
import { createFleet } from "./fleetops";
import { fleetMenuItems, refuelsAt, startAutoColonize, startAutoScout } from "./playerorders";
import { scoutRoute } from "./playerscout";
import type { Fleet, Galaxy, ShipGroup, Star } from "./model";

const galaxy = () =>
  buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
const group = (owner: number, range: number, colony = 0, speed = 5): ShipGroup => ({
  kind: 1,
  state: 0,
  target: null,
  design: {
    id: 1,
    invasionModules: 0,
    colonyModules: colony,
    health: 10,
    shipClass: 2,
    attack: 4,
    defence: 2,
    range,
    speed,
    refs: 1,
    name: "",
    capacity: 0,
    costs: [0, 0, 0, 0, 0],
    sizeIndex: 0,
  },
  count: 1,
  modules: 0,
  children: [],
  loaded: 0,
  range,
  owner,
});
const scout = (g: Galaxy, star: Star, range: number, colony = 0): Fleet => {
  const f = createFleet(g, [group(g.player, range, colony)], star);
  f.owner = g.player;
  return f;
};
/** A refuelling star of the player that has an unknown neighbour. */
const frontier = (g: Galaxy, f0: (s: Star) => Fleet) => {
  for (const s of g.stars) {
    const f = f0(s);
    const l = s.links.find((x) => !x.star.knownBy.has(g.player));
    if (refuelsAt(g, s, f) && l) {
      return { s, f, l };
    }
  }
  throw new Error("no frontier star");
};

describe("auto scouting", () => {
  it("is offered to a fleet that can fly, not together with auto colonization", () => {
    const g = galaxy();
    const f = scout(g, g.stars[0], 50, 2);
    expect(fleetMenuItems(g, f)).toContain("autoScout");
    startAutoColonize(f);
    expect(fleetMenuItems(g, f)).not.toContain("autoScout");
    const h = scout(g, g.stars[0], 50, 2);
    startAutoScout(h);
    expect(fleetMenuItems(g, h)).toContain("cancelAutoScout");
    expect(fleetMenuItems(g, h)).not.toContain("autoColonize");
    const still = createFleet(g, [group(g.player, 50, 0, 0)], g.stars[0]);
    still.owner = g.player;
    expect(fleetMenuItems(g, still)).not.toContain("autoScout");
  });
  it("goes to an unknown star only with the fuel to come back", () => {
    const g = galaxy();
    const { s, l } = frontier(g, (st) => scout(g, st, 1));
    const far = scout(g, s, l.dist * 2 + 1);
    const route = scoutRoute(g, far)!;
    expect(route[0]).toBe(s);
    expect(route[route.length - 1].knownBy.has(g.player)).toBe(false);
    const short = scout(g, s, l.dist - 1);
    expect(scoutRoute(g, short)).toBeNull(); // full tank at a refuelling star and nothing in reach
  });
  it("a scout away from home with no unknown star in reach goes to refuel", () => {
    const g = galaxy();
    const { l } = frontier(g, (st) => scout(g, st, 1));
    const away = scout(g, l.star, 0);
    away.groups[0].range = 10000;
    away.groups[0].design.range = 10000;
    for (const st of g.stars) {
      st.knownBy.add(g.player);
    }
    const route = scoutRoute(g, away)!;
    expect(refuelsAt(g, route[route.length - 1], away)).toBe(true);
  });
  it("does not head for an unknown star where a hostile race has a colony or a fleet", () => {
    const g = galaxy();
    const { s } = frontier(g, (st) => scout(g, st, 1));
    const f = scout(g, s, 10000);
    const first = scoutRoute(g, f)!;
    const t = first[first.length - 1];
    const enemy = 99;
    const hostile = (o: number): boolean => o === enemy;
    const slot = t.slots[0];
    const was = slot.owner;
    slot.owner = enemy;
    expect(scoutRoute(g, f, undefined, hostile)?.at(-1)).not.toBe(t);
    expect(scoutRoute(g, f)?.at(-1)).toBe(t); // without the rule it still goes there
    slot.owner = was;
    t.fleetOwners.add(enemy);
    expect(scoutRoute(g, f, undefined, hostile)?.at(-1)).not.toBe(t);
  });
});
