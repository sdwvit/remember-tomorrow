import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { EngineCtx } from "../context";
import type { Fleet, Galaxy, ShipDesign, ShipGroup, Star } from "../ai/model";
import { playerRoute, tripFuel } from "../ai/playerorders";
import { toShipDesign } from "../ai/designs";
import type { DesignRecord } from "../ai/createDesign";
import { EQUIPMENT, EQUIP_SPECIAL, SPECIAL_FUEL } from "../ai/equip";
import { createEngine } from "../index";
import { loadNativeSave } from "../../../tools/native-save/nativeSave";
import type { Equip } from "../../game/equip";
import { fleetMenus } from "./fleetMenus";

const equip = JSON.parse(readFileSync(resolve(__dirname, "../../../public/json/design/equip.json"), "utf8")) as Equip[];
const nativeSave = (name: string) => {
  const base = resolve(__dirname, "../../../tools/native-save/fixtures", name);
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  return loadNativeSave(files, 7, equip).init;
};

// The range is the fuel the tanks hold, in map units: one unit of fuel flies one unit of map distance.
const design = (tank = 5000): ShipDesign =>
  ({
    id: 1,
    name: "Colonial",
    range: tank,
    fuelTank: tank,
    speed: 6,
    colonyModules: 0,
    invasionModules: 0,
    sizeIndex: 0,
  }) as ShipDesign;
/** A group with `fuel` left in a tank of `tank`. */
const group = (fuel: number, tank = 5000): ShipGroup =>
  ({ owner: 0, range: fuel, design: design(tank), count: 1 }) as ShipGroup;

/** Stars 0..n-1 known to the player (race 0); `refuel` stars have the player's presence, so they refuel the fleet. */
const map = (n: number, links: [number, number, number][], refuel: number[] = []) => {
  const stars = Array.from(
    { length: n },
    (_, id) =>
      ({
        id,
        links: [],
        knownBy: new Set([0]),
        fleetOwners: new Set(),
        presence: new Set(),
        fleets: [],
      }) as unknown as Star,
  );
  for (const [a, b, dist] of links) {
    stars[a].links.push({ star: stars[b], dist } as Star["links"][number]);
    stars[b].links.push({ star: stars[a], dist } as Star["links"][number]);
  }
  for (const i of refuel) {
    stars[i].presence.add(0);
  }
  const g = { stars, races: [{ partners: [2] }], reach: {}, player: 0, fleets: [] } as unknown as Galaxy;
  return { g, stars };
};
const fleetAt = (g: Galaxy, star: Star, groups: ShipGroup[]): Fleet => {
  const f = { id: 1, star, owner: 0, groups, route: [] } as unknown as Fleet;
  g.fleets.push(f);
  return f;
};
const preview = (g: Galaxy, to: number) => fleetMenus({ aiGalaxy: g } as EngineCtx).routePreview!(1, to);

