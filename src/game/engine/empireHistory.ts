import { empireScores } from "./score";
import type { EngineCtx } from "./context";
import { fleetStrength } from "./ai/strength";

// An end marker retains the last sampled values before absorption or defeat.
export type EmpireSeries = {
  samples: [turn: number, population: number, fleet: number, score?: number][];
  pendingTechnologies?: string[];
  unlocks?: [turn: number, ids: string[]][];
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
        const [, ...values] = last;
        series.samples.push([turn, ...values]);
      }
    }
  });
  if (!sample && !history.some((series) => series.pendingTechnologies)) {
    return;
  }
  const scores = empireScores(g);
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
    const ids = series.pendingTechnologies;
    delete series.pendingTechnologies;
    if (!series.end && (sample || ids)) {
      if (ids) (series.unlocks ??= []).push([turn, ids]);
      series.samples.push([turn, population[race], fleet[race], scores[race].total]);
    }
  });
}
