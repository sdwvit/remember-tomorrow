// The AI empires' science model: where the scientists of every non-player empire work, once per step (native 0048bb80, called from 004a0e50).
// 0048bb80 keeps the scientists of an AI race consistent with its scientist count (0048dcf0); when they do not add up (or none work yet) it
// re-spreads them with 0048b310: the four core sciences get most, the rest go to the techs that are open and still needed, weighted
// by the research target of the race (0048a850 / 0048a7f0) plus randomness. Randomness comes from ctx.rng (decision 2026-12-13: no draw-for-draw parity).
//
// Native data: tech list DAT_005e132c (item = tech object), per race pair DAT_005e1340 (count, DAT_005e1344 target tech), core techs
// DAT_005868d4 MATHEMATICS (gets the leftovers), DAT_005868c0 PHYSICS, DAT_005868cc BIOLOGY, DAT_005868bc CHEMISTRY (set by 0048a930).
// Tech object fields: +0x10 kind (0 = research tech), +0x8c need count, needs at +0x14 + 12k = {parent, required points},
// +0x90[race] scientists, +0xb4[race] points, +0xd8[race] open, +0xf0 scratch weight.
import { recordTechnology } from "../technologyHistory";
import { agreementsOf, exchangeGain } from "../scientificExchange";
import type { AiCtx } from "./aictx";
import type { Galaxy } from "./model";
import type { ScienceState } from "../nativeTypes";
import { RESEARCH_RAMP_RUNS, researchEfficiency, researchGain, TECH_TREE } from "../research";
import { EMPIRE_COUNT } from "../races";
import { EQUIPMENT } from "./equip";
import { researchRateOf, sciencePauseOf } from "./tuning";

/** One tech object of the native list. */
export type ScienceNode = {
  id: string;
  kind: number; // +0x10: 0 = a normal research tech; other kinds never get scientists spread over them
  needs: { parent: ScienceNode; required: number }[]; // +0x14 + 12k: the parents and the points of them this tech asks for
  scientists: number[]; // +0x90[race]
  points: number[]; // +0xb4[race]
  open: boolean[]; // +0xd8[race]
  /** Not native: research runs left per race before the tech, newly opened, researches at full speed (research.ts RESEARCH_RAMP_RUNS); absent in older saves = 0. */
  ramp?: number[];
  weight: number; // +0xf0 scratch: how much of this tech the research target of the current race wants
  /** Derived at build: the techs that need this one, with the points they ask for (the reverse of `needs`). */
  dependents: { tech: ScienceNode; required: number }[];
};

export type ScienceModel = {
  techs: ScienceNode[]; // DAT_005e132c order
  /** The four core science techs; leftovers go to `mathematics` (DAT_005868d4). Null in an empty model. */
  core: {
    mathematics: ScienceNode;
    physics: ScienceNode;
    biology: ScienceNode;
    chemistry: ScienceNode;
  } | null;
  scientists: number[]; // DAT_005e1340[race * 2]: scientist count per race (the economy writes it)
  target: (ScienceNode | null)[]; // DAT_005e1344[race * 2]: the tech the race researches towards
  /** DAT_0058534c[race]: research of the race is paused for this many research queue runs after a tech opened (0048a0f0 skips it, 0048bea0 counts it down). */
  pause: number[];
  /** DAT_005852e0[race]: points for the techs that opened since the race last renewed a design type; above 6 it starts the design renewal of 004a0d20. */
  newTechCount: number[];
  /** DAT_00585370[race]: a tech without an item opened, the scientists of the race are spread again at the next research queue run. */
  respread: boolean[];
  /** DAT_004dd9c0[race]: the design type (6..0) the renewal of the race is at; -1 = none pending. */
  pendingDesignType: number[];
  /** DAT_005b4517: the race whose designs are renewed (004a0d20 picks the race with the most new techs). */
  designRace: number;
  /** DAT_004dd183: one-shot "spread everybody now" request of the research queue. */
  forceSpread: boolean;
};

