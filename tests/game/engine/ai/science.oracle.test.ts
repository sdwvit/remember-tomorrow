// Science model against the native Linux build (build/oracle/science_dump.py: native_save8, RT_SEED=1, state dumps 0..200 ticks after load).
// No draw-for-draw parity (the browser has its own rng): the checks are the invariants the native code keeps, and that a re-spread ends in the native totals.
import { describe, expect, it } from "vitest";
import oracle from "../../../../tools/native-save/fixtures/king/science_oracle_save8.json";
import { TECH_TREE as techTree } from "../../../../src/game/engine/research";
import { emptyScienceModel, buildScienceModel, effectiveScientists, stepScience } from "../../../../src/game/engine/ai/science";
import type { ScienceState } from "../../../../src/game/engine/nativeTypes";
import type { AiCtx } from "../../../../src/game/engine/ai/aictx";
import type { Galaxy } from "../../../../src/game/engine/ai/model";

type Dump = {
  tick: number;
  scientists: number[][];
  open: number[][];
  counts: number[];
  pause: number[];
};
const dumps = oracle.dumps as Dump[];
const PLAYER = 6;
const SHARING_WITH_PLAYER = [2, 3, 5]; // the races whose effective count is their own + the player's >> 2 in the dump (the alliances of the save)

const modelOf = (d: Dump) => {
  const state = {
    scientists: d.counts.map((count) => ({ count, target: null })),
    techs: (techTree as { techs: [string, unknown][] }).techs.map((_, i) => ({
      scientists: d.scientists[i],
      points: Array(9).fill(0),
      open: d.open[i].map(Boolean),
    })),
  } as unknown as ScienceState;
  return buildScienceModel(state);
};
const galaxyOf = (m: ReturnType<typeof modelOf>): Galaxy =>
  ({
    science: m,
    player: PLAYER,
    aiSkill: 1,
    races: Array.from({ length: 9 }, (_, i) => ({
      present: true,
      scientific: new Set(i === PLAYER ? SHARING_WITH_PLAYER : []),
    })),
  }) as unknown as Galaxy;
const sumOf = (m: ReturnType<typeof modelOf>, race: number) => m.techs.reduce((s, t) => s + t.scientists[race], 0);

describe("science vs native dumps (native_save8)", () => {
  it("dumps exist and the empty model is usable", () => {
    expect(dumps.length).toBe(6);
    expect(emptyScienceModel().techs).toEqual([]);
  });
  it("every dump: the scientists spread over the techs add up to the effective count of each AI race", () => {
    for (const d of dumps) {
      const m = modelOf(d);
      const g = galaxyOf(m);
      for (let race = 0; race < 9; race++) {
        if (race !== PLAYER) {
          expect(sumOf(m, race), `tick ${d.tick} race ${race}`).toBe(effectiveScientists(m, g, race));
        }
      }
    }
  });
  it("no tech opened and no pause was set during the 200 ticks", () => {
    for (const d of dumps) {
      expect(d.pause.every((p) => p === 0)).toBe(true);
    }
    expect(dumps[5].open).toEqual(dumps[0].open);
  });
  it("a consistent state is left alone by the science step", () => {
    const m = modelOf(dumps[0]);
    const before = JSON.stringify(m.techs.map((t) => t.scientists));
    stepScience({ g: galaxyOf(m), rng: { rand: () => 1 } } as unknown as AiCtx);
    expect(JSON.stringify(m.techs.map((t) => t.scientists))).toBe(before);
  });
  it("when the scientist counts grow (tick 0 -> 200) the step rescales every race to the native totals", () => {
    const m = modelOf(dumps[0]);
    m.scientists = [...dumps[5].counts];
    const g = galaxyOf(m);
    stepScience({ g, rng: { rand: () => 12345 } } as unknown as AiCtx);
    const want = modelOf(dumps[5]);
    for (let race = 0; race < 9; race++) {
      if (race !== PLAYER) {
        expect(sumOf(m, race), `race ${race}`).toBe(sumOf(want, race));
      }
    }
  });
});
