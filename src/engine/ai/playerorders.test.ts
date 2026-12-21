import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../game/scenarioFull";
import { buildGalaxy } from "./galaxy";
import { createFleet } from "./fleetops";
import type { AiCtx } from "./aictx";
import {
  attackFleet,
  canAttack,
  landOnSlot,
  slotChoices,
  cancelAutoColonize,
  cancelRoute,
  fleetMenuItems,
  orderRoute,
  planRoute,
  findRoute,
  fuelRoute,
  playerRoute,
  routeShortfall,
  startAutoColonize,
} from "./playerorders";
import type { Fleet, Galaxy, ShipDesign, ShipGroup, Star } from "./model";

const galaxy = () =>
  buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
const design = (colony: number, range = 50): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  colonyModules: colony,
  health: 10,
  shipClass: 2,
  attack: 4,
  defence: 2,
  range,
  refs: 1,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});
const group = (owner: number, colony: number, range = 50): ShipGroup => ({
  kind: 1,
  state: 0,
  target: null,
  design: design(colony, range),
  count: 1,
  modules: 0,
  children: [],
  loaded: 0,
  range,
  owner,
});

describe("player fleet orders", () => {
  it("a parked fleet is offered a route; a fleet with a route only its cancelling", () => {
    const g = galaxy();
    const f = createFleet(g, [group(g.player, 0)], g.stars[0]);
    f.owner = g.player;
    expect(fleetMenuItems(g, f)[0]).toBe("route");
    f.route = [g.stars[1], g.stars[2]];
    expect(fleetMenuItems(g, f)).toEqual(["cancelRoute"]);
    cancelRoute(f);
    expect(f.route.length).toBeLessThanOrEqual(1);
  });
  it("auto colonization toggles with the group state", () => {
    const g = galaxy();
    const f = createFleet(g, [group(g.player, 2)], g.stars[0]);
    f.owner = g.player;
    expect(fleetMenuItems(g, f)).toContain("autoColonize");
    startAutoColonize(f);
    expect(f.groups[0].state).toBe(5);
    expect(fleetMenuItems(g, f)).toContain("cancelAutoColonize");
    f.route = [g.stars[1]];
    expect(fleetMenuItems(g, f)).toEqual(["cancelRoute", "cancelAutoColonize"]);
    cancelAutoColonize(f);
    expect(f.groups[0].state).toBe(0);
  });
  it("a route is refused when the range runs out, and refused to the own star", () => {
    const g = galaxy();
    const s = g.stars[0];
    const near = s.links[0].star;
    const f = createFleet(g, [group(g.player, 0, 0)], s);
    f.owner = g.player;
    expect(orderRoute(g, f, s)).toBe(false);
    expect(planRoute(g, f, near)).toBeNull();
    const h = createFleet(g, [group(g.player, 0, 9999)], s);
    h.owner = g.player;
    expect(planRoute(g, h, near)?.[0]).toBe(s);
  });
  it("a route the range does not cover is found, with the fuel it needs and has", () => {
    const g = galaxy();
    const s = g.stars[0];
    const link = s.links[0];
    const f = createFleet(g, [group(g.player, 0, 1)], s);
    f.owner = g.player;
    const route = findRoute(g, f, link.star)!;
    expect(route).toEqual([s, link.star]);
    expect(routeShortfall(g, f, route)).toEqual({ need: link.dist, have: 1 });
    f.groups[0].range = f.groups[0].design.range = 9999;
    expect(routeShortfall(g, f, route)).toBeNull();
  });
  it("a route the range does not cover directly goes round through a star that refuels the fleet", () => {
    // A -30- T directly, or A -15- R -20- T where R refuels; the range is 20
    const star = (id: number) =>
      ({
        id,
        links: [],
        knownBy: new Set([0]),
        fleetOwners: new Set(),
        presence: new Set(),
        fleets: [],
      }) as unknown as Star;
    const [a, r, t] = [star(0), star(1), star(2)];
    const link = (x: Star, y: Star, dist: number) => {
      x.links.push({ star: y, dist } as Star["links"][number]);
      y.links.push({ star: x, dist } as Star["links"][number]);
    };
    link(a, t, 30);
    link(a, r, 15);
    link(r, t, 20);
    const g = { stars: [a, r, t], races: [{ partners: [0] }], reach: {}, player: 0 } as unknown as Galaxy;
    const f = { star: a, owner: 0, groups: [group(0, 0, 20)], route: [] } as unknown as Fleet;
    expect(planRoute(g, f, t)).toBeNull();
    expect(playerRoute(g, f, t)).toBeNull();
    expect(routeShortfall(g, f, findRoute(g, f, t)!)).toEqual({ need: 30, have: 20 });
    g.races[0].partners = [2];
    r.presence.add(0);
    expect(playerRoute(g, f, t)).toEqual([a, r, t]);
    expect(fuelRoute(g, f, t, 10)).toEqual([a, t]);
  });
  it("the player's route goes through a partner's star known only from its shared data on to an unknown enemy star", () => {
    // A (known) -10- P (known to partner 1 only) -10- E (an enemy star nobody of the two knows)
    const star = (id: number, known: number[]) =>
      ({
        id,
        links: [],
        knownBy: new Set(known),
        fleetOwners: new Set(),
        presence: new Set(),
        slots: [],
        fleets: [],
      }) as unknown as Star;
    const [a, p, e] = [star(0, [0]), star(1, [1]), star(2, [2])];
    const link = (x: Star, y: Star, dist: number) => {
      x.links.push({ star: y, dist } as Star["links"][number]);
      y.links.push({ star: x, dist } as Star["links"][number]);
    };
    link(a, p, 10);
    link(p, e, 10);
    const g = { stars: [a, p, e], races: [{ partners: [0, 0] }], reach: {}, player: 0 } as unknown as Galaxy;
    const f = { star: a, owner: 0, groups: [group(0, 0, 50)], route: [] } as unknown as Fleet;
    expect(playerRoute(g, f, e)).toBeNull();
    g.races[0].partners = [0, 1]; // a military agreement shares race 1's star map
    expect(playerRoute(g, f, e)).toEqual([a, p, e]);
  });
  const ctxOf = (g: ReturnType<typeof galaxy>) => {
    const host = { colonize: vi.fn(), startWar: vi.fn() };
    return {
      host,
      ctx: {
        g,
        rng: undefined,
        tick: 0,
        world: undefined,
        host,
        script: undefined,
      } as unknown as AiCtx,
    };
  };
  const starWithFree = (g: ReturnType<typeof galaxy>) =>
    g.stars.find((s) => s.slots.some((x) => x.owner === 9) && !s.slots.some((x) => x.owner === g.player))!;
  it("colonize takes the free slot, uses a colonist and asks the economy to colonise", () => {
    const g = galaxy();
    const star = starWithFree(g);
    const f = createFleet(g, [group(g.player, 2)], star);
    f.owner = g.player;
    f.groups[0].modules = 2;
    const { ctx, host } = ctxOf(g);
    const free = slotChoices(g, f, "colonize");
    expect(free.length).toBeGreaterThan(0);
    expect(fleetMenuItems(g, f)).toContain("colonize");
    expect(landOnSlot(ctx, f, "colonize", free[0])).toBe(true);
    expect(star.slots[free[0]].owner).toBe(g.player);
    expect(star.presence.has(g.player)).toBe(true);
    expect(f.groups[0].modules).toBe(1);
    expect(host.colonize).toHaveBeenCalledWith(g, free[0], star, g.player, false);
    expect(landOnSlot(ctx, f, "colonize", free[0])).toBe(false); // taken now
    expect(slotChoices(g, f, "landColonists")).toEqual([free[0]]);
    expect(landOnSlot(ctx, f, "landColonists", free[0])).toBe(true);
    expect(f.groups[0].modules).toBe(0);
  });
  it("landing troops on a foreign planet declares war and takes it", () => {
    const g = galaxy();
    const star = g.stars.find((s) => s.slots.some((x) => x.owner !== 9))!;
    const idx = star.slots.findIndex((x) => x.owner !== 9);
    const foe = star.slots[idx].owner;
    const player = foe === g.player ? (g.player + 1) % 9 : g.player;
    g.player = player;
    const f = createFleet(g, [group(player, 0)], star);
    f.owner = player;
    f.groups[0].descent = 3;
    g.loading = true; // enterOrbit stops after the fleet is back at the star
    const { ctx, host } = ctxOf(g);
    expect(landOnSlot(ctx, f, "landTroops", idx)).toBe(true);
    expect(host.startWar).toHaveBeenCalledWith(g, player, foe);
    expect(star.slots[idx].owner).toBe(player);
    expect(f.groups[0].descent).toBe(2);
    expect(host.colonize).toHaveBeenCalledWith(g, idx, star, player, true);
  });
  it("attack needs a parked enemy fleet of another empire at the same star", () => {
    const g = galaxy();
    const s = g.stars[0];
    const mine = createFleet(g, [group(g.player, 0)], s);
    mine.owner = g.player;
    const foe = createFleet(g, [group(1, 0)], s);
    foe.owner = g.player === 1 ? 2 : 1;
    expect(canAttack(g, mine, foe)).toBe(true);
    foe.route = [g.stars[1]];
    expect(canAttack(g, mine, foe)).toBe(false);
    foe.route = [];
    g.loading = true;
    const { ctx, host } = ctxOf(g);
    expect(attackFleet(ctx, mine, foe)).toBe(true);
    expect(host.startWar).toHaveBeenCalledWith(g, g.player, foe.owner);
    expect(mine.star).toBe(s);
  });
});