const perRace = <T>(v: T): T[] => Array<T>(EMPIRE_COUNT).fill(v);
export const emptyScienceModel = (): ScienceModel => ({
  techs: [],
  core: null,
  scientists: [],
  target: [],
  pause: perRace(0),
  newTechCount: perRace(0),
  respread: perRace(false),
  pendingDesignType: perRace(-1),
  designRace: 0,
  forceSpread: false,
});

type TreeJson = { techs: [string, [string, number][]][] };

/** DAT_0058xxxx research_grow cap of a tech's points. */
const POINTS_MAX = 0x10ffffff;
const CORE_TECHS = ["MATHEMATICS", "PHYSICS", "BIOLOGY", "CHEMISTRY"];

/**
 * The science state of a new game: every tech of the tree closed, no points, no scientists, except the four core sciences that are open for all empires
 * (checked against the native tick 0 dump, king_techflags.json). The scientists come with the first economy tick (`setScientists`).
 */
export function newGameScienceModel(tree: TreeJson = TECH_TREE): ScienceModel {
  const blank: ScienceState = {
    scientists: Array.from({ length: EMPIRE_COUNT }, () => ({
      count: 0,
      target: null,
    })),
    techs: tree.techs.map(([id]) => ({
      scientists: Array(EMPIRE_COUNT).fill(0),
      points: Array(EMPIRE_COUNT).fill(0),
      open: Array(EMPIRE_COUNT).fill(CORE_TECHS.includes(id)),
    })),
    races: Array.from({ length: EMPIRE_COUNT }, () => ({
      availCount: { extra: 0, flag: false },
    })),
    designToCreate: Array.from({ length: EMPIRE_COUNT }, () => ({
      design: -1,
      extra: 0,
    })),
    designRace: 0,
  } as unknown as ScienceState;
  return buildScienceModel(blank, tree);
}

/** The economy's scientist count of every empire (native DAT_005e1340, rewritten by the monthly economy tick). */
export function setScientists(m: ScienceModel, counts: readonly number[]): void {
  m.scientists = counts.slice(0, EMPIRE_COUNT);
}

/**
 * Builds the model from a loaded science.dat. The tech blocks of the file match the tech tree (TECH_TREE, TECH.ALL order)
 * by position, as the native loader matches them.
 */
export function buildScienceModel(state: ScienceState, tree: TreeJson = TECH_TREE): ScienceModel {
  const byId = new Map<string, ScienceNode>();
  const techs: ScienceNode[] = tree.techs.map(([id], i) => {
    const s = state.techs[i];
    const node: ScienceNode = {
      id,
      kind: 0,
      needs: [],
      dependents: [],
      weight: 0,
      scientists: s ? [...s.scientists] : [],
      points: s ? [...s.points] : [],
      open: s ? [...s.open] : [],
    };
    byId.set(id, node);
    return node;
  });
  tree.techs.forEach(([, parents], i) => {
    for (const [p, required] of parents) {
      const parent = byId.get(p);
      if (!parent) {
        continue;
      }
      techs[i].needs.push({ parent, required });
      parent.dependents.push({ tech: techs[i], required });
    }
  });
  const core =
    byId.get("MATHEMATICS") && byId.get("PHYSICS") && byId.get("BIOLOGY") && byId.get("CHEMISTRY")
      ? {
          mathematics: byId.get("MATHEMATICS")!,
          physics: byId.get("PHYSICS")!,
          biology: byId.get("BIOLOGY")!,
          chemistry: byId.get("CHEMISTRY")!,
        }
      : null;
  return {
    techs,
    core,
    scientists: state.scientists.map((s) => s.count),
    target: state.scientists.map((s) => (s.target ? (byId.get(s.target) ?? null) : null)),
    pause: state.designToCreate?.map((d) => d.extra) ?? perRace(0), // a hand-built state may leave the design fields out
    newTechCount: state.races?.map((r) => r.availCount.extra) ?? perRace(0),
    respread: state.races?.map((r) => r.availCount.flag) ?? perRace(false),
    pendingDesignType: state.designToCreate?.map((d) => d.design) ?? perRace(-1),
    designRace: state.designRace ?? 0,
    forceSpread: false,
  };
}

