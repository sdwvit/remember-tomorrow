// Per-discipline scientist bars of the Tech screen, the native rules (FUN_0048de90 bar change, FUN_0048f9f0 core share, FUN_0048e090 fixup).
// Four bar values v[0..3] (0..10000, sum 10000) are fractions of the CORE scientists; core = round(share * total);
// discipline scientists = floor(v * core / 10000), the rounding leftovers go +1 at a time to unlocked, non-zero bars (cycling 0..3).
import type { Discipline, ResearchView } from "./types";
import type { Galaxy } from "./ai/model";
import { logMessage, MESSAGE_KIND } from "./ai/messages";

export const DISCIPLINES: Discipline[] = ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"];
const SUM = 10000;

/** Bar values (ints, sum 10000) from the scientists on the four disciplines; 2500 each when there are none. */
export const barsFromScientists = (s: number[]): number[] => {
  const core = s.reduce((a, b) => a + b, 0);
  if (core <= 0) {
    return [2500, 2500, 2500, 2500];
  }
  const v = s.map((x) => Math.round((x * SUM) / core));
  let big = 0;
  for (let i = 1; i < 4; i++) {
    if (v[i] > v[big]) {
      big = i;
    }
  }
  v[big] += SUM - v.reduce((a, b) => a + b, 0);
  return v;
};

export const coreScientists = (share: number, total: number): number => Math.floor(share * total + 0.5);

/** Scientists per discipline for the bars v, the core count and the locks (FUN_0048f9f0 tail + FUN_0048e090). */
export const scientistsFor = (v: number[], core: number, locks: boolean[]): number[] => {
  const s = v.map((x) => Math.floor((x * core) / SUM));
  let left = core - s.reduce((x, y) => x + y, 0);
  // native: +1 at a time to unlocked, non-zero bars; when there are none (all locked) the leftovers go to the non-zero bars anyway,
  // so the four always add up to the core exactly
  const pass = (eligible: (i: number) => boolean) => {
    if (![0, 1, 2, 3].some(eligible)) {
      return;
    }
    for (let k = 0; left > 0; k++) {
      if (eligible(k % 4)) {
        s[k % 4]++;
        left--;
      }
    }
  };
  pass((i) => v[i] !== 0 && !locks[i]);
  pass((i) => v[i] !== 0);
  return s;
};

/** Native bar drag: bar `i` is moved to `want`; locked bars keep their value, the other unlocked bars take the rest in proportion (min 1 each).
 *  The four always sum to exactly 10000: the dragged bar is capped so every other unlocked bar can keep at least 1, the first of them takes
 *  the exact remainder, and when that would drop below 1 the difference comes off the largest other unlocked bars. */
export const dragBar = (v: number[], i: number, want: number, locks: boolean[]): number[] => {
  let avail = SUM;
  for (let j = 0; j < 4; j++) {
    if (j !== i && locks[j]) {
      avail -= v[j];
    }
  }
  const others = [0, 1, 2, 3].filter((j) => j !== i && !locks[j]);
  // every other bar locked: nothing can absorb a change, so the bar holds the rest
  const n = others.length ? Math.max(0, Math.min(Math.round(want), avail - others.length)) : avail;
  const out = v.slice();
  out[i] = n;
  if (!others.length) {
    return out;
  }
  const rest = avail - n;
  const den = avail - v[i];
  const first = others[0];
  let left = rest;
  for (const j of others.slice(1)) {
    out[j] = den > 0 ? Math.max(1, Math.floor((v[j] * rest) / den)) : Math.max(1, Math.floor(rest / others.length));
    left -= out[j];
  }
  out[first] = left;
  while (out[first] < 1) {
    // the minimums used more than the rest: take from the largest other unlocked bar
    let big = -1;
    for (const j of others) {
      if (j !== first && out[j] > 1 && (big < 0 || out[j] > out[big])) {
        big = j;
      }
    }
    if (big < 0) {
      break;
    }
    out[big]--;
    out[first]++;
  }
  return out;
};

