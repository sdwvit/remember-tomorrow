// How long the planets of an empire need to build things: the numbers the AI's design creator and the carrier-fighter planner ask the economy for.
import type { EconPlanet } from "./tickOutput";
import { ftol, integrationRate } from "./tickOutput";

/** What kind of cost line counts as production output. */
const PRODUCTION_COST_KIND = 8;

/** Production the planet's queued items add up to per tick (native 004237c0: the kind-8 cost lines of all queued items). */
export const plannedProduction = (planet: EconPlanet): number => {
  let total = 0;
  for (const item of planet.items) {
    for (const cost of item.costs ?? []) {
      if (cost.kind === PRODUCTION_COST_KIND) {
        total += cost.amt;
      }
    }
  }
  return total * integrationRate(planet, PRODUCTION_COST_KIND);
};

/** Production still unpaid on the planet's queued ship items (native 00423770: the kind-8 lines of the sub-lists, truncated to an integer after every addition). */
export const unpaidProduction = (planet: EconPlanet): number => {
  let total = 0;
  for (const item of planet.items) {
    for (const line of item.sub ?? []) {
      if (line.kind === PRODUCTION_COST_KIND) {
        total = ftol(total + line.amt);
      }
    }
  }
  return total;
};

/** Shortest and longest time the planets of `race` need to produce `units` (native 00431620; `withBacklog` adds the unpaid production of the planet).
 *  A planet with no production needs the sentinel 30000 ticks; with no planets the range stays at units * 1000 .. 0 as natively. */
export const buildTimeRange = (
  planets: readonly EconPlanet[],
  units: number,
  race: number,
  withBacklog = false,
): { min: number; max: number } => {
  let min = units * 1000,
    max = 0;
  for (const planet of planets) {
    if (planet.owner !== race) {
      continue;
    }
    const perTick = ftol(plannedProduction(planet));
    const time = perTick < 1 ? 30000 : ftol(units / perTick) + (withBacklog ? unpaidProduction(planet) : 0);
    if (time > max) {
      max = time;
    }
    if (time < min) {
      min = time;
    }
  }
  return { min, max };
};

/** Ticks until `count` carrier-hangar ships of the given capacity are built at `star` by the planets of `race` there (native 004316f0): the work is handed one ship at a time to the planet
 *  that is free first. -1 when the count is below 1 or no planet of the race at the star produces anything. At most the first four planets of the star are looked at (the native window). */
export const fighterBuildTime = (
  planets: readonly EconPlanet[],
  race: number,
  star: EconPlanet["star"],
  capacity: number,
  count: number,
): number => {
  if (count < 1) {
    return -1;
  }
  const first = Math.max(
    0,
    planets.findIndex((p) => p.star === star),
  );
  const backlog: number[] = [],
    output: number[] = [];
  for (const planet of planets.slice(first, first + 4)) {
    if (planet.owner !== race || planet.star !== star) {
      continue;
    }
    const perTick = ftol(plannedProduction(planet));
    output.push(perTick);
    backlog.push(unpaidProduction(planet));
    if (perTick <= 0) {
      output.pop();
      backlog.pop();
    }
  }
  if (output.length === 0) {
    return -1;
  }
  let elapsed = 0,
    last = 0;
  for (let n = 0; n < count; n++) {
    last = backlog.indexOf(Math.min(...backlog));
    const wait = backlog[last];
    elapsed += wait;
    for (let i = 0; i < backlog.length; i++) {
      backlog[i] -= wait;
    }
    backlog[last] += Math.max(1, Math.trunc(capacity / output[last]));
  }
  return backlog[last] + elapsed;
};
