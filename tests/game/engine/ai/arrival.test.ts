import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import { ACADEMY_KIND, PROJECT_ORDER_TYPE } from "../../../../src/game/engine/economy/itemTypes";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import {
  applyPartnerRange,
  canPayColony,
  canPayDescent,
  handleArrival,
  loadColonyModules,
  loadDescentModules,
  unwiredOrderHost,
  type OrderHost,
} from "../../../../src/game/engine/ai/arrival";
import { boardingProblem, fleetMenuItems } from "../../../../src/game/engine/ai/playerorders";
import { type Fleet, type ShipDesign, type ShipGroup } from "../../../../src/game/engine/ai/model";

const g0 = () =>
  buildGalaxy(
    parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
    [],
    6,
  );
const d: ShipDesign = {
  id: 1,
  invasionModules: 2,
  colonyModules: 1,
  health: 10,
  shipClass: 2,
  attack: 4,
  defence: 2,
  range: 9,
  refs: 9,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
};
const grp = (
  kind: number,
  state: number,
  target: ShipGroup["target"] = null,
  extra: Partial<ShipGroup> = {},
): ShipGroup => ({
  kind,
  state,
  target,
  design: d,
  count: 5,
  modules: 0,
  children: [],
  loaded: 0,
  range: 5,
  owner: 1,
  ...extra,
});
const calls: string[] = [];
const host: OrderHost = {
  ...unwiredOrderHost,
  colonize: (_g, slot, star, owner, invaded) => {
    calls.push(`colonize ${slot} ${star.id} ${owner} ${invaded}`);
  },
  startWar: (_g, a, b) => {
    calls.push(`war ${a} ${b}`);
  },
  releaseHold: (_g, o) => {
    calls.push(`hold ${o}`);
  },
  selectedFleet: () => null,
  clearSelection: () => {},
  fleetsChanged: () => {
    calls.push("changed");
  },
};
const rng = undefined as never;
const world = undefined as never;

const withPlanet = (
  g: ReturnType<typeof g0>,
  i: number,
  owner: number,
  s48: number,
  s50: number,
  s5c: number,
) => {
  const p = Object.assign(
    new EconPlanet({ floats: { 0xac: 1, 0xb0: 1, 0xb4: 1 }, items: [{ type: ACADEMY_KIND, costs: null }] }),
    { star: g.stars[i], owner, stock48: s48, stock50: s50, stock5c: s5c },
  );
  g.planets.length = 0;
  g.planets.push(p);
  return p;
};