/** The quota every open applied tech starts with, at the start of the game and when it opens; the bars show it as an equal share. */
export const DEFAULT_WEIGHT = 500;

/** Applied-tech quota bars: the shares of the open applied techs always sum to 1. `w` = the weights before the drag (in `ids` order), `open[k]` = the
 *  tech takes part (a closed or muted tech keeps its weight and takes no share). Tech `i` goes to `share` (0..1), the other open techs keep their
 *  proportions and share the rest (equal shares when they were all 0). Weights come out as integers summing to exactly DEFAULT_WEIGHT per open tech, so equal shares are DEFAULT_WEIGHT each, the same as at the start.
 *  The native production (spreadTechScientists: floor(w * pool / sum w)) only uses the ratios, so it is unchanged. */
export const dragWeights = (w: number[], open: boolean[], i: number, share: number): number[] => {
  const others = w.map((_, k) => k).filter((k) => k !== i && open[k]);
  const out = w.slice();
  const total = DEFAULT_WEIGHT * (others.length + 1);
  const n = others.length ? Math.max(0, Math.min(total, Math.round(share * total))) : total;
  out[i] = n;
  if (!others.length) {
    return out;
  }
  const rest = total - n,
    den = others.reduce((a, k) => a + w[k], 0);
  let left = rest;
  for (const k of others) {
    out[k] = den > 0 ? Math.floor((w[k] * rest) / den) : Math.floor(rest / others.length);
    left -= out[k];
  }
  const big = others.reduce((b, k) => (out[k] > out[b] ? k : b), others[0]); // the rounding remainder goes to the largest other
  out[big] += left;
  return out;
};

/** Writes the bars' derived scientists into the research view. */
export const applyBars = (r: ResearchView, v: number[], total: number): void => {
  r.disciplineShares = v.map((x) => x / SUM);
  const s = scientistsFor(v, coreScientists(r.share, total), r.locks);
  DISCIPLINES.forEach((d, i) => {
    r.disciplines[d].scientists = s[i];
    if (r.techs[d]) {
      r.techs[d].scientists = s[i];
    }
  }); // the root tech rows carry the same count (+0x90[slot])
};

/**
 * Scientists per applied tech (native +0x90[slot], set by 0048b310): the scientists outside the core sciences are shared among the
 * open techs that are funded (weight > 0) by weight, floor(w * rest / sum w). Returns what is left over (it goes to the first discipline).
 * Derived from weight / open / the totals, so it is safe to call after any change.
 */
export const spreadTechScientists = (r: ResearchView): number => {
  const core = DISCIPLINES.reduce((n, d) => n + r.disciplines[d].scientists, 0);
  const pool = Math.max(0, (r.scientistsTotal ?? 0) - core);
  const funded = Object.entries(r.techs).filter(([id, t]) => t.open && t.weight > 0 && isApplied(id));
  const wsum = funded.reduce((n, [, t]) => n + t.weight, 0);
  let left = pool;
  for (const [id, t] of Object.entries(r.techs)) {
    if (!(DISCIPLINES as readonly string[]).includes(id)) {
      t.scientists = 0; // result techs included: they never get any
    }
  }
  if (wsum > 0) {
    for (const [, t] of funded) {
      t.scientists = Math.floor((t.weight * pool) / wsum);
      left -= t.scientists;
    }
  }
  return left;
};

/**
 * The totals of the native Tech windows. Core window (0048eb50): scientists = window +200 = core scientists (0048f9f0), knowledge = sum of the
 * four disciplines' +0xb4 points. Applied window (render 0x0a6c): `others` = max(0, total - core), the scientists outside the core sciences.
 */
export const researchTotals = (r: ResearchView): { scientists: number; points: number; others: number } => {
  const scientists = DISCIPLINES.reduce((n, d) => n + r.disciplines[d].scientists, 0);
  return {
    scientists,
    points: DISCIPLINES.reduce((n, d) => n + r.disciplines[d].points, 0),
    others: Math.max(0, (r.scientistsTotal ?? 0) - scientists),
  };
};

