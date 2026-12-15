import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../game/scenarioFull";
import { buildGalaxy } from "./galaxy";
import { createFleet, setFleetRoute } from "./fleetops";
import { unwiredBattleHost, type BattleHost } from "./battle";
import { stepFleets } from "./fleetmove";
import type { AiCtx } from "./aictx";
import type { ShipDesign, ShipGroup } from "./model";

const setup = () => {
  const g = buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
  g.player = 5;
  const from = g.stars[0];
  from.fleets = [];
  from.fleetOwners = new Set();
  from.transit = [];
  const to = from.links[0].star;
  to.fleets = [];
  to.fleetOwners = new Set();
  to.transit = [];
  const design: ShipDesign = {
    id: 1,
    invasionModules: 0,
    colonyModules: 0,
    health: 10,
    shipClass: 2,
    attack: 1,
    defence: 1,
    range: 1e9,
    speed: 3,
    refs: 5,
    name: "",
    capacity: 0,
    costs: [0, 0, 0, 0, 0],
    sizeIndex: 0,
  };
  const group: ShipGroup = {
    kind: 6,
    state: 0,
    target: null,
    design,
    count: 10,
    modules: 0,
    children: [],
    loaded: 0,
    range: 1e9,
    owner: 1,
  };
  const host: BattleHost = {
    ...unwiredBattleHost,
    scriptEvent: () => {},
    fleetsChanged: () => {},
    selectedFleet: () => null,
    clearSelection: () => {},
    redrawStar: () => {},
  };
  const ctx = {
    g,
    rng: { rand: () => 0 },
    tick: 1,
    world: undefined,
    host,
    script: undefined,
  } as unknown as AiCtx;
  return { g, from, to, group, ctx };
};

describe("fleet movement per step (004adb10 / 004ada90)", () => {
  it("advances 3 x speed per step, burns range, enters orbit at the end of the hop", () => {
    const { g, from, to, group, ctx } = setup();
    const fleet = createFleet(g, [group], from);
    setFleetRoute(g, fleet, [from, to]);
    const hop = fleet.hopLength;
    expect(from.transit).toContain(fleet);
    stepFleets(ctx);
    expect(fleet.progress).toBe(Math.min(9, hop));
    expect(group.range).toBe(1e9 - fleet.progress);
    for (let i = 0; i < Math.ceil(hop / 9); i++) {
      stepFleets(ctx);
    }
    expect(fleet.star).toBe(to);
    expect(fleet.route).toEqual([]);
    expect(from.transit).not.toContain(fleet);
    expect(to.fleets).toContain(fleet);
  });
  it("drops fleets without groups from the global list", () => {
    const { g, from, group, ctx } = setup();
    const fleet = createFleet(g, [group], from);
    fleet.groups = [];
    stepFleets(ctx);
    expect(g.fleets).not.toContain(fleet);
  });
});
