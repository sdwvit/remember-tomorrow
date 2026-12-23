import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import {
  releaseHoldingAttackers,
  releaseHoldingAttackersIfSafe,
  releaseKeepers,
  releaseKeepersIfSafe,
} from "../../../../src/game/engine/ai/orders";
import type { ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";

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
  invasionModules: 0,
  health: 10,
  shipClass: 2,
  attack: 4,
  defence: 2,
  range: 9,
  refs: 1,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
};
const grp = (
  kind: number,
  state: number,
  target: ShipGroup["target"] = null,
): ShipGroup => ({
  kind,
  state,
  target,
  design: d,
  count: 5,
  modules: 0,
  children: [],
  loaded: 0,
  range: 9,
  owner: 1,
});

describe("order release", () => {
  it("0049d8e0 frees kind-8 groups and subtracts count*strength/health (float32)", () => {
    const g = g0();
    const s = g.stars[0];
    createFleet(g, [grp(8, 3, s)], s);
    s.force[2] = 10;
    s.force[3] = 10;
    releaseKeepers(s, 1);
    expect([s.force[2], s.force[3]]).toEqual([8, 9]); // 5*4/10 = 2, 5*2/10 = 1
    expect(s.fleets[0].groups[0].state).toBe(0);
    expect(s.fleets[0].groups[0].target).toBeNull();
  });
  it("0049dca0 needs a holding head (state 8), 0049db90 also needs a safe win probability", () => {
    const g = g0();
    const s = g.stars[0];
    const f = createFleet(g, [grp(4, 8, s), grp(4, 8, s)], s);
    s.force[4] = 10;
    s.force[5] = 10;
    s.force[0] = 100;
    s.force[1] = 100;
    releaseHoldingAttackersIfSafe(s, 1, 1, 1);
    expect(f.groups.map((x) => x.state)).toEqual([0, 0]); // plenty of strength left: both released
    f.groups.forEach((x) => (x.state = 8));
    releaseHoldingAttackers(s, 1);
    expect(f.groups.map((x) => x.state)).toEqual([0, 0]);
    const g2 = g0();
    const s2 = g2.stars[0];
    const f2 = createFleet(g2, [grp(5, 0, s2)], s2); // head not holding: untouched
    releaseHoldingAttackers(s2, 1);
    expect(f2.groups[0].state).toBe(0);
  });
  it("0049dab0 only releases groups aimed at this star", () => {
    const g = g0();
    const s = g.stars[0];
    const f = createFleet(g, [grp(8, 5, s), grp(8, 5, g.stars[1])], s);
    s.force[0] = 100;
    s.force[1] = 100;
    releaseKeepersIfSafe(s, 1, 1, 1);
    expect(f.groups.map((x) => x.state)).toEqual([0, 5]);
  });
});
