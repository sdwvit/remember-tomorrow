// Delivery of a built player ship (shiporders.ts shipBuilt): it joins a resting fleet of the same design, unless the
// "Separate Colonist ships on creation" rule is on and the ship carries colony modules.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import type { AiCtx } from "../../../../src/game/engine/ai/aictx";
import type { Galaxy, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import { finishShipOrder } from "../../../../src/game/engine/economy/shiporders";

const design = (colonyModules: number): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  colonyModules,
  health: 100,
  shipClass: 1,
  attack: 0,
  defence: 0,
  refs: 5,
  name: colonyModules ? "Colonist" : "Fighter",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});
const ship = (d: ShipDesign, owner: number): ShipGroup => ({
  kind: 0,
  state: 0,
  target: null,
  design: d,
  count: 1,
  modules: 0,
  children: [],
  loaded: 0,
  owner,
});

/** Builds two ships of one design at a player star and returns the player's fleets there. */
const buildTwo = (g: Galaxy, d: ShipDesign) => {
  const star = g.stars[0];
  const planet = { owner: g.player, star, items: [], plannerState: "idle" } as never;
  const env = { g, ctx: () => ({}) as AiCtx };
  for (let i = 0; i < 2; i++) {
    expect(finishShipOrder(env, planet, { type: 0, ship: ship(d, g.player) } as never)).toBe(true);
  }
  return star.fleets.filter((f) => f.owner === g.player && f.groups.some((gr) => gr.design === d));
};

const galaxy = (): Galaxy =>
  buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );

describe("built player ships (004ae5b0)", () => {
  it("join a resting fleet of the same design by default", () => {
    const g = galaxy();
    const fleets = buildTwo(g, design(1));
    expect(fleets.map((f) => f.groups.length)).toEqual([2]);
  });

  it("with separateColonyFleets, every colony ship starts its own fleet", () => {
    const g = galaxy();
    g.separateColonyFleets = true;
    expect(buildTwo(g, design(1)).map((f) => f.groups.length)).toEqual([1, 1]);
  });

  it("with separateColonyFleets, ships without colony modules still join", () => {
    const g = galaxy();
    g.separateColonyFleets = true;
    expect(buildTwo(g, design(0)).map((f) => f.groups.length)).toEqual([2]);
  });
});