/** Techs whose item is a ship body (native: the globals DAT_005868xx of 0048a930): their opening counts four times towards a design renewal. */
const BODY_TECH_IDS = new Set([
  "INTERCEPTOR",
  "HEAVYFIGHTER",
  "SHUTTLE",
  "LIGHTCRUISER",
  "HEAVYCRUISER",
  "LINEARCRUISER",
  "DREDNOUGHT",
  "BATTLEPLATFORM",
]);
let itemTechIds: Set<string> | undefined; // built on first use: EQUIPMENT is filled after the modules load
const hasItem = (t: ScienceNode): boolean =>
  BODY_TECH_IDS.has(t.id) || (itemTechIds ??= new Set(EQUIPMENT.map((i) => i.tech))).has(t.id);

/** 0048a0f0: the research value of a tech grows by its scientists while the tech is open for the race and the race is not paused.
 *  Not native: the growth is research.ts researchGain at the race's efficiency `eff` and the tech's ramp, as for the player. */
const growPoints = (m: ScienceModel, t: ScienceNode, race: number, eff: number): void => {
  if (!t.open[race] || m.pause[race] !== 0) {
    return;
  }
  const ramp = t.ramp?.[race] ?? 0;
  t.points[race] = Math.min(POINTS_MAX, t.points[race] + researchGain(Math.max(0, t.scientists[race]), eff, ramp));
  if (ramp > 0) {
    t.ramp![race] = ramp - 1;
  }
};

/** 0048a150 for one tech and race: the tech opens when every parent has the points it asks for. Returns whether it opened. */
const unlockTech = (g: Galaxy, t: ScienceNode, race: number): boolean => {
  const m = g.science;
  if (t.open[race] || !g.races[race].present) {
    return false;
  }
  if (!t.needs.every((n) => n.parent.points[race] >= n.required)) {
    return false;
  }
  t.open[race] = true;
  if (sciencePauseOf(g, race)) {
    m.pause[race] = 7; // the native pause, now only when the race's tuning asks for it (the player never pauses, see research.ts RESEARCH_RAMP_RUNS)
  }
  if (!isCore(m, t)) {
    (t.ramp ??= Array<number>(EMPIRE_COUNT).fill(0))[race] = RESEARCH_RAMP_RUNS; // not native: the new tech ramps up
  }
  if (!hasItem(t)) {
    if (t.kind === 0 && !isCore(m, t)) {
      m.respread[race] = true;
    }
  } else if (race !== g.player) {
    m.newTechCount[race] += BODY_TECH_IDS.has(t.id) ? 4 : 1;
  }
  return true;
};

/**
 * A new game opens every tech that asks for no points, for every race including the player, before the first tick (native KING dump at tick 0: 20 techs open for all 9 races,
 * among them the first weapon, shield and hull techs; the first research queue run would only open them for the AI races and a month too late for the first lazily created designs).
 * Runs the unlock rule (0048a150) until nothing new opens. The design-renewal counters, pauses and ramps stay as they were: the starting techs are not "new" techs.
 */
export function openStartingTechs(g: Galaxy): void {
  const m = g.science;
  const keep = {
    pause: [...m.pause],
    newTechCount: [...m.newTechCount],
    respread: [...m.respread],
  };
  let opened = true;
  while (opened) {
    opened = false;
    for (const t of m.techs) {
      for (let race = 0; race < EMPIRE_COUNT; race++) {
        if (unlockTech(g, t, race)) {
          opened = true;
        }
      }
    }
  }
  m.pause = keep.pause;
  for (const t of m.techs) {
    delete t.ramp; // the starting techs research at full speed from the start
  }
  m.newTechCount = keep.newTechCount;
  m.respread = keep.respread;
}

/**
 * 0048bea0, the end of the research queue: counts the pauses down and re-spreads the scientists of an AI race when it is flagged, forced, or by a 1 in 50 chance.
 * The player's bars are recomputed by the UI code (engine/research.ts), so nothing is done for the player.
 */
function respreadScientists(ctx: AiCtx): void {
  const { g, rng } = ctx;
  const m = g.science;
  for (let race = 0; race < EMPIRE_COUNT; race++) {
    m.pause[race] = Math.max(0, m.pause[race] - 1);
    if (!g.races[race].present || race === g.player) {
      continue;
    }
    const due = m.forceSpread || m.respread[race] || rng.rand() % 50 === 0x11; // the chance is only drawn when neither flag is set
    if (!due) {
      continue;
    }
    m.respread[race] = false;
    m.forceSpread = false;
    spreadScientists(m, race, effectiveScientists(m, g, race), () => rng.rand());
  }
}