describe("route preview fuel", () => {
  it("is the fuel at the start minus the fuel left at the end", () => {
    const { g, stars } = map(2, [[0, 1, 2000]]);
    const f = fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 1)).toMatchObject({ stars: [0, 1], fuel: 2000 });
    expect(playerRoute(g, f, stars[1])).not.toBeNull();
  });
  it("a hop longer than the tank is refused (the colonial ship: a 10988 link, a 5000 tank)", () => {
    const { g, stars } = map(2, [[0, 1, 10988]]);
    const f = fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 1)).toMatchObject({ stars: [], noFuel: { need: 10988, have: 5000 } });
    expect(playerRoute(g, f, stars[1])).toBeNull();
  });
  it("a hop as long as the fuel left is allowed and burns all of it", () => {
    const { g, stars } = map(2, [[0, 1, 5000]]);
    fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 1)).toMatchObject({ stars: [0, 1], fuel: 5000 });
  });
  it("counts from the fuel the fleet has now, not a full tank", () => {
    const { g, stars } = map(2, [[0, 1, 4000]]);
    fleetAt(g, stars[0], [group(3500)]);
    expect(preview(g, 1)).toMatchObject({ noFuel: { need: 4000, have: 3500 } });
  });
  it("adds up the hops without a refuel", () => {
    const { g, stars } = map(3, [
      [0, 1, 1500],
      [1, 2, 2000],
    ]);
    fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 2)).toMatchObject({ stars: [0, 1, 2], fuel: 3500 });
  });
  it("a refuel on the way fills the tank: start 5000, 4000 left after the first hop, full again, 1000 left at the end", () => {
    const { g, stars } = map(
      3,
      [
        [0, 1, 1000],
        [1, 2, 4000],
      ],
      [1],
    );
    fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 2)).toMatchObject({ stars: [0, 1, 2], fuel: 4000 });
  });
  it("a refuel lets a trip longer than the tank through, while each hop fits", () => {
    const { g, stars } = map(
      3,
      [
        [0, 1, 4000],
        [1, 2, 4000],
      ],
      [1],
    );
    const f = fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 2)).toMatchObject({ stars: [0, 1, 2], fuel: 4000 }); // 5000 - 1000 left at the end
    expect(playerRoute(g, f, stars[2])).not.toBeNull();
  });
  it("never shows less than 0 when refuelling leaves more fuel than at the start", () => {
    const { g, stars } = map(
      3,
      [
        [0, 1, 500],
        [1, 2, 500],
      ],
      [1],
    );
    fleetAt(g, stars[0], [group(1000, 5000)]);
    expect(preview(g, 2)).toMatchObject({ fuel: 0 });
  });
  it("the first hop needs more than the fuel at its start", () => {
    const { g, stars } = map(2, [[0, 1, 4000]]);
    const f = fleetAt(g, stars[0], [group(2500)]);
    expect(preview(g, 1)).toMatchObject({ stars: [], noFuel: { need: 4000, have: 2500 } });
    expect(playerRoute(g, f, stars[1])).toBeNull();
  });
  it("a later hop needs more than is left after the earlier ones", () => {
    const { g, stars } = map(3, [
      [0, 1, 3000],
      [1, 2, 3000],
    ]);
    const f = fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 2)).toMatchObject({ noFuel: { need: 3000, have: 2000 } });
    expect(playerRoute(g, f, stars[2])).toBeNull();
  });
  it("a hop after a refuel needs more than a full tank", () => {
    const { g, stars } = map(
      3,
      [
        [0, 1, 1000],
        [1, 2, 6000],
      ],
      [1],
    );
    const f = fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 2)).toMatchObject({ noFuel: { need: 6000, have: 5000 } });
    expect(playerRoute(g, f, stars[2])).toBeNull();
  });
  it("goes round through a refuelling star when the direct hop is too long", () => {
    const { g, stars } = map(
      3,
      [
        [0, 2, 6000],
        [0, 1, 3000],
        [1, 2, 3500],
      ],
      [1],
    );
    const f = fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 2)).toMatchObject({ stars: [0, 1, 2], fuel: 3500 }); // 2000 left after the first hop, full again, 1500 left at the end
    expect(playerRoute(g, f, stars[2])?.map((s) => s.id)).toEqual([0, 1, 2]);
  });
  it("is unknown when there is no path at all", () => {
    const { g, stars } = map(2, []);
    fleetAt(g, stars[0], [group(5000)]);
    expect(preview(g, 1)).toBeNull();
  });
});

describe("tripFuel", () => {
  it("takes the group that burns the most, and the hop short by the most over the groups", () => {
    const { g, stars } = map(2, [[0, 1, 4000]]);
    const f = fleetAt(g, stars[0], [group(5000), group(4500, 9000), group(1000, 1000)]);
    expect(tripFuel(g, f, [stars[0], stars[1]])).toEqual({ used: 4000, short: { need: 4000, have: 1000 } });
  });
});

describe("design range", () => {
  const tank = EQUIPMENT.find((e) => e.class === EQUIP_SPECIAL && e.kind === SPECIAL_FUEL && e.forClass === 2)!;
  const record = (range: number, items: (typeof EQUIPMENT)[number][]) =>
    ({
      range,
      items,
      body: { class: 2, typeNo: 0, id: 1 },
      costs: [0, 0, 0, 0, 0, 0],
      slots: [],
    }) as unknown as DesignRecord;
  it("is the volume of the fitted fuel tanks, not the map's link-length sum", () => {
    expect(toShipDesign(record(20000, [tank, tank])).range).toBe(2 * (tank.value as number));
  });
  it("is 0 without tanks, and 0 where the record gives none (fighters, large hulls)", () => {
    expect(toShipDesign(record(20000, [])).range).toBe(0);
    expect(toShipDesign(record(0, [tank])).range).toBe(0);
  });
  it("of a save's designs is their tanks' volume, and no group holds more fuel than its tanks", () => {
    const e = createEngine({ ...nativeSave("native_save8"), ai: true });
    const groups = e.debugGalaxy!()!.fleets.flatMap((f) => f.groups);
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.some((grp) => (grp.design.range ?? 0) > 0)).toBe(true);
    for (const grp of groups) {
      expect([0, grp.design.fuelTank]).toContain(grp.design.range);
      expect(grp.range).toBeLessThanOrEqual(grp.design.range ?? 0);
    }
  });
});
