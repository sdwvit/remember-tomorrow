import { describe, expect, it } from "vitest";
import { TECH_TREE as techTree } from "../../../../src/game/engine/research";
import type { ScienceState } from "../../../../src/game/engine/nativeTypes";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildScienceModel, effectiveScientists, spreadScientists, stepScience, techStillNeeded } from "../../../../src/game/engine/ai/science";
import type { AiCtx } from "../../../../src/game/engine/ai/aictx";

const RACES = 9;
// science.dat stand-in: only the four core sciences and MINIM / CONSTENG open for everybody, no points yet
const state = (counts: number[], target: string | null = null): ScienceState =>
  ({
    scientists: counts.map((count) => ({ count, target })),
    techs: (techTree.techs as [string, unknown][]).map(([id]) => ({
      name: id,
      parents: 0,
      scientists: Array(RACES).fill(0),
      points: Array(RACES).fill(0),
      open: Array(RACES).fill(
        ["PHYSICS", "BIOLOGY", "CHEMISTRY", "MATHEMATICS", "MINIM", "CONSTENG"].includes(id as string),
      ),
    })),
  }) as unknown as ScienceState;
const seq = (...v: number[]) => {
  let i = 0;
  return () => v[i++ % v.length];
};
const total = (m: ReturnType<typeof buildScienceModel>, race: number) =>
  m.techs.reduce((s, t) => s + t.scientists[race], 0);

describe("science model 0048b310 / 0048bb80", () => {
  it("spreads all scientists when nothing is targeted", () => {
    const m = buildScienceModel(state(Array(RACES).fill(100)));
    spreadScientists(m, 2, 100, seq(10000, 20000, 5000, 30000));
    expect(total(m, 2)).toBe(100);
    expect(m.techs.every((t) => t.scientists[2] >= 0)).toBe(true);
  });
  it("a target puts scientists on the techs it needs", () => {
    const m = buildScienceModel(state(Array(RACES).fill(400), "FORCEFIELDS"));
    m.techs.find((t) => t.id === "MINIM")!.open[1] = true;
    spreadScientists(m, 1, 400, seq(100, 32000, 7000, 12000, 20000));
    expect(total(m, 1)).toBe(400);
  });
  it("needed: closed techs are needed, finished ones are not", () => {
    const m = buildScienceModel(state(Array(RACES).fill(10)));
    const leaf = m.techs.find((t) => t.dependents.length === 0)!;
    leaf.open[0] = true;
    expect(techStillNeeded(m, leaf, 0)).toBe(false);
    expect(
      techStillNeeded(
        m,
        m.techs.find((t) => t.id === "FORCEFIELDS")!,
        0,
      ),
    ).toBe(true);
  });
  it("step rescales a race whose scientists do not add up and leaves the player alone", () => {
    const scn = parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    );
    const g = buildGalaxy(scn, [], 6);
    g.science = buildScienceModel(state(Array(RACES).fill(100)));
    const core = g.science.core!;
    const aiRace = g.player === 0 ? 1 : 0;
    core.physics.scientists[aiRace] = 30;
    core.biology.scientists[aiRace] = 30;
    core.chemistry.scientists[aiRace] = 30;
    core.mathematics.scientists[aiRace] = 30; // 120 on 100 scientists
    core.physics.scientists[g.player] = 7;
    stepScience({ g, rng: { rand: () => 1 } } as unknown as AiCtx);
    const e = effectiveScientists(g.science, g, aiRace);
    expect(
      core.physics.scientists[aiRace] +
        core.biology.scientists[aiRace] +
        core.chemistry.scientists[aiRace] +
        core.mathematics.scientists[aiRace],
    ).toBe(e);
    expect(core.physics.scientists[g.player]).toBe(7);
  });
});