/** Every 0x30 ticks (native 0048bf50): research grows and techs open for the AI empires, then the scientists are re-spread where due. Returns the techs that opened as [race, tech id]. */
export function researchQueue(ctx: AiCtx): [number, string][] {
  const { g } = ctx;
  const opened: [number, string][] = [];
  const eff = Array.from({ length: EMPIRE_COUNT }, (_, race) =>
    race === g.player || !g.races[race].present
      ? 1
      : researchEfficiency(effectiveScientists(g.science, g, race), researchRateOf(g, race)),
  );
  for (const t of g.science.techs) {
    for (let race = 0; race < EMPIRE_COUNT; race++) {
      if (race === g.player || g.temporal?.[race]) {
        continue;
      }
      growPoints(g.science, t, race, eff[race]);
      if (unlockTech(g, t, race)) {
        recordTechnology(g, race, t.id);
        opened.push([race, t.id]);
      }
    }
  }
  respreadScientists(ctx);
  return opened;
}

/** C `x / 4` etc. for a signed int: (x + ((x >> 31) & (d - 1))) >> log2 d, i.e. truncation towards zero (the exe's RT_I forms). */
const div4 = (x: number): number => (x + ((x >> 31) & 3)) >> 2;
const div8 = (x: number): number => (x + ((x >> 31) & 7)) >> 3;
const div16 = (x: number): number => (x + ((x >> 31) & 15)) >> 4;
/** C int `a / b`. */
const idiv = (a: number, b: number): number => Math.trunc(a / b) | 0;
/** (int)(rand * n / 32767.0), clamped to n - 1 when it reaches n: the native "random below n" of 0048b310. */
const rollBelow = (rand: number, n: number): number => {
  const r = Math.trunc((rand * n) / 32767) | 0;
  return n <= r ? n - 1 : r;
};

const isCore = (m: ScienceModel, t: ScienceNode): boolean =>
  !!m.core && (t === m.core.biology || t === m.core.physics || t === m.core.chemistry || t === m.core.mathematics);

/** 0048a560: the most points any tech asks for of `tech`. */
const largestRequirementOn = (tech: ScienceNode): number =>
  tech.dependents.reduce((n, d) => Math.max(n, d.required), 0);

/**
 * 0048a610(tech, race): true when the tech is not open for the race, or some tech still asks for more of its points; the core techs also
 * count as needed while they are below the largest requirement on any tech that needs them. (Callers test `open` first, so for them it reads "still needed".)
 */
export function techStillNeeded(m: ScienceModel, tech: ScienceNode, race: number): boolean {
  if (!tech.open[race]) {
    return true;
  }
  const points = tech.points[race];
  for (const d of tech.dependents) {
    if (points < d.required) {
      return true;
    }
  }
  if (isCore(m, tech)) {
    for (const d of tech.dependents) {
      if (points < largestRequirementOn(d.tech)) {
        return true;
      }
    }
  }
  return false;
}

/** A tech of the kind that gets scientists spread over it: a research tech that is not core, is open for the race and is still needed (the repeated condition of 0048bb80 / 0048b310). */
const spreadable = (m: ScienceModel, t: ScienceNode, race: number): boolean =>
  t.kind === 0 && !isCore(m, t) && t.open[race] && techStillNeeded(m, t, race);

/** 0048dcf0: the scientists a race really has: its own count plus a quarter of the biggest count among present empires that share research with it; with the "Scientific exchange" rule on, the exchange of scientificExchange.ts instead. */
export function effectiveScientists(m: ScienceModel, g: Galaxy, race: number): number {
  if (g.scientificExchange) {
    const present = Array.from({ length: EMPIRE_COUNT }, (_, i) => (g.races[i].present ? (m.scientists[i] ?? 0) : 0));
    return m.scientists[race] + exchangeGain(present, agreementsOf(g.races))[race];
  }
  let best = 0;
  for (let i = 0; i < EMPIRE_COUNT; i++) {
    const row = g.races[i];
    if (i !== race && row.present && row.scientific.has(race) && best < m.scientists[i]) {
      best = m.scientists[i];
    }
  }
  return (best >> 2) + m.scientists[race];
}

