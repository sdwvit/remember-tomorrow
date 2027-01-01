// What the custom-difficulty form needs before a new game exists: the defaults and the designs the AI races would start with, for a chosen scenario.
import { createDesign } from "./ai/createDesign";
import { BODY_TABLE } from "./ai/bodyTable";
import { BODY_TYPE_TECH } from "./ai/bodies";
import { MsvcRng } from "./rng";
import {
  designContext,
  lazyDesignArgs,
  toShipDesign,
  type DesignContext,
  designFor,
  DESIGN_TYPES,
  DESIGNS_PER_TYPE,
} from "./ai/designs";
import { designRow, raceDesignRows, type RaceDesignRow } from "./ai/racedesigns";
import { AI_TUNING_PARAMS, defaultAiTuning, type AiTuningValues } from "./ai/tuning";
import { createEngine } from "./index";
import { RACES } from "./races";
import type { AiSkill } from "./types";

export type AiSetupPreview = {
  startDate: import("./types").GameDate;
  suggestedTarget: number;
  params: typeof AI_TUNING_PARAMS;
  presentRaces: readonly string[];
  tuning: Record<string, AiTuningValues>; // every race with the default of the chosen difficulty
  laterDesigns: (race: string, mode: number) => RaceDesignRow[];
  designs: RaceDesignRow[]; // the table slots the races would fill first (designs are created lazily in a game; these come from a throwaway engine, so a live game may pick other hulls where the native picks at random)
};

// The AI renews slots as technologies open. Sample every eligible hull for each role
// instead of relying on a single random hull draw to represent a whole research stage.
function laterDesigns(context: DesignContext, race: number, mode: number, midTech: Set<string>, sum: number) {
  const rows: RaceDesignRow[] = [];
  const rng = new MsvcRng(1);
  let id = 0;
  for (const stage of ["Mid", "Late"] as const) {
    const unlocked = (tech: string) => stage === "Late" || midTech.has(tech) || context.world.techFlag(tech, race);
    const env = {
      ...context.env,
      modeOf: () => mode,
      rand: () => rng.rand(),
      nextId: () => ++id,
      generation: () => (stage === "Mid" ? 1 : 2),
      available: (item: Parameters<typeof context.env.available>[0]) => unlocked(item.tech),
    };
    const world = { ...context.world, techFlag: unlocked };
    const ctx = { ...context, rng, world, env, scienceRace: () => race };
    for (let type = 0; type < DESIGN_TYPES; type++) {
      for (let sub = 0; sub < DESIGNS_PER_TYPE; sub++) {
        const args = lazyDesignArgs(ctx, race, sub, type);
        if (!args) {
          continue;
        }
        let sizes = [4];
        if (type === 0) {
          sizes = sub === 2 ? [0, 1, 2, 3] : [0, 1, 2];
        } else if (type === 3) {
          sizes = [9, 10];
        } else if (type === 4 || type === 5) {
          sizes = [4, 5, 6, 7, 8];
        }
        for (const size of sizes) {
          const tech = BODY_TYPE_TECH[size];
          if (!BODY_TABLE[race * 11 + size] || (tech && !unlocked(tech))) {
            continue;
          }
          const record = createDesign(env, type, args.traits, size, race, sum);
          if (record) {
            rows.push(designRow(toShipDesign(record), RACES[race].name, type, sub, stage));
          }
        }
      }
    }
  }
  return rows;
}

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
  const { date: startDate, raceScores } = e.snapshot();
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
  // Use the first half of the research tree by prerequisite depth for the mid-game sample.
  const remaining = new Set(g.science.techs);
  const levels: string[][] = [];
  while (remaining.size) {
    const ready = [...remaining].filter((t) => t.needs.every((n) => !remaining.has(n.parent)));
    if (!ready.length) {
      break;
    }
    levels.push(ready.map((t) => t.id));
    for (const node of ready) {
      remaining.delete(node);
    }
  }
  const midTech = new Set(levels.slice(0, Math.ceil(levels.length / 2)).flat());
  const context = designContext.current!;
  const cache = new Map<string, RaceDesignRow[]>();
  return {
    laterDesigns: (name, mode) => {
      const race = RACES.findIndex((r) => r.name === name);
      if (!g.races[race]?.present) {
        return [];
      }
      const key = name + "/" + mode;
      let rows = cache.get(key);
      if (!rows) {
        rows = laterDesigns(context, race, mode, midTech, g.linkStats.min + g.linkStats.max);
        cache.set(key, rows);
      }
      return rows;
    },
    presentRaces: RACES.filter((r) => g.races[r.slot].present).map((r) => r.name),
    startDate,
    suggestedTarget: Math.max(25, Math.ceil(3 * (raceScores?.[0]?.score?.total ?? 0) / 25) * 25),
    params: AI_TUNING_PARAMS,
    tuning: defaultAiTuning(opts.aiSkill ?? 1),
    designs: raceDesignRows(g),
  };
};