/** Cap of a research value (native RESEARCH_MAX in 0048a0f0 research_grow). */
export const RESEARCH_MAX = 0x10ffffff;

/** The tech tree of TECH.ALL: [id, [[parent, requiredPoints], ...]] in file order. */
export type TechTree = { techs: [string, [string, number][]][] };
/** A tech of public/json/TECH.json (the fields the engine reads). */
export type TechJson = { id: string; category?: string; parents: { id: string; points: number }[] };
/** The tech tree, filled from TECH.json by setEngineData (engine/data.ts). */
export const TECH_TREE: TechTree = { techs: [] };
/** The applied techs of TECH.json (category "applied", native kind +0x10 == 0): the only techs 0048b310 gives scientists to. */
const APPLIED = new Set<string>();
export const setTechTree = (techs: readonly TechJson[]): void => {
  TECH_TREE.techs = techs.map((t) => [t.id, t.parents.map((p) => [p.id, p.points])]);
  APPLIED.clear();
  techs.filter((t) => t.category === "applied").forEach((t) => APPLIED.add(t.id));
};
/** Whether a tech is an applied science (takes a quota and a share of the scientists outside the core); the result techs (ships, equipment)
 *  open with the tree but are never funded. Without a loaded tree every non-core tech counts as applied. */
export const isApplied = (id: string): boolean =>
  id === TEMPORAL || (APPLIED.size ? APPLIED.has(id) : !(DISCIPLINES as readonly string[]).includes(id));

export const TEMPORAL = "TEMPORAL_ENGINEERING";
export const temporalDiscovery = (race: string) => `${race} discovered Temporal Engineering.`;
export const GATE_COST = 266_000;

/** A locked tech can still be waiting on other fields after this field has met its requirement. */
export function neededSciences(r: ResearchView, tree: TechTree): Set<string> {
  const needed = new Set<string>();
  if (r.techs[TEMPORAL]?.open && r.techs[TEMPORAL].points < GATE_COST) {
    needed.add(TEMPORAL);
  }
  for (const [id, parents] of tree.techs) {
    if (r.techs[id]?.open) {
      continue;
    }
    for (const [parent, required] of parents) {
      if ((r.techs[parent]?.points ?? 0) < required) {
        needed.add(parent);
      }
    }
  }
  return needed;
}

export function stopFinishedResearch(r: ResearchView, tree: TechTree): void {
  if (!tree.techs.length) {
    return;
  }
  const needed = neededSciences(r, tree);
  let released = false;
  const remaining = [];
  for (const [id, t] of Object.entries(r.techs)) {
    if (!t.open || !isApplied(id)) {
      continue;
    }
    if (needed.has(id)) {
      if (id !== TEMPORAL) {
        remaining.push(t);
      }
    } else {
      released ||= t.weight > 0;
      t.weight = 0;
      t.scientists = 0;
    }
  }
  // Also recover saves where the last funded field already finished.
  const unallocated = remaining.length > 0 && remaining.every((t) => t.weight === 0);
  if (unallocated) {
    for (const t of remaining) {
      t.weight = DEFAULT_WEIGHT;
    }
  }
  if (released || unallocated) {
    spreadTechScientists(r);
  }
}

/**
 * What a tech still needs (the hover popup of the native Tech screen: "progress is needed in these areas"): the parents whose
 * current points are below the requirement, with the REMAINING points = required - current, in file order. Met parents are not listed.
 * (Decision of rt-boss: the popup number is remaining points; change it here if a native check shows otherwise.)
 */
export const missingNeeds = (r: ResearchView, tree: TechTree, id: string): { parent: string; remaining: number }[] => {
  const ps = tree.techs.find(([t]) => t === id)?.[1] ?? [];
  const out: { parent: string; remaining: number }[] = [];
  for (const [parent, req] of ps) {
    const have = r.techs[parent]?.points ?? 0;
    if (have < req) {
      out.push({ parent, remaining: req - have });
    }
  }
  return out;
};

