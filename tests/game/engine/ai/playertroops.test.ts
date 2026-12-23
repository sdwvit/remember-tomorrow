import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet, removeFleet } from "../../../../src/game/engine/ai/fleetops";
import { recomputePresence } from "../../../../src/game/engine/ai/arrival";
import type { AiCtx } from "../../../../src/game/engine/ai/aictx";
import { fleetMenuItems, startAutoScout, startAutoTroops } from "../../../../src/game/engine/ai/playerorders";
import { orderPlayerTroopFleets } from "../../../../src/game/engine/ai/playertroops";
import type { Fleet, Galaxy, ShipGroup, Star } from "../../../../src/game/engine/ai/model";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

const galaxy = () =>
  buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
const group = (owner: number, troops: number, range = 100000): ShipGroup =>
  makeShipGroup(
    makeShipDesign({
      invasionModules: troops,
      colonyModules: 0,
      attack: 4,
      defence: 2,
      range,
      speed: 30,
      refs: 1,
      name: "",
    }),
    { kind: 1, count: 1, range, owner },
  );
const fleetAt = (g: Galaxy, star: Star, troops: number, owner = g.player): Fleet => {
  const f = createFleet(g, [group(owner, troops)], star);
  f.owner = owner;
  return f;
};
const ctxOf = (g: Galaxy) => {
  const host = { colonize: vi.fn(), startWar: vi.fn(), scriptEvent: vi.fn() };
  return {
    host,
    ctx: { g, rng: undefined, tick: 0, world: undefined, host, script: { ask: () => undefined } } as unknown as AiCtx,
  };
};

/** A player star, a star two hops from it, the star between, and a race (at war with the player) that owns a planet at the far star only. */
const setup = () => {
  const g = galaxy();
  g.loading = true; // enterOrbit stops after the fleet is back at the star
  for (const s of g.stars) {
    s.knownBy.add(g.player);
  }
  for (const home of g.stars.filter((s) => s.slots.some((sl) => sl.owner === g.player))) {
    for (const l1 of home.links) {
      for (const l2 of l1.star.links) {
        const far = l2.star;
        if (far === home || home.links.some((l) => l.star === far) || far.slots.length === 0) {
          continue;
        }
        const mid = l1.star;
        const foe = [...Array(9).keys()].find((e) => e !== g.player && !mid.presence.has(e) && !home.presence.has(e))!;
        g.races[g.player].enemies.add(foe);
        far.slots[0].owner = foe;
        recomputePresence(far);
        return { g, home, mid, far, foe };
      }
    }
  }
  throw new Error("no star two hops from a player star");
};

describe("auto troops", () => {
  it("is offered only to a fleet with troop modules, not together with auto scouting", () => {
    const g = galaxy();
    const s = g.stars[0];
    expect(fleetMenuItems(g, fleetAt(g, s, 0))).not.toContain("autoTroops");
    const f = fleetAt(g, s, 2);
    expect(fleetMenuItems(g, f)).toContain("autoTroops");
    startAutoTroops(f);
    expect(fleetMenuItems(g, f)).toContain("cancelAutoTroops");
    expect(fleetMenuItems(g, f)).not.toContain("autoScout");
    const h = fleetAt(g, s, 2);
    startAutoScout(h);
    expect(fleetMenuItems(g, h)).not.toContain("autoTroops");
  });

  it("flies only to an enemy planet where another player fleet waits", () => {
    const { g, home, far } = setup();
    const { ctx } = ctxOf(g);
    const f = fleetAt(g, home, 2);
    f.groups[0].descent = 2;
    startAutoTroops(f);
    orderPlayerTroopFleets(ctx);
    expect(f.route).toEqual([]);
    expect(f.idle?.reason).toBe("noTroopTarget");
    fleetAt(g, far, 0);
    ctx.tick = 100; // past the idle wait
    orderPlayerTroopFleets(ctx);
    expect(f.route.at(-1)).toBe(far);
    expect(f.troopTarget).toBe(far);
  });

  it("breaks off the trip when the waiting fleet is gone", () => {
    const { g, home, far } = setup();
    const { ctx } = ctxOf(g);
    const escort = fleetAt(g, far, 0);
    const f = fleetAt(g, home, 2);
    f.groups[0].descent = 2;
    startAutoTroops(f);
    orderPlayerTroopFleets(ctx);
    expect(f.route.length).toBeGreaterThan(1);
    removeFleet(g, escort);
    orderPlayerTroopFleets(ctx);
    expect(f.route.length).toBe(1); // finishes the hop in progress
    expect(f.troopTarget).toBeUndefined();
  });

  it("does not route through a star of a race at war with the player", () => {
    const { g, home, mid, far, foe } = setup();
    const { ctx } = ctxOf(g);
    fleetAt(g, far, 0);
    fleetAt(g, mid, 0, foe);
    const f = fleetAt(g, home, 2);
    f.groups[0].descent = 2;
    startAutoTroops(f);
    orderPlayerTroopFleets(ctx);
    expect(f.route).not.toContain(mid);
  });

  it("lands its troops at the target, best planets first, and waits while an enemy fleet is there", () => {
    const { g, far, foe } = setup();
    const { ctx, host } = ctxOf(g);
    fleetAt(g, far, 0);
    const f = fleetAt(g, far, 2);
    f.groups[0].descent = 2;
    startAutoTroops(f);
    const enemy = fleetAt(g, far, 0, foe);
    orderPlayerTroopFleets(ctx);
    expect(f.idle?.reason).toBe("enemyFleetAt");
    expect(f.groups[0].descent).toBe(2);
    removeFleet(g, enemy);
    orderPlayerTroopFleets(ctx);
    expect(far.slots[0].owner).toBe(g.player);
    expect(f.groups[0].descent).toBe(1); // the one enemy planet took one trooper
    expect(host.colonize).toHaveBeenCalledWith(g, 0, far, g.player, true);
  });
});
