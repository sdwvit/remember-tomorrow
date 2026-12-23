import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet, setFleetRoute } from "../../../../src/game/engine/ai/fleetops";
import { unwiredBattleHost, type BattleHost } from "../../../../src/game/engine/ai/battle";
import { stepFleets } from "../../../../src/game/engine/ai/fleetmove";
import { cancelRoute } from "../../../../src/game/engine/ai/playerorders";
import { fleetOrder } from "../../../../src/game/engine/commands/fleet";
import type { EngineCtx } from "../../../../src/game/engine/context";
import { decodeGraph, encodeGraph } from "../../../../src/game/engine/snapshot/graph";
import type { AiCtx } from "../../../../src/game/engine/ai/aictx";
import type { Galaxy, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";

const setup = () => {
  const g = buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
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
  describe("an enemy fleet at the next star (004ad880)", () => {
    /** A player fleet flies from -> to -> next; race 2 (an enemy of the player) has a fleet at next, and `own` puts a player fleet there too. */
    const run = (own: boolean) => {
      const { g, from, to, group, ctx } = setup();
      const next = to.links.map((l) => l.star).find((s) => s !== from)!;
      next.transit = [];
      next.fleets = [];
      next.fleetOwners = new Set(own ? [2, 5] : [2]);
      (g.races[5] as { enemies: Set<number> }).enemies = new Set([2]);
      const fleet = createFleet(g, [{ ...group, owner: 5 }], from);
      setFleetRoute(g, fleet, [from, to, next]);
      for (let i = 0; i < Math.ceil(fleet.hopLength / 9) + 1 && fleet.star !== to; i++) {
        stepFleets(ctx);
      }
      return { fleet, to, next };
    };
    it("stops the route at the star before it", () => {
      const { fleet, to } = run(false);
      expect(fleet.star).toBe(to);
      expect(fleet.route).toEqual([]);
    });
    it("not native: a player fleet goes on when another player fleet is already there", () => {
      const { fleet, to, next } = run(true);
      expect(fleet.star).toBe(to);
      expect(fleet.route).toEqual([next]); // on the hop to next
    });
  });

  describe("enemy presence on a player-planned route", () => {
    const plan = (presentOwners: number[], enemiesAtDeparture = [2, 3], attitude = 5) => {
      const { g, from, to, group, ctx } = setup();
      const [via, target] = g.stars.filter((s) => s !== from && s !== to);
      const path = [from, to, via, target];
      // Give the route planner exactly one three-hop path, and make each hop a single movement step.
      for (const [i, star] of path.entries()) {
        star.links = path.filter((_, j) => Math.abs(i - j) === 1).map((neighbor) => ({ star: neighbor, dist: 9 }));
        star.knownBy.add(g.player);
        star.fleets = [];
        star.fleetOwners = new Set();
        star.transit = [];
      }
      g.races[g.player].enemies = new Set(enemiesAtDeparture);
      const fleet = createFleet(g, [{ ...group, owner: g.player }], from);
      const addEnemy = (owner: number) => createFleet(g, [{ ...group, owner }], target);
      for (const owner of presentOwners) {
        addEnemy(owner);
      }
      ctx.host.interactiveBattle = vi.fn();
      ctx.script = { ask: () => attitude } as AiCtx["script"];
      const engine = { aiGalaxy: g, aiContext: () => ctx, revision: 0, commit: vi.fn() } as unknown as EngineCtx;
      expect(fleetOrder(engine, { type: "fleetOrder", fleetId: fleet.id, order: "route", starId: target.id }).ok).toBe(
        true,
      );
      expect(fleet.route).toEqual([to, via, target]);
      return { g, ctx, fleet, to, via, target, addEnemy };
    };

    it("keeps the planned risk over multiple hops and still initiates battle on arrival", () => {
      const { ctx, fleet, via, target } = plan([2]);
      stepFleets(ctx);
      stepFleets(ctx);
      expect(fleet.star).toBe(via);
      expect(fleet.route).toEqual([target]);
      stepFleets(ctx);
      expect(fleet.star).toBe(target);
      expect(fleet.route).toEqual([]);
      expect(fleet.plannedEnemyFleets).toBeUndefined();
      expect(ctx.host.interactiveBattle).toHaveBeenCalledWith(ctx.g, expect.objectContaining({ star: target }));
    });

    it("stops before a star where an enemy fleet appeared after the route was ordered", () => {
      const { ctx, fleet, via, addEnemy } = plan([]);
      stepFleets(ctx);
      addEnemy(2);
      stepFleets(ctx);
      expect(fleet.star).toBe(via);
      expect(fleet.route).toEqual([]);
    });

    it("stops when another enemy empire arrives at an already hostile star", () => {
      const { ctx, fleet, via, addEnemy } = plan([2]);
      stepFleets(ctx);
      addEnemy(3);
      stepFleets(ctx);
      expect(fleet.star).toBe(via);
      expect(fleet.route).toEqual([]);
      expect(fleet.plannedEnemyFleets).toBeUndefined();
    });

    it("stops before a fleet whose owner became an enemy during the journey", () => {
      const { g, ctx, fleet, via } = plan([2], []);
      stepFleets(ctx);
      g.races[g.player].enemies.add(2);
      stepFleets(ctx);
      expect(fleet.star).toBe(via);
      expect(fleet.route).toEqual([]);
    });

    it("keeps going when the diplomatic war risk was known at planning time", () => {
      const { g, ctx, fleet, target } = plan([2], [], 1);
      stepFleets(ctx);
      g.races[g.player].enemies.add(2);
      stepFleets(ctx);
      expect(fleet.route).toEqual([target]);
    });

    it("preserves the planned risk through the save graph", () => {
      const { g, ctx, fleet, target } = plan([2]);
      stepFleets(ctx);
      const restored = decodeGraph(JSON.parse(JSON.stringify(encodeGraph({ g })))).g as Galaxy;
      const restoredFleet = restored.fleets.find((f) => f.id === fleet.id)!;
      stepFleets({ ...ctx, g: restored });
      expect(restoredFleet.route.map((s) => s.id)).toEqual([target.id]);
    });

    it("discards the planned risk when the player cancels a journey", () => {
      const { ctx, fleet, to } = plan([2]);
      cancelRoute(fleet);
      stepFleets(ctx);
      expect(fleet.star).toBe(to);
      expect(fleet.route).toEqual([]);
      expect(fleet.plannedEnemyFleets).toBeUndefined();
    });
  });
});