/**
 * Native FUN_0048a150 (notify_technology_unlocked), one empire: a tech that is not available becomes available when the research value
 * (+0xb4) of every parent has reached the points it asks for. Returns the ids that opened, in file order.
 * Native also raises the "TECHNOLOGY AVAILABLE" message, sets the 7-run pause (DAT_0058534c; not ported, see RESEARCH_RAMP_RUNS) and fills the
 * per-kind lists the UI reads; the engine reports the first as an effect and keeps `open`.
 */
export function unlockTechs(r: ResearchView, tree: TechTree): string[] {
  const opened: string[] = [];
  for (const [id, parents] of tree.techs) {
    const t = r.techs[id];
    if (!t || t.open) {
      continue;
    }
    if (parents.every(([p, req]) => (r.techs[p]?.points ?? 0) >= req)) {
      t.open = true;
      if (t.weight <= 0 && isApplied(id)) {
        t.weight = DEFAULT_WEIGHT; // a newly opened tech starts funded, not at 0
      }
      if (isApplied(id)) {
        t.ramp = RESEARCH_RAMP_RUNS; // not native: the new tech ramps up (monthlyResearch)
      }
      opened.push(id);
    }
  }
  stopFinishedResearch(r, tree);
  return opened;
}

/** Not native (2026-12-21, replaces the native pause DAT_0058534c, which stopped all research of the empire for 6 runs after every unlock and,
 *  with many scientists, held research still most of the time): a tech that opened grows at 1/7, 2/7 ... 6/7 of its scientists over its first
 *  RESEARCH_RAMP_RUNS research runs, then at full speed. Only the new tech ramps up; every other tech keeps growing. */
export const RESEARCH_RAMP_RUNS = 6;

/** The share (0..1] of its scientists a tech turns into points this run; `left` = its ramp runs still to go (TechState.ramp, absent = done). */
export const rampFactor = (left: number | undefined): number =>
  left && left > 0 ? (RESEARCH_RAMP_RUNS + 1 - Math.min(left, RESEARCH_RAMP_RUNS)) / (RESEARCH_RAMP_RUNS + 1) : 1;

/** Not native: an empire's scientists up to this many research at full efficiency; above it every scientist adds less (RESEARCH_EXPONENT). */
export const RESEARCH_SOFT_CAP = 500;
/** Not native: above the soft cap the empire's research output grows as total^RESEARCH_EXPONENT (2x the scientists: 2^0.6 = 1.5x the output). */
export const RESEARCH_EXPONENT = 0.6;

/** The research efficiency of an empire with `total` scientists (1 up to RESEARCH_SOFT_CAP, then (cap / total)^(1 - exponent)), times `rate`
 *  (the AI difficulty's research rate, 1 for the player). Every tech's growth is floor(scientists * efficiency * ramp). */
export const researchEfficiency = (total: number, rate = 1): number => {
  const factor = total > RESEARCH_SOFT_CAP ? (RESEARCH_SOFT_CAP / total) ** (1 - RESEARCH_EXPONENT) : 1;
  return rate * factor;
};

/** The points `scientists` add in one run at `efficiency` with `rampLeft` ramp runs to go. Exact (no rounding) at efficiency 1 and no ramp. */
export const researchGain = (scientists: number, efficiency: number, rampLeft?: number): number => {
  const f = efficiency * rampFactor(rampLeft);
  return f === 1 ? scientists : Math.floor(scientists * f + 1e-9);
};

/**
 * One research run (every RESEARCH_RUN_TICKS ticks; the name is historical) (the part of the native monthly step that the web data can express).
 * Native: the player's four core bars come from the player's own sliders (0048f9f0, see applyBars), not from FUN_0048b310: that
 * function (with its rand() wobble, ported as ai/science.ts spreadScientists) runs only for AI races. 0048bb80 skips the player
 * (`race != DAT_005a9bec`), 0048bea0 calls 0048f9f0 for the player instead, and the only player call of 0048b310 is a debug case of
 * 004a79f0. So the player's research has no wobble. 0048a0f0 research_grow adds the per-month progress to the value, capped at 0x10ffffff.
 *  - core disciplines: progress = the discipline's scientists (the bars already sum to core);
 *  - the rest (total - core) is shared among the open, funded techs in proportion to their weight (floor(w * rest / sum w));
 *    what is left over, or everything when no tech is funded, goes to the first discipline (native: DAT_005868d4's progress);
 *  - with a tree, unlockTechs follows (0048a150).
 * Not native: the progress is researchGain (the empire's efficiency above the soft cap, the ramp of a new tech), and there is no pause after an unlock.
 */
