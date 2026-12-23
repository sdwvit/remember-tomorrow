// Per-race AI tuning of a new game (custom difficulty): the knobs the ported AI really reads per empire. The key of a race is its name (engine/races.ts), as playerRace.
// Native has one global difficulty byte (DAT_004dd17f, "AISkill"); every place that reads it for a given empire reads `skillOf(g, e)` here instead, so a race can be easier or
// harder than the game. Defaults (the native constants) apply to every value that is not set.
import { RACES } from "../races";
import type { Galaxy } from "./model";

export type AiTuningKey =
  | "skill"
  | "freePayment"
  | "payMultiplier"
  | "sciencePause"
  | "researchRate"
  | "designMode"
  | "secondaryAttack"
  | "turnDelayMin"
  | "turnDelaySpread";
export type AiTuningValues = Record<AiTuningKey, number>;
/** Race name -> the values to change; unset values keep the native default. */
export type AiTuning = Record<string, Partial<AiTuningValues>>;

export interface AiTuningParam {
  readonly key: AiTuningKey;
  readonly label: string; // i18n key
  readonly help: string; // i18n key
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly default: number;
}

export const AI_TUNING_PARAMS: readonly AiTuningParam[] = [
  {
    key: "skill",
    label: "AI skill",
    help: "0 easy, 1 normal, 2 hard: state-7 fleets, design renewal, peace makers, and the start value of the next four (free payment, science pause, design mode, secondary attack) when they are not set",
    min: 0,
    max: 2,
    step: 1,
    default: 1,
  },
  {
    key: "freePayment",
    label: "Free payment",
    help: "0 / 1, 0042587a: the race's projects get their missing stock for free (native: hard only)",
    min: 0,
    max: 1,
    step: 1,
    default: 0,
  },
  {
    key: "payMultiplier",
    label: "Stock pay multiplier",
    help: "0042ccf0 stock pay: the race pays its project costs from stock while its production is below this multiple of its demand (native 2 easy / 3 normal / 5 hard)",
    min: 1,
    max: 10,
    step: 1,
    default: 3,
  },
  {
    key: "sciencePause",
    label: "Science pause",
    help: "0 / 1, 0048a150: the race stops researching for a while after each tech it opens (native: easy only; off by default now, a new tech ramps up instead)",
    min: 0,
    max: 1,
    step: 1,
    default: 0,
  },
  {
    key: "researchRate",
    label: "Research rate, %",
    help: "Not native: the race's research speed in percent (80 easy, 100 normal, 125 hard)",
    min: 25,
    max: 400,
    step: 5,
    default: 100,
  },
  {
    key: "designMode",
    label: "Design mode",
    help: "0 / 1 / 2, 00406240: the design generator's mode byte: weapon choice and the cost divisor of the race's new designs (native: the difficulty)",
    min: 0,
    max: 2,
    step: 1,
    default: 1,
  },
  {
    key: "secondaryAttack",
    label: "Secondary attacks",
    help: "0 / 1, 00494a60: the race plans a second attack next to an invasion (native: hard only)",
    min: 0,
    max: 1,
    step: 1,
    default: 0,
  },
  {
    key: "turnDelayMin",
    label: "AI turn delay, minimum",
    help: "00493f90: steps the race waits between two AI turns, at least",
    min: 1,
    max: 200,
    step: 1,
    default: 0x20,
  },
  {
    key: "turnDelaySpread",
    label: "AI turn delay, random part",
    help: "00493f90: random extra steps added to the minimum delay",
    min: 1,
    max: 200,
    step: 1,
    default: 64,
  },
];

/** The native pay multiplier of a difficulty (tickBalance mult): 2 easy, 3 normal, 5 hard. */
export const nativePayMultiplier = (skill: number): number => {
  if (skill === 1) {
    return 3;
  }
  if (skill === 2) {
    return 5;
  }
  return 2;
};

/** Not native: the research rate (percent) of a difficulty: 80 easy, 100 normal, 125 hard. */
export const nativeResearchRate = (skill: number): number => {
  if (skill === 0) {
    return 80;
  }
  return skill === 2 ? 125 : 100;
};

/** The value a parameter takes under a difficulty when the form leaves it alone (the native behaviour of that difficulty). */
const nativeValue = (key: AiTuningKey, skill: number): number => {
  switch (key) {
    case "skill":
    case "designMode":
      return skill;
    case "freePayment":
    case "secondaryAttack":
      return skill > 1 ? 1 : 0;
    case "sciencePause":
      return 0; // not native (native: 1 on easy): the player and every AI race play by the same research rules; the difficulty sets researchRate
    case "researchRate":
      return nativeResearchRate(skill);
    case "payMultiplier":
      return nativePayMultiplier(skill);
    default:
      return AI_TUNING_PARAMS.find((p) => p.key === key)!.default;
  }
};

/** All races with the default values of `skill` (the difficulty the form starts from): what the custom difficulty form shows before the player edits anything. */
export const defaultAiTuning = (skill = 1): Record<string, AiTuningValues> =>
  Object.fromEntries(
    RACES.map((r) => [
      r.name,
      Object.fromEntries(AI_TUNING_PARAMS.map((p) => [p.key, nativeValue(p.key, skill)])) as AiTuningValues,
    ]),
  );

/** A tuning clamped to the parameter ranges, unknown races and keys dropped (null when a race name is unknown). */
export const validateAiTuning = (t: AiTuning): { ok: true; tuning: AiTuning } | { ok: false; error: string } => {
  const out: AiTuning = {};
  for (const [race, values] of Object.entries(t)) {
    if (!RACES.some((r) => r.name === race)) {
      return { ok: false, error: `unknown race ${race}` };
    }
    const row: Partial<AiTuningValues> = {};
    for (const [key, v] of Object.entries(values)) {
      const p = AI_TUNING_PARAMS.find((x) => x.key === key);
      if (!p) {
        return { ok: false, error: `unknown parameter ${key}` };
      }
      if (typeof v !== "number" || !Number.isFinite(v)) {
        return { ok: false, error: `${race}.${key} is not a number` };
      }
      row[p.key] = Math.min(p.max, Math.max(p.min, Math.round(v / p.step) * p.step));
    }
    out[race] = row;
  }
  return { ok: true, tuning: out };
};

/** Install the tuning on the galaxy: by empire index (the race slot). */
export const applyAiTuning = (g: Galaxy, t: AiTuning): void => {
  g.tuning = RACES.map((r) => t[r.name]);
};

/** The difficulty the AI uses for empire `e`: its own skill, else the game's. */
export const skillOf = (g: Galaxy, e: number): number => g.tuning?.[e]?.skill ?? g.aiSkill;

/** The value of a knob for empire `e`: the race's own, else the native behaviour of the race's skill. */
const knob = (g: Galaxy, e: number, key: AiTuningKey): number =>
  g.tuning?.[e]?.[key] ?? nativeValue(key, skillOf(g, e));
export const freePaymentOf = (g: Galaxy, e: number): boolean => knob(g, e, "freePayment") !== 0;
export const sciencePauseOf = (g: Galaxy, e: number): boolean => knob(g, e, "sciencePause") !== 0;
/** The research rate of empire `e` as a factor (1 = 100%). */
export const researchRateOf = (g: Galaxy, e: number): number => knob(g, e, "researchRate") / 100;
export const secondaryAttackOf = (g: Galaxy, e: number): boolean => knob(g, e, "secondaryAttack") !== 0;
export const designModeOf = (g: Galaxy, e: number): number => knob(g, e, "designMode");
