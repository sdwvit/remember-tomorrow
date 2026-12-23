import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { addPlan } from "../../../../src/game/engine/ai/plans";

const g0 = () =>
  buildGalaxy(
    parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
  );

describe("00496170 plan queues", () => {
  it("serials count up and the queue follows flag / kind", () => {
    const g = g0();
    const [a, b] = [g.stars[0], g.stars[1]];
    const n0 = addPlan(g, 2, 4, 0, 3, a);
    expect(g.ai[2].plans.q0[0].nodes).toEqual([n0]);
    const n1 = addPlan(g, 2, 0, 1, 0, a); // kind 0 -> q1
    const n2 = addPlan(g, 2, 1, 1, 0, a); // kind 1 -> q3
    const n3 = addPlan(g, 2, 4, 1, 0, b); // kind 4 -> q2
    const n4 = addPlan(g, 2, 12, 1, 0, a); // kind >= 9 -> q3
    expect(g.ai[2].plans.q1[0].nodes).toEqual([n1]);
    expect(g.ai[2].plans.q2[0].nodes).toEqual([n3]);
    expect(g.ai[2].plans.q3[0].nodes).toEqual([n2, n4]); // same target: tail append in one bucket
    expect([n0, n1, n2, n3, n4].map((n) => n.serial)).toEqual([0, 1, 2, 3, 4]);
    expect(g.serial).toBe(5);
  });
  it("buckets by target: a new target goes to the head", () => {
    const g = g0();
    addPlan(g, 0, 1, 0, 0, g.stars[0]);
    addPlan(g, 0, 1, 0, 0, g.stars[1]);
    addPlan(g, 0, 1, 0, 0, g.stars[0]);
    const q = g.ai[0].plans.q3;
    expect(q.map((x) => x.key)).toEqual([g.stars[1], g.stars[0]]);
    expect(q[1].nodes.length).toBe(2);
  });
});

import { resetAiState } from "../../../../src/game/engine/ai/plans";
describe("00496100 resetAiState", () => {
  it("clears serial, queues and per-empire AI state", () => {
    const g = g0();
    addPlan(g, 1, 4, 0, 3, g.stars[0]);
    g.ai[1].cooldown = 7;
    g.ai[1].due = true;
    g.ai[1].strength = 3;
    resetAiState(g);
    expect(g.serial).toBe(0);
    expect(
      g.ai.every(
        (a) =>
          a.cooldown === 0 &&
          !a.due &&
          a.strength === 0 &&
          a.plans.q0.length === 0,
      ),
    ).toBe(true);
  });
});

describe("004af4f0 removePlan", () => {
  it("removes a node from the queue its kind chose and reports misses", async () => {
    const { buildGalaxy } = await import("../../../../src/game/engine/ai/galaxy");
    const { parseScenarioFull } = await import("../../../../src/game/scenarios/scenarioFull");
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const { addPlan, removePlan } = await import("../../../../src/game/engine/ai/plans");
    const g = buildGalaxy(
      parseScenarioFull(
        readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
      ),
      [],
      6,
    );
    const home = g.stars[0];
    const a = addPlan(g, 0, 5, 1, 0, home); // kind 5 -> q2
    const b = addPlan(g, 0, 5, 2, 0, home);
    const c = addPlan(g, 0, 3, 1, 3, home); // flag 3 -> q0
    expect(g.ai[0].plans.q2[0].nodes).toEqual([a, b]);
    expect(removePlan(g, 0, a)).toBe(true);
    expect(g.ai[0].plans.q2[0].nodes).toEqual([b]);
    expect(removePlan(g, 0, a)).toBe(false);
    expect(removePlan(g, 0, c)).toBe(true);
    expect(g.ai[0].plans.q0[0].nodes).toEqual([]);
  });
});
