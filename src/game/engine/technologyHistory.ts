import type { Galaxy } from "./ai/model";

export function recordTechnology(g: Galaxy, race: number, id: string) {
  const series = g.empireHistory?.[race];
  if (series && !series.end) {
    (series.pendingTechnologies ??= []).push(id);
  }
}
