import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { MsvcRng } from "../../../../src/game/engine/rng";
import { setDesign } from "../../../../src/game/engine/ai/designs";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { invasionModulesTotal, plannedStrength, prepareInvasion } from "../../../../src/game/engine/ai/invasion";
import { addPlan } from "../../../../src/game/engine/ai/plans";
import { unansweredScript } from "../../../../src/game/engine/ai/script";
import type { ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import { UINT32_MAX } from "../../../../src/game/engine/ai/nativeInts";

const mk = (attack: number, defence: number): ShipDesign => ({
  id: 1,
  invasionModules: 1,
  health: 10,
  shipClass: 2,
  attack,
  defence,
  range: UINT32_MAX,
  refs: 50,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
  hangarLimit: 10,
});
const world = { bodies: [], techFlag: () => true } as never;
const setup = () => {
  const g = buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
  for (let t = 0; t < 7; t++) {
    for (let s = 0; s < 6; s++) {
      setDesign(g, 0, t, s, mk(100, 100));
    }
  }
  const target = g.stars[1];
  const start = g.stars[0];
  for (const s of target.slots) {
    s.owner = 9;
  }
  const grp = (kind: number, owner: number, a = 100): ShipGroup => ({
    kind,
    state: 0,
    target: null,
    design: mk(a, a),
    count: 10,
    modules: 0,
    children: [],
    loaded: 0,
    range: UINT32_MAX,
    owner,
  });
  return { g, target, start, grp };
};

describe("00499750 prepareInvasion", () => {
  it("is ready at once when the fleets already on their way beat the enemy", () => {
    const { g, target, start, grp } = setup();
    const mine = createFleet(g, [grp(4, 0, 1000)], start);
    mine.owner = 0;
    mine.groups[0].state = 5;
    mine.groups[0].target = start;
    expect(prepareInvasion(g, new MsvcRng(1), unansweredScript, world, target, { star: start }, 0)).toBe(true);
    expect(g.ai[0].plans.q0.length + g.ai[0].plans.q1.length + g.ai[0].plans.q2.length + g.ai[0].plans.q3.length).toBe(
      0,
    );
  });
  it("queues attackers until the planned strength beats a strong defender, and is not ready", () => {
    const { g, target, start, grp } = setup();
    const enemy = createFleet(g, [grp(4, 1, 500)], target);
    enemy.owner = 1;
    expect(prepareInvasion(g, new MsvcRng(1), unansweredScript, world, target, { star: start }, 0)).toBe(false);
    const q = g.ai[0].plans;
    const all = [...q.q0, ...q.q1, ...q.q2, ...q.q3].flatMap((b) => b.nodes);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((n) => n.target === start)).toBe(true);
  });
  it("counts planned kind-6 plans and sums planned strength per kind", () => {
    const { g, start } = setup();
    addPlan(g, 0, 6, 0, 0, start);
    addPlan(g, 0, 0, 1, 0, start);
    expect(invasionModulesTotal(g, 0)).toBe(1);
    expect(
      plannedStrength(g, g.ai[0].plans.q1, start, 0, 0).count +
        plannedStrength(g, g.ai[0].plans.q2, start, 0, 0).count +
        plannedStrength(g, g.ai[0].plans.q3, start, 0, 0).count +
        plannedStrength(g, g.ai[0].plans.q0, start, 0, 0).count,
    ).toBe(1);
  });
});
