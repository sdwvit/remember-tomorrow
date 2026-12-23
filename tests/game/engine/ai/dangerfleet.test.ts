import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { MsvcRng } from "../../../../src/game/engine/rng";
import { buildDangerFleet } from "../../../../src/game/engine/ai/dangerfleet";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { setDesign } from "../../../../src/game/engine/ai/designs";
import { winProbability } from "../../../../src/game/engine/ai/strength";
import type { ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import { UINT32_MAX } from "../../../../src/game/engine/ai/nativeInts";

const mk = (attack: number, defence: number): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  health: 10,
  shipClass: 2,
  attack,
  defence,
  range: UINT32_MAX,
  refs: 1,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});

describe("0049df80 buildDangerFleet", () => {
  it("puts the free fighters on guard, then queues plans until the defence wins", () => {
    const g = buildGalaxy(
      parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
      [],
      6,
    );
    for (let s = 0; s < 6; s++) {
      setDesign(g, 0, 0, s, mk(100, 50));
      setDesign(g, 0, 3, s, mk(100, 50));
    }
    const star = g.stars[0];
    star.force.fill(0);
    const grp: ShipGroup = {
      kind: 0,
      state: 0,
      target: null,
      design: mk(10, 5),
      count: 1,
      modules: 0,
      children: [],
      loaded: 0,
      range: UINT32_MAX,
      owner: 0,
    };
    createFleet(g, [grp], star).owner = 0;
    buildDangerFleet(g, new MsvcRng(1), star, 0, 1, 1);
    expect(grp.state).toBe(3);
    expect(grp.target).toBe(star);
    expect(star.force[0]).toBeGreaterThan(0);
    const plans = g.ai[0].plans.q0.flatMap((b) => b.nodes);
    expect(plans.length).toBeGreaterThan(0);
    expect(plans.every((n) => n.flag === 3 && n.target === star)).toBe(true);
    expect(winProbability(star.force[8] + star.force[0], star.force[9] + star.force[1], 1, 1)).toBeGreaterThan(499);
  });
});
