// The four numbers of the economy screen (Workers, Population, Production, Research) and their growth per year, from the monthly colony tick
// (tickOutput.ts, native 00425730). All numbers are the planet's state right after the last tick.
import { ftol, PER_EMPIRE, PER_LI, type EconPlanet, type TickOutTables } from "./tickOutput";

/** The economy tick runs once a month (game ticks that are multiples of 10, 12 months a year). */
export const MONTHS_PER_YEAR = 12;
/** Population stops growing at this size whatever the housing (00425730: `20000 > pop`). */
export const POPULATION_HARD_CAP = 20000;
/** The growth cap of a planet is never below this (00425730: `sum5 < 2000 -> 2000`). */
export const POPULATION_CAP_MIN = 2000;

export type PlanetStats = {
  /** +0x50: the free workers (population added by growth and spent by worker-hungry kind-6 costs); the native screen prints it as an integer. */
  workers: number;
  workersPerYear: number;
  /** +0x5c: the population. */
  population: number;
  populationPerYear: number;
  /** +0x54: the production units per month (cleared and re-summed from the paid items' kind-8 costs x production modifier +0xac in each tick). */
  production: number;
  /** +0x60: the science points per month the planet produces (laboratory specialists x science modifier +0xb0, truncated). */
  science: number;
  /** The empire-wide research its joint-research agreements add (scientificExchange.ts partnerBonus); 0 without one. Not part of `science`. */
  partnerScience: number;
};

/**
 * Population added by one monthly tick (00425730): (population / 600) * growth modifier +0xb4, at least 1, only while the population is below both the
 * hard cap 20000 and the planet's cap. The cap of the local empire is the sum of the kind-5 costs of the paid queue items (the housing they give), at
 * least 2000; other empires use ftol(planet +0x98 * scale + 500). The same amount is added to the workers (+0x50) and to the population (+0x5c).
 * Starvation (food deficit +0x64, tickFoodBalance) takes people away on top of this; it is not part of the growth rate.
 */
export function monthlyGrowth(t: TickOutTables, p: EconPlanet, localEmpire: number): number {
  const population = p.population;
  const empire = p.empire;
  if (empire >= 9) {
    return 0;
  }
  let housing = 0;
  let left = ftol(population);
  for (const item of p.items) {
    const nodes = item.costs;
    if (nodes === null || nodes.length === 0) {
      continue;
    }
    const price =
      item.type < 0x6f
        ? t.loVal[t.loIdx[item.type + empire * PER_EMPIRE] * PER_LI + item.type]
        : t.hiVal[t.hiIdx[item.type + empire * PER_EMPIRE] * PER_LI + item.type];
    left = ftol(left - price);
    if (left < 0) {
      continue;
    }
    for (const { kind, amt } of nodes) {
      if (kind === 5) {
        housing = ftol(housing + amt);
      }
    }
  }
  if (empire !== localEmpire) {
    housing = ftol(p.housing * t.scale + 500);
  }
  housing = Math.max(housing, POPULATION_CAP_MIN);
  if (!(housing > population && POPULATION_HARD_CAP > population)) {
    return 0;
  }
  const growth = (population / 600) * p.popMod;
  return growth <= 0 ? 1 : growth;
}

export function planetStats(t: TickOutTables, p: EconPlanet, localEmpire: number, partnerScience = 0): PlanetStats {
  const yearly = monthlyGrowth(t, p, localEmpire) * MONTHS_PER_YEAR;
  return {
    workers: Math.trunc(p.freeStock),
    workersPerYear: yearly,
    population: Math.trunc(p.population),
    populationPerYear: yearly,
    production: Math.trunc(p.production),
    science: Math.trunc(p.research),
    partnerScience,
  };
}
