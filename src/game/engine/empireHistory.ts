import type { EngineCtx } from "./context";
import { fleetStrength } from "./ai/strength";

// An end marker retains the last sampled values before absorption or defeat.
export type EmpireSeries = {
  samples: [turn: number, population: number, fleet: number][];
  end?: "Merged" | "Eliminated";
};

export function recordEmpires({ galaxy: g, tick: turn, header, gameOver }: EngineCtx) {
  const sample = !g.empireHistory || !!gameOver || (turn - (header.time?.[0] ?? 0)) % 120 === 0;
  const history: EmpireSeries[] = (g.empireHistory ??= g.races.map(() => ({ samples: [] })));
  history.forEach((series, race) => {
    if (series.end) {
      return;
    }
    const last = series.samples.at(-1);
    if (!g.races[race].present || !g.stars.some((star) => star.presence.has(race))) {
      series.end =
        g.mergers?.some((h) => h.absorbed.includes(race)) || g.mergedRaces?.includes(race) ? "Merged" : "Eliminated";
      if (last) {
        series.samples.push([turn, last[1], last[2]]);
      }
    }
  });
  if (!sample) {
    return;
  }
  const population = g.races.map(() => 0);
  const fleet = g.races.map(() => 0);
  for (const p of g.planets) {
    if (g.races[p.owner]) {
      population[p.owner] += Math.trunc(p.population);
    }
  }
  for (const f of g.fleets) {
    if (g.races[f.owner]) {
      fleet[f.owner] += Math.trunc(fleetStrength(f, false).attack * 100);
    }
  }
  history.forEach((series, race) => {
    if (!series.end) {
      series.samples.push([turn, population[race], fleet[race]]);
    }
  });
}
