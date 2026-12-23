import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { MsvcRng } from "../../../../src/game/engine/rng";
import { adjustDefenders } from "../../../../src/game/engine/ai/adjustdefenders";
import { setDesign } from "../../../../src/game/engine/ai/designs";
import { removeExtraDefenders, type DefenseEnv } from "../../../../src/game/engine/ai/extrafighters";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { addPlan } from "../../../../src/game/engine/ai/plans";
import { type ShipDesign, type ShipGroup } from "../../../../src/game/engine/ai/model";
import { UINT32_MAX } from "../../../../src/game/engine/ai/nativeInts";

const mk = (attack: number, defence: number): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  health: 10,
  shipClass: 2,
  attack,
  defence,
  range: UINT32_MAX,
  refs: 5,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
  hangarLimit: 10,
});
const env: DefenseEnv = {
  planets: [],
  world: { bodies: [], techFlag: () => true } as never,
};
const setup = () => {
  const g = buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
  for (let t = 0; t < 7; t++) {
    for (let s = 0; s < 6; s++) {
      setDesign(g, 0, t, s, mk(100, 50));
    }
  }
  const star = g.stars[0];
  star.force.fill(0);
  return { g, star };
};

describe("0049e380 removeExtraDefenders", () => {
  it("drops the first queued plan of the star while the defence stays above 500 without it", () => {
    const { g, star } = setup();
    star.force[8] = 100000;
    star.force[9] = 50000;
    addPlan(g, 0, 0, 0, 3, star);
    removeExtraDefenders(g, env, star, 0, 1, 1);
    expect(g.ai[0].plans.q0.flatMap((b) => b.nodes).length).toBe(0);
    expect(star.force[8]).toBe(100000 - 100);
  });
  it("deletes waiting fighter groups beyond the hangar allowance and the fleet when it becomes empty", () => {
    const { g, star } = setup();
    star.force[8] = 100000;
    star.force[9] = 50000;
    const grp = (): ShipGroup => ({
      kind: 0,
      state: 0,
      target: null,
      design: g.designs[2]!,
      count: 1,
      modules: 0,
      children: [],
      loaded: 0,
      range: UINT32_MAX,
      owner: 0,
    });
    const f = createFleet(g, [grp(), grp(), grp()], star);
    f.owner = 0;
    removeExtraDefenders(g, env, star, 0, 1, 1);
    expect(f.groups.length).toBeLessThan(3);
  });
});

describe("0049eca0 adjustDefenders", () => {
  it("runs on an empty value list without effect", () => {
    const { g } = setup();
    g.valueList = null;
    adjustDefenders(g, new MsvcRng(1), env, 0, 1, 1, 1, 1, 1);
  });
});
