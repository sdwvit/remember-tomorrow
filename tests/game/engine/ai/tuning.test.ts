import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine, restoreEngine } from "../../../../src/game/engine/index";
import {
  AI_TUNING_PARAMS,
  defaultAiTuning,
  designModeOf,
  freePaymentOf,
  nativePayMultiplier,
  sciencePauseOf,
  researchRateOf,
  secondaryAttackOf,
  skillOf,
  validateAiTuning,
} from "../../../../src/game/engine/ai/tuning";
import { RACES } from "../../../../src/game/engine/races";

const scenario = () =>
  new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));
const mk = (extra = {}) =>
  createEngine({
    scenario: scenario(),
    seed: 3,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
    ...extra,
  });

describe("AI tuning (custom difficulty)", () => {
  it("defaults list every race and every parameter inside its range", () => {
    const d = defaultAiTuning();
    expect(Object.keys(d)).toEqual(RACES.map((r) => r.name));
    for (const row of Object.values(d)) {
      for (const p of AI_TUNING_PARAMS) {
        expect(row[p.key]).toBeGreaterThanOrEqual(p.min);
        expect(row[p.key]).toBeLessThanOrEqual(p.max);
      }
    }
    expect(defaultAiTuning(2)[RACES[0].name].payMultiplier).toBe(nativePayMultiplier(2));
  });
  it("validation clamps and refuses unknown races, keys and non-numbers", () => {
    const r = RACES[1].name;
    expect(validateAiTuning({ [r]: { skill: 7, turnDelayMin: -4 } })).toEqual({
      ok: true,
      tuning: { [r]: { skill: 2, turnDelayMin: 1 } },
    });
    expect(validateAiTuning({ nobody: {} }).ok).toBe(false);
    expect(validateAiTuning({ [r]: { bogus: 1 } as never }).ok).toBe(false);
    expect(validateAiTuning({ [r]: { skill: NaN } }).ok).toBe(false);
    expect(() => mk({ aiTuning: { nobody: {} } })).toThrow(/aiTuning/);
  });
  it("a race's skill overrides the game's; the others keep it", () => {
    const hard = RACES[1].name;
    const e = mk({ aiSkill: 0, aiTuning: { [hard]: { skill: 2 } } });
    const g = e.debugGalaxy!()!;
    expect(skillOf(g, 1)).toBe(2);
    expect(skillOf(g, 2)).toBe(0);
  });
  it("the four skill-driven knobs default from the race's skill and can be set one by one", () => {
    const [easy, hard, mid] = [RACES[1].name, RACES[2].name, RACES[3].name];
    const g = mk({
      aiSkill: 1,
      aiTuning: {
        [easy]: { skill: 0 },
        [hard]: { skill: 2 },
        [mid]: {
          freePayment: 1,
          sciencePause: 1,
          secondaryAttack: 1,
          designMode: 2,
        },
      },
    }).debugGalaxy!()!;
    expect([sciencePauseOf(g, 1), freePaymentOf(g, 1), secondaryAttackOf(g, 1), designModeOf(g, 1)]).toEqual([
      false, // not native: easy no longer pauses research, it researches at 80%
      false,
      false,
      0,
    ]);
    expect([sciencePauseOf(g, 2), freePaymentOf(g, 2), secondaryAttackOf(g, 2), designModeOf(g, 2)]).toEqual([
      false,
      true,
      true,
      2,
    ]);
    expect([sciencePauseOf(g, 3), freePaymentOf(g, 3), secondaryAttackOf(g, 3), designModeOf(g, 3)]).toEqual([
      true,
      true,
      true,
      2,
    ]);
    expect(skillOf(g, 3)).toBe(1); // the knobs do not change the skill itself
    expect([researchRateOf(g, 1), researchRateOf(g, 2), researchRateOf(g, 3)]).toEqual([0.8, 1.25, 1]);
    expect([sciencePauseOf(g, 4), freePaymentOf(g, 4), secondaryAttackOf(g, 4), designModeOf(g, 4)]).toEqual([
      false,
      false,
      false,
      1,
    ]);
  });
  it("the defaults of a difficulty are its native behaviour, except research: no pause, a research rate instead", () => {
    for (const skill of [0, 1, 2] as const) {
      const row = defaultAiTuning(skill)[RACES[0].name];
      expect(row).toMatchObject({
        skill,
        designMode: skill,
        freePayment: skill > 1 ? 1 : 0,
        secondaryAttack: skill > 1 ? 1 : 0,
        sciencePause: 0,
        researchRate: [80, 100, 125][skill],
      });
    }
  });
  it("turn delay changes how long an AI race sleeps", () => {
    const slow = RACES[1].name;
    const run = (tuning?: object) => {
      const e = mk(tuning ? { aiTuning: tuning } : {});
      const g = e.debugGalaxy!()!;
      for (let i = 0; i < 80; i++) {
        e.dispatch({ type: "advanceStep" });
      }
      return Math.max(...g.ai.map((a) => a.cooldown));
    };
    const plain = run(),
      delayed = run({
        [slow]: { turnDelayMin: 200, turnDelaySpread: 1 },
        ...Object.fromEntries(RACES.map((r) => [r.name, { turnDelayMin: 200, turnDelaySpread: 1 }])),
      });
    expect(delayed).toBeGreaterThan(plain);
  });
  it("is saved and restored", () => {
    const tuning = {
      [RACES[3].name]: { skill: 2 as const, payMultiplier: 9 },
    };
    const e = mk({ aiTuning: tuning });
    for (let i = 0; i < 3; i++) {
      e.dispatch({ type: "advanceStep" });
    }
    const saved = JSON.parse(JSON.stringify(e.save()));
    expect(saved.aiTuning).toEqual(tuning);
    const back = restoreEngine(saved);
    expect(skillOf(back.debugGalaxy!()!, 3)).toBe(2);
    expect(back.debugGalaxy!()!.tuning![3]!.payMultiplier).toBe(9);
  });
  it("without tuning the game is unchanged (same snapshot after the same steps)", () => {
    const a = mk(),
      b = mk({ aiTuning: {} });
    for (let i = 0; i < 40; i++) {
      a.dispatch({ type: "advanceStep" });
      b.dispatch({ type: "advanceStep" });
    }
    expect(JSON.stringify(b.snapshot().fleets)).toBe(JSON.stringify(a.snapshot().fleets));
  });
});
