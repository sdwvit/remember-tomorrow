// Web-only changes to a scenario's stars. The scenario file is shared with the native game and never edited; the engine and the
// host both apply the same list, so planet ids and the star map stay in step.
import type { ExtraPlanet } from "../engine/types";
import type { ScnFull } from "./scenarioFull";

/** Append the extras to the stars' planet lists (neutral owner). Unknown stars are skipped. Mutates and returns scn. */
export const applyExtraPlanets = (
  scn: ScnFull,
  extra: readonly ExtraPlanet[] | undefined,
): ScnFull => {
  for (const x of extra ?? [])
    scn.stars
      .find((s) => s.name === x.star)
      ?.planets.push({
        type: x.type ?? "Нормальная",
        n: x.n ?? 2,
        owner: "Ничья",
      });
  return scn;
};
