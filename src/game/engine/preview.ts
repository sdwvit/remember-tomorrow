// What the custom-difficulty form needs before a new game exists: the defaults and the designs the AI races would start with, for a chosen scenario.
import { designFor, DESIGN_TYPES, DESIGNS_PER_TYPE } from "./ai/designs";
import { raceDesignRows, type RaceDesignRow } from "./ai/racedesigns";
import { AI_TUNING_PARAMS, defaultAiTuning, type AiTuningValues } from "./ai/tuning";
import { createEngine } from "./index";
import { RACES } from "./races";
import type { AiSkill } from "./types";

export type AiSetupPreview = {
  params: typeof AI_TUNING_PARAMS;
  tuning: Record<string, AiTuningValues>; // every race with the default of the chosen difficulty
  designs: RaceDesignRow[]; // the table slots the races would fill first (designs are created lazily in a game; these come from a throwaway engine, so a live game may pick other hulls where the native picks at random)
};

/** Defaults and starting designs for a scenario. Runs a throwaway engine (one step, no state is kept). */
export const previewAiSetup = (
  scenario: Uint8Array,
  opts: { seed?: number; playerRace?: string; aiSkill?: AiSkill } = {},
): AiSetupPreview => {
  const e = createEngine({
    scenario,
    seed: opts.seed ?? 1,
    newGameTick: true,
    ai: true,
    aiSkill: opts.aiSkill ?? 1,
    playerRace: opts.playerRace,
  });
  e.dispatch({ type: "advanceStep" }); // the AI step installs the design context
  const g = e.debugGalaxy!()!;
  RACES.forEach((_, race) => {
    if (!g.races[race].present) {
      return;
    }
    for (let type = 0; type < DESIGN_TYPES; type++) {
      for (let sub = 0; sub < DESIGNS_PER_TYPE; sub++) {
        designFor(g, race, sub, type);
      }
    }
  });
  return {
    params: AI_TUNING_PARAMS,
    tuning: defaultAiTuning(opts.aiSkill ?? 1),
    designs: raceDesignRows(g),
  };
};