/** 0048a7f0(race, tech): raises the weight of the parents `tech` still lacks points of, recursively (a parent's own lacks are weighed first). */
function weighNeeds(race: number, tech: ScienceNode): void {
  for (const need of tech.needs) {
    const lack = need.required - need.parent.points[race];
    if (lack > 0) {
      if (need.parent.weight === 0) {
        weighNeeds(race, need.parent);
      }
      if (need.parent.weight < lack) {
        need.parent.weight = lack;
      }
    }
  }
}

/** 0048a850(tech, race): clears all weights, then weighs what `tech` needs. */
function weighTarget(m: ScienceModel, tech: ScienceNode, race: number): void {
  for (const t of m.techs) {
    t.weight = 0;
  }
  weighNeeds(race, tech);
}

type CoreTechs = NonNullable<ScienceModel["core"]>;
const coreList = (c: CoreTechs): ScienceNode[] => [c.mathematics, c.physics, c.chemistry, c.biology];

/** Marks which techs the target wants (weights), then drops weights of techs that cannot take scientists; returns how many can and how many are wanted. */
function weighCandidates(
  m: ScienceModel,
  core: CoreTechs,
  target: ScienceNode,
  race: number,
): { candidates: number; wanted: number } {
  weighTarget(m, target, race);
  let candidates = 0,
    weightSum = 0,
    wanted = 0;
  for (const t of m.techs) {
    t.scientists[race] = 0;
    if (t.kind === 0) {
      if (t === core.biology) {
        continue;
      } // native quirk: biology is skipped here (not counted, weight kept)
      if (isCore(m, t) || !t.open[race] || !techStillNeeded(m, t, race)) {
        if (!isCore(m, t)) {
          t.weight = 0;
        }
      } else {
        candidates++;
        if (t.weight > 0) {
          weightSum += t.weight;
          wanted++;
        }
      }
    } else if (!isCore(m, t)) {
      t.weight = 0;
    }
  }
  if (candidates > 0 && wanted > 0) {
    for (const t of m.techs) {
      if (t.weight > 0) {
        t.weight = idiv(idiv(t.weight * candidates * 100, weightSum), wanted);
      }
    }
  }
  return { candidates, wanted };
}

/** Turns the core weights into shares of `base` (the portion of scientists meant for the core); returns the new base. */
function shareBaseByCoreWeight(core: CoreTechs, base: number, wanted: number): number {
  const coreWeight = coreList(core).reduce((sum, t) => sum + (t.weight > 0 ? t.weight : 0), 0);
  if (coreWeight < 1) {
    return wanted > 0 ? div4(base) : base;
  }
  for (const t of [core.biology, core.mathematics, core.chemistry, core.physics]) {
    t.weight = div4(idiv(t.weight * base * 3, coreWeight));
  }
  return div4(base);
}

/** Core split: finished sciences hand back their quarter, the rest is split with three rolls; nothing may exceed what the race has. */
function assignCore(
  m: ScienceModel,
  core: CoreTechs,
  race: number,
  scientists: number,
  base: number,
  rand: () => number,
): number {
  const { mathematics, physics, chemistry, biology } = core;
  let finished = 0;
  for (const t of [mathematics, physics, chemistry, biology]) {
    if (!techStillNeeded(m, t, race)) {
      finished += div4(base);
      t.weight = 0;
    }
  }
  const rest = base - finished;
  const range = div8(rest);
  const rollMath = rollBelow(rand(), range);
  const share = div16(rest) + div4(rest);
  const rollPhys = rollBelow(rand(), range);
  const rollChem = rollBelow(rand(), range);
  mathematics.scientists[race] = mathematics.weight + (share - rollMath);
  physics.scientists[race] = physics.weight + (share - rollPhys);
  chemistry.scientists[race] = chemistry.weight + (share - rollChem);
  biology.scientists[race] = biology.weight - (share - rollChem) - (share - rollPhys) - (share - rollMath) + rest;
  let remaining = scientists;
  for (const t of [mathematics, physics, chemistry, biology]) {
    const v = t.scientists[race];
    if (remaining < v) {
      t.scientists[race] = remaining;
      remaining = 0;
    } else {
      remaining -= v;
    }
  }
  return remaining;
}