describe("module loading (004aa520 / 004aa380)", () => {
  it("explains the first unmet boarding requirement", () => {
    const g = g0();
    const p = withPlanet(g, 0, g.player, 15000, 1001, 2000);
    const f = createFleet(g, [grp(1, 6, null, { owner: g.player })], g.stars[0]);
    f.owner = g.player;
    f.route = [g.stars[1]];
    expect(boardingProblem(g, f)).toMatch(/route/);
    f.route = [];
    f.groups[0].modules = d.colonyModules!;
    expect(boardingProblem(g, f)).toMatch(/empty/);
    f.groups[0].modules = 0;
    p.items[0].type = PROJECT_ORDER_TYPE + ACADEMY_KIND;
    expect(boardingProblem(g, f)).toMatch(/Academy/);
    p.items[0].type = ACADEMY_KIND;
    expect(boardingProblem(g, f)).toMatch(/population/);
    p.stock5c = 2001;
    p.stock50 = 1000;
    expect(boardingProblem(g, f)).toMatch(/budget/);
    p.stock50 = 1001;
    p.stock48 = 14999;
    expect(boardingProblem(g, f)).toMatch(/food/);
    expect(fleetMenuItems(g, f)).not.toContain("boardColonists");
    p.stock48 = 15000;
    expect(boardingProblem(g, f)).toBeNull();
    expect(fleetMenuItems(g, f)).toContain("boardColonists");
  });
  it("requires an owned, completed academy for both kinds of module", () => {
    const g = g0();
    const s = g.stars[0];
    const p = withPlanet(g, 0, g.player, 30000, 4000, 5000);
    const f = createFleet(g, [grp(1, 6, null, { owner: g.player })], s);
    f.owner = g.player;
    p.items[0].type = PROJECT_ORDER_TYPE + ACADEMY_KIND;
    expect(fleetMenuItems(g, f)).not.toContain("boardColonists");
    expect(fleetMenuItems(g, f)).not.toContain("boardTroops");
    expect(canPayColony(g, s, g.player)).toBe(false);
    expect(canPayDescent(g, s, g.player)).toBe(false);
    expect(loadColonyModules(g, f, g.player)).toBe(false);
    expect(loadDescentModules(g, f, g.player)).toBe(false);
    expect(p.stock50).toBe(4000);
    p.items[0].type = ACADEMY_KIND;
    p.owner = 1;
    expect(canPayColony(g, s, g.player)).toBe(false);
    expect(canPayDescent(g, s, g.player)).toBe(false);
    p.owner = g.player;
    expect(fleetMenuItems(g, f)).toContain("boardColonists");
    expect(fleetMenuItems(g, f)).toContain("boardTroops");
    expect(canPayColony(g, s, g.player)).toBe(true);
    expect(canPayDescent(g, s, g.player)).toBe(true);
    expect(loadColonyModules(g, f, g.player)).toBe(true);
    expect(loadDescentModules(g, f, g.player)).toBe(true);
    p.items = [];
    expect(canPayDescent(g, s, g.player)).toBe(false);
  });
  it("a colony module costs 1000 of +0x50 / +0x5c, a player also 10000 of +0x48", () => {
    const g = g0();
    const s = g.stars[0];
    const p = withPlanet(g, 0, 1, 16000, 1500, 2500);
    const f = createFleet(g, [grp(1, 6)], s);
    expect(loadColonyModules(g, f, 1)).toBe(true);
    expect(f.groups[0].modules).toBe(1);
    expect(p.stock50).toBe(500);
    expect(p.stock5c).toBe(1500);
    expect(p.stock48).toBe(16000);
    const q = withPlanet(g, 0, g.player, 16000, 1500, 2500);
    const f2 = createFleet(g, [grp(1, 6, null, { owner: g.player })], s);
    expect(loadColonyModules(g, f2, g.player)).toBe(true);
    expect(q.stock48).toBe(6000); // 16000 - 5000 = 11000 is more than the 10000 a player pays: the stock drops by 10000
    expect(q.stock50).toBe(500);
  });
  it("nothing is loaded when the planets cannot pay", () => {
    const g = g0();
    const s = g.stars[0];
    const p = withPlanet(g, 0, 1, 0, 900, 2500);
    const f = createFleet(g, [grp(1, 6)], s);
    expect(loadColonyModules(g, f, 1)).toBe(false);
    expect(f.groups[0].modules).toBe(0);
    expect(p.stock50).toBe(900);
  });
  it("descent modules load up to the design limit, taking from several planets", () => {
    const g = g0();
    const s = g.stars[0];
    const p = withPlanet(g, 0, 1, 0, 1600, 3000);
    const f = createFleet(g, [grp(6, 6)], s);
    expect(loadDescentModules(g, f, 1)).toBe(true);
    expect(f.groups[0].descent).toBe(1);
    expect(p.stock50).toBe(600);
    expect(p.stock5c).toBe(2000);
  });
});