describe("new game science and the research queue", () => {
  it("opens only the core sciences; the queue opens a tech whose parents have the points", async () => {
    const { newGameScienceModel, researchQueue } = await import("../../../../src/game/engine/ai/science");
    const m = newGameScienceModel();
    expect(
      m.techs
        .filter((t) => t.open[0])
        .map((t) => t.id)
        .sort(),
    ).toEqual(["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"]);
    const core = m.core ? [m.core.physics, m.core.biology, m.core.chemistry, m.core.mathematics] : [];
    const child = m.techs.find((t) => t.needs.length > 0 && t.needs.every((n) => core.includes(n.parent)))!;
    child.needs.forEach((n) => {
      n.parent.scientists[2] = n.required;
    });
    const g = {
      science: m,
      races: Array.from({ length: 9 }, () => ({
        present: true,
        scientific: new Set(),
      })),
      player: 6,
      aiSkill: 1,
    };
    const ctx = { g, rng: { rand: () => 0 } } as never;
    expect(researchQueue(ctx).some(([r, id]) => r === 2 && id === child.id)).toBe(true);
    expect(child.open[6]).toBe(false); // the player's research is not run here
  });
  it("a tech an AI race opens ramps up, the race does not pause, and the research rate scales growth (not native)", async () => {
    const { newGameScienceModel, researchQueue } = await import("../../../../src/game/engine/ai/science");
    const { RESEARCH_RAMP_RUNS } = await import("../../../../src/game/engine/research");
    const m = newGameScienceModel();
    const core = m.core ? [m.core.physics, m.core.biology, m.core.chemistry, m.core.mathematics] : [];
    const child = m.techs.find((t) => t.needs.length > 0 && t.needs.every((n) => core.includes(n.parent)))!;
    child.needs.forEach((n) => {
      n.parent.points[2] = n.required;
      n.parent.points[3] = n.required;
    });
    const g = {
      science: m,
      races: Array.from({ length: 9 }, () => ({ present: true, scientific: new Set() })),
      player: 6,
      aiSkill: 1,
      tuning: [undefined, undefined, undefined, { researchRate: 50 }],
    };
    const ctx = { g, rng: { rand: () => 0 } } as never;
    researchQueue(ctx);
    expect([child.open[2], child.ramp?.[2], m.pause[2]]).toEqual([true, RESEARCH_RAMP_RUNS, 0]);
    child.scientists[2] = 70;
    child.scientists[3] = 70;
    m.core!.physics.scientists[2] = 10;
    m.core!.physics.scientists[3] = 10;
    const gains: number[] = [];
    for (let i = 0; i <= RESEARCH_RAMP_RUNS; i++) {
      const [p, x] = [m.core!.physics.points[2], child.points[2]];
      researchQueue(ctx);
      expect(m.core!.physics.points[2] - p).toBe(10);
      gains.push(child.points[2] - x);
    }
    expect(gains).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(child.points[3]).toBe(5 + 10 + 15 + 20 + 25 + 30 + 35); // race 3 researches at 50%
  });
  it("renews the designs of a race with more than 6 new techs, one type per call", async () => {
    const { newGameScienceModel } = await import("../../../../src/game/engine/ai/science");
    const { renewDesigns } = await import("../../../../src/game/engine/ai/designrenewal");
    const m = newGameScienceModel();
    m.newTechCount[3] = 7;
    const g = {
      science: m,
      races: Array.from({ length: 9 }, () => ({
        present: true,
        scientific: new Set(),
      })),
      designs: Array(9 * 42).fill({}),
      designGeneration: Array(99).fill(0),
    };
    const ctx = { g } as never;
    renewDesigns(ctx);
    expect(m.designRace).toBe(3);
    expect(g.designGeneration[3 * 11 + 6]).toBe(1);
    expect(g.designs[3 * 42 + 6 * 6]).toBeNull();
    renewDesigns(ctx); // next call continues with type 5 although nobody is due any more
    expect(g.designGeneration[3 * 11 + 5]).toBe(1);
    expect(m.pendingDesignType[3]).toBe(4);
  });
});
