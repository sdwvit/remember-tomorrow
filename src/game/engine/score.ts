import type { EngineCtx } from "./context";
import type { Galaxy, ShipDesign } from "./ai/model";
import { BODY_TABLE } from "./ai/bodyTable";
import { designFromDraft, STOCK_DRAFTS } from "./ai/playerdesign";
import { fleetStrength, shipStrength } from "./ai/strength";
import { shipMonthlyUpkeep } from "./economy/fleetUpkeep";
import { KIND } from "./economy/planetGen";
import { POPULATION_CAP_MIN, POPULATION_HARD_CAP } from "./economy/planetStats";
import { PER_EMPIRE, PER_LI } from "./economy/tickOutput";

export type ScoreReference = {
  production: number;
  attack: number;
  research: number;
  population: number;
  colonies: number;
};
export type EmpireScore = { economy: number; military: number; technology: number; society: number; total: number };

// Maximize attack subject to all six monthly budgets simultaneously. Fractional
// hulls keep the reference continuous even for very small galaxies. Each slack
// column starts as the unused stock of one resource (primal simplex).
export function sustainableAttack(budget: number[], designs: ShipDesign[]): number {
  const ships = designs
    .map((d) => ({ attack: shipStrength(d).attack, cost: shipMonthlyUpkeep(d) }))
    .filter((s) => s.attack > 0);
  if (!ships.length || budget.some((v) => v <= 0)) {
    return 0;
  }
  const basis = budget.map((_, k) => ships.length + k);
  const rows = budget.map((limit, k) => [
    ...ships.map((s) => s.cost[k]),
    ...budget.map((_, j) => Number(j === k)),
    limit,
  ]);
  const objective = [...ships.map((s) => -s.attack), ...budget.map(() => 0), 0];
  const last = objective.length - 1;
  const seen = new Set<string>();
  while (!seen.has(basis.join())) {
    seen.add(basis.join());
    const col = objective.findIndex((v, i) => i < last && v < -Number.EPSILON);
    if (col < 0) {
      break;
    }
    let out = -1;
    for (const [i, row] of rows.entries()) {
      if (row[col] <= Number.EPSILON) {
        continue;
      }
      const ratio = row[last] / row[col];
      const best = out < 0 ? Infinity : rows[out][last] / rows[out][col];
      if (ratio < best || (ratio === best && basis[i] < basis[out])) {
        out = i;
      }
    }
    if (out < 0) {
      break;
    }
    basis[out] = col;
    const pivot = rows[out];
    const divisor = pivot[col];
    for (let j = 0; j <= last; j++) {
      pivot[j] /= divisor;
    }
    for (const row of [...rows, objective]) {
      if (row === pivot) {
        continue;
      }
      const factor = row[col];
      for (let j = 0; j <= last; j++) {
        row[j] -= factor * pivot[j];
      }
    }
  }
  return objective[last];
}

const costOf = (tech: Galaxy["science"]["techs"][number]) => tech.needs.reduce((sum, n) => sum + n.required, 0);

// Stored with the galaxy. Old saves initialize once from their first loaded state.
export function scoreReference({ galaxy: g, plannerData }: EngineCtx): ScoreReference {
  const races = g.races.flatMap((r, i) => (r.present ? [i] : []));
  const n = races.length || 1;
  const ref = {
    production: 0,
    attack: 0,
    population: 0,
    colonies: g.planets.length / n,
    research: g.science.techs.reduce((sum, t) => sum + costOf(t), 0),
  };
  if (!plannerData || !races.length) {
    return ref;
  }
  const { loIdx, loVal, itemAmt } = plannerData.tables;
  const budget = Array<number>(6).fill(0);
  // Average the starting building tiers across empires. For fleet support,
  // staff resource buildings first and deduct food for the necessary population.
  for (const race of races) {
    const buildings = Object.entries(KIND).flatMap(([key, kind]) => {
      if (kind < 0 || kind > 8) {
        return [];
      }
      const type = Number(key);
      const tier = loIdx[race * PER_EMPIRE + type];
      return [{ type, kind, yield: itemAmt[tier * PER_EMPIRE + type], workers: loVal[tier * PER_LI + type] }];
    });
    for (const p of g.planets) {
      const output = Array<number>(6).fill(0);
      let workers = 0,
        production = 0,
        factoryWorkers = 0;
      for (const b of buildings) {
        const count = p.kindCap(b.type);
        if (b.kind === 8) {
          production += count * b.yield * p.prodMod;
          factoryWorkers += count * b.workers;
        } else if (b.kind < 6) {
          output[b.kind] += count * b.yield;
          workers += count * b.workers;
        }
      }
      const population = Math.min(POPULATION_HARD_CAP, Math.max(POPULATION_CAP_MIN, output[5]));
      ref.population += population;
      ref.production += production * (factoryWorkers > population ? population / factoryWorkers : 1);
      const staffed = workers > population ? population / workers : 1;
      output.forEach((value, k) => (budget[k] += value * staffed));
      budget[5] -= Math.max(POPULATION_CAP_MIN, workers * staffed);
    }
  }
  // One division averages the tiers, the other allocates an equal galaxy share.
  ref.population /= n * n;
  ref.production /= n * n;
  // Draft creation allocates design IDs. Keep those allocations out of the game.
  const scratch = { ...g };
  const designs = STOCK_DRAFTS.flatMap((draft) => {
    const race = BODY_TABLE.find((b) => b?.id === draft.bodyId)?.race;
    if (race === undefined || !races.includes(race)) {
      return [];
    }
    const result = designFromDraft(scratch, draft, { race });
    return result.ok ? [result.design] : [];
  });
  ref.attack = sustainableAttack(
    budget.map((v) => v / (n * n)),
    designs,
  );
  return ref;
}

const ratio = (value: number, reference: number) => (reference > 0 ? value / reference : 0);

export function empireScores(g: Galaxy): EmpireScore[] {
  const values = g.races.map(() => ({ production: 0, attack: 0, research: 0, population: 0, colonies: 0 }));
  for (const p of g.planets) {
    const v = values[p.owner];
    if (!v) {
      continue;
    }
    v.colonies++;
    v.population += Math.trunc(p.population);
    v.production += p.production;
  }
  for (const f of g.fleets) {
    if (values[f.owner]) {
      values[f.owner].attack += fleetStrength(f, false).attack;
    }
  }
  return values.map((v, i) => {
    const ref = g.scoreReference;
    if (!ref || !g.races[i].present) {
      return { economy: 0, military: 0, technology: 0, society: 0, total: 0 };
    }
    for (const t of g.science.techs) {
      if (i === g.player && g.playerResearch ? g.playerResearch.techs[t.id]?.open : t.open[i]) {
        v.research += costOf(t);
      }
    }
    const points = 1000 / 4;
    const economy = points * ratio(v.production, ref.production);
    const military = points * ratio(v.attack, ref.attack);
    const technology = points * ratio(v.research, ref.research);
    const society = (points * (ratio(v.population, ref.population) + ratio(v.colonies, ref.colonies))) / 2;
    return { economy, military, technology, society, total: Math.floor(economy + military + technology + society) };
  });
}