describe("0049cd80 arrival", () => {
  it("a colony ship in state 2 at its target takes the free slot and spends a module", () => {
    calls.length = 0;
    const g = g0();
    const s = g.stars[0];
    s.slots.forEach((x) => {
      x.owner = 9;
    });
    const f = createFleet(g, [grp(1, 2, s, { modules: 1, dpn: 0 })], s);
    f.owner = 1;
    expect(handleArrival(g, rng, 0, world, host, f)).toBe(true);
    expect(s.slots[0].owner).toBe(1);
    expect(s.presence).toEqual(new Set(s.slots.length > 1 ? [1, 9] : [1]));
    expect(calls).toEqual(["colonize 0 " + s.id + " 1 false"]);
    expect(f.groups[0].modules).toBe(0);
    expect(f.groups[0].state).toBe(0);
  });
  it("kind 2 clears a finished order; unknown kinds are left alone", () => {
    const g = g0();
    const s = g.stars[0];
    const f = createFleet(g, [grp(2, 5, s, { dpn: 3 })], s);
    handleArrival(g, rng, 0, world, host, f);
    expect(f.groups[0].state).toBe(0);
    expect(f.groups[0].target).toBeNull();
    expect(f.groups[0].dpn).toBe(0);
    const h = createFleet(g, [grp(3, 5, s)], s);
    handleArrival(g, rng, 0, world, host, h);
    expect(h.groups[0].state).toBe(5);
  });
  it("kind 8 merges into the other kind-8 fleet of the owner and dies", () => {
    calls.length = 0;
    const g = g0();
    const s = g.stars[0];
    const other = createFleet(g, [grp(8, 0)], s);
    const f = createFleet(g, [grp(8, 0), grp(8, 0)], s);
    expect(handleArrival(g, rng, 0, world, host, f)).toBe(false);
    expect(other.groups.length).toBe(3);
    expect(f.groups).toEqual([]);
    expect(f.owner).toBe(9);
    expect(s.fleets).not.toContain(f);
    expect(calls).toEqual(["changed"]);
  });
  it("an attacker arriving alone at a star with other owners declares war on those slots and is freed", () => {
    calls.length = 0;
    const g = g0();
    const s = g.stars[0];
    s.slots.forEach((x, i) => {
      x.owner = i === 0 ? 2 : 9;
    });
    g.races[1].enemies = new Set();
    const f = createFleet(g, [grp(4, 4, s)], s);
    f.owner = 1;
    expect(handleArrival(g, rng, 0, world, host, f)).toBe(true);
    expect(calls).toEqual(["war 1 2"]);
    expect(f.groups[0].state).toBe(0);
  });
  it("a troop ship landing takes the enemy slot of the best value", () => {
    calls.length = 0;
    const g = g0();
    const s = g.stars[0];
    s.slots.forEach((x) => {
      x.owner = 9;
    });
    s.slots[0].owner = 2;
    s.slots[0].value = 10;
    if (s.slots.length > 1) {
      s.slots[1].owner = 2;
      s.slots[1].value = 50;
    }
    g.races[1].enemies = new Set([2]);
    const f = createFleet(g, [grp(6, 4, s, { descent: 1 })], s);
    f.owner = 1;
    handleArrival(g, rng, 0, world, host, f);
    const idx = s.slots.length > 1 ? 1 : 0;
    expect(s.slots[idx].owner).toBe(1);
    expect(calls[0]).toBe(`colonize ${idx} ${s.id} 1 true`);
    expect(f.groups[0].descent).toBe(0);
  });
});

describe("004aad70", () => {
  it("a partner at the star restores the jump range of the groups", () => {
    const g = g0();
    const s = g.stars[0];
    const f: Fleet = createFleet(g, [grp(1, 0, null, { range: 1 })], s);
    g.races[1].partners = Array(9).fill(1);
    g.races[1].partners[2] = 3;
    s.presence = new Set([2]);
    applyPartnerRange(g, s, f);
    expect(f.groups[0].range).toBe(9);
  });
  it("refuels without repairing ships or escorts even at level 3 and own stars", () => {
    const g = g0();
    const s = g.stars[0];
    const damaged = () => grp(1, 0, null, { range: 1, count: 3, children: [grp(1, 0, null, { count: 2 })] });
    const f: Fleet = createFleet(g, [damaged()], s);
    const owner = f.groups[0].owner!;
    const other = owner === 2 ? 3 : 2;
    g.races[owner].partners = Array(9).fill(0);
    g.races[owner].partners[owner] = 3;
    g.races[owner].partners[other] = 2;
    s.presence = new Set([other]);
    applyPartnerRange(g, s, f);
    expect(f.groups[0]).toMatchObject({ range: 9, count: 3 });
    g.races[owner].partners[other] = 3;
    applyPartnerRange(g, s, f);
    expect(f.groups[0].count).toBe(3);
    expect(f.groups[0].children[0].count).toBe(2);
    const own: Fleet = createFleet(g, [damaged()], s);
    s.presence = new Set([owner]);
    applyPartnerRange(g, s, own);
    expect(own.groups[0]).toMatchObject({ range: 9, count: 3 });
  });
});