export function monthlyResearch(r: ResearchView, tree?: TechTree): string[] {
  if (tree) {
    stopFinishedResearch(r, tree);
  }
  delete r.pause; // a save of the native pause rule: the pause is gone
  const total = r.scientistsTotal ?? 0;
  const eff = researchEfficiency(total);
  const core = DISCIPLINES.reduce((n, d) => n + r.disciplines[d].scientists, 0);
  let rest = Math.max(0, total - core);
  const grow = (v: number, add: number) => Math.min(RESEARCH_MAX, v + add);
  const funded = Object.entries(r.techs)
    .filter(([id, t]) => t.open && t.weight > 0 && isApplied(id))
    .map(([, t]) => t);
  const wsum = funded.reduce((n, t) => n + t.weight, 0);
  if (wsum > 0 && rest > 0) {
    const pool = rest;
    for (const t of funded) {
      const add = Math.floor((t.weight * pool) / wsum);
      t.points = grow(t.points, researchGain(add, eff, t.ramp));
      rest -= add;
    }
  }
  DISCIPLINES.forEach((d, i) => {
    const s = r.disciplines[d].scientists + (i === 0 ? rest : 0); // the leftovers research the first discipline
    r.disciplines[d].points = grow(r.disciplines[d].points, researchGain(s, eff));
  });
  for (const t of Object.values(r.techs)) {
    if (t.ramp) {
      t.ramp = t.ramp - 1 || undefined;
    }
  }
  for (const d of DISCIPLINES) {
    if (r.techs[d]) {
      r.techs[d].points = r.disciplines[d].points;
    }
  } // the root tech rows mirror the discipline
  return tree ? unlockTechs(r, tree) : []; // 0048a150 right after research_grow; returns the techs that became available
}

/** Native 0048bf50 runs on every 0x30th tick (a tick is 3 days), not once a month. */
export const RESEARCH_RUN_TICKS = 0x30;

/** Not native: a galaxy of this many stars (8 races x 20 colonies, ~160 planets) researches at the native speed. */
export const RESEARCH_BASE_STARS = 80;

/** Not native: the research speed of a scenario, 1 up to RESEARCH_BASE_STARS stars, then RESEARCH_BASE_STARS / stars (160 stars: 1/2, 320: 1/4). */
export const researchSpeed = (stars: number): number => (stars > RESEARCH_BASE_STARS ? RESEARCH_BASE_STARS / stars : 1);

/** Whether the research run of this tick (tick % RESEARCH_RUN_TICKS == 0) goes ahead at `speed` (0..1]: run k goes ahead when
 *  floor(k * speed) grows, so `speed` of the native runs happen, spread evenly (1/2: every second run). Grow, unlock and the pause
 *  after an unlock all count these runs, so the whole research clock slows down by `speed`. */
export const researchRunsAt = (tick: number, speed = 1): boolean => {
  if (tick % RESEARCH_RUN_TICKS !== 0) {
    return false;
  }
  if (speed >= 1) {
    return true;
  }
  const k = tick / RESEARCH_RUN_TICKS;
  return Math.floor(k * speed + 1e-9) > Math.floor((k - 1) * speed + 1e-9);
};

/** Journal line for a tech that became available (native 0048a150, kind 0, the player only). The native text names the tech with its game-data name; the engine only has the id, so it is the argument and the UI translates it. */
export function announceResearch(g: Galaxy, techId: string): void {
  logMessage(g, MESSAGE_KIND.research, null, `New research area opened: ${techId}`, [techId]);
}