/** The scientists left after the core go to the spreadable techs in proportion to a weight (100 minus a roll below 75); the rest goes to mathematics. */
function assignRest(m: ScienceModel, core: CoreTechs, race: number, remaining: number, rand: () => number): void {
  const targets = m.techs.filter((t) => spreadable(m, t, race));
  let weightTotal = 0;
  for (const t of targets) {
    t.weight += 100 - Math.min(Math.trunc((rand() * 75) / 32767), 0x4a);
    weightTotal += t.weight;
  }
  let left = remaining;
  if (targets.length > 0 && remaining > 0) {
    for (const t of targets) {
      const v = Math.floor((t.weight * remaining) / (weightTotal / targets.length) / targets.length);
      t.scientists[race] = Math.min(v, left);
      left = Math.max(left - v, 0);
    }
  }
  if (left > 0) {
    core.mathematics.scientists[race] += left;
  }
}

/**
 * Spreads `scientists` over the techs of a race. native 0048b310. Rolls, in order: one for the base, three for the core split, one per spreadable tech.
 */
export function spreadScientists(m: ScienceModel, race: number, scientists: number, rand: () => number): void {
  const core = m.core;
  if (!core) {
    return;
  }
  const half = idiv(scientists, 2);
  let base = div4(scientists) - rollBelow(rand(), half) + half;
  const target = m.target[race];
  if (!target) {
    for (const t of m.techs) {
      t.weight = 0;
      t.scientists[race] = 0;
    }
  } else {
    const { wanted } = weighCandidates(m, core, target, race);
    base = shareBaseByCoreWeight(core, base, wanted);
  }
  const remaining = assignCore(m, core, race, scientists, base, rand);
  assignRest(m, core, race, remaining, rand);
}

/** Scales the scientists of a race that do not add up to `real` (native 0048bb80 branch "Test science model"; the debug log line is not ported). */
function rescale(m: ScienceModel, core: CoreTechs, race: number, real: number, sum: number): void {
  const scaled = (t: ScienceNode) => idiv(t.scientists[race] * real, sum);
  const physics = scaled(core.physics),
    biology = scaled(core.biology),
    chemistry = scaled(core.chemistry),
    mathematics = scaled(core.mathematics);
  core.physics.scientists[race] = physics;
  core.biology.scientists[race] = biology;
  core.chemistry.scientists[race] = chemistry;
  core.mathematics.scientists[race] = mathematics;
  let leftover = real - mathematics - chemistry - biology - physics;
  for (const t of m.techs) {
    if (!spreadable(m, t, race)) {
      continue;
    }
    if (leftover < 1) {
      t.scientists[race] = 0;
    } else {
      const v = scaled(t);
      t.scientists[race] = v;
      leftover -= v;
    }
  }
  if (leftover > 0) {
    core.mathematics.scientists[race] += leftover;
  }
}

/** Once per step: brings the scientists of every non-player race in line with its effective scientist count. native 0048bb80 */
export function stepScience(ctx: AiCtx): void {
  const { g } = ctx;
  const m = g.science;
  const core = m.core;
  if (!core) {
    return;
  }
  const rand = () => ctx.rng.rand();
  for (let race = 0; race < EMPIRE_COUNT; race++) {
    if (race === g.player) {
      continue;
    }
    const real = effectiveScientists(m, g, race);
    if (real < 1) {
      spreadScientists(m, race, real, rand);
      continue;
    }
    let sum = coreList(core).reduce((s, t) => s + t.scientists[race], 0);
    for (const t of m.techs) {
      if (spreadable(m, t, race)) {
        sum += t.scientists[race];
      }
    }
    if (sum < 1) {
      spreadScientists(m, race, real, rand);
    } else if (sum !== real) {
      rescale(m, core, race, real, sum);
    }
  }
}
