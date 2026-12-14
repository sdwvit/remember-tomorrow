// What a native save gives the AI that is not fleets or economy: the research state of all empires (science.dat), the AI design table (aistate.dat + designs.dat) and the design id counter.
import type { Galaxy, ShipDesign } from "./model";
import { buildScienceModel } from "./science";
import { danglingDesignIds, installNativeDesigns } from "./nativeDesigns";
import type { EngineInit } from "../types";

/** Fills the galaxy from a loaded native save. Fleets and planets are installed by the engine before. */
export const installNativeAiState = (
  g: Galaxy,
  save: NonNullable<EngineInit["aiSave"]>,
): Map<number, ShipDesign> => {
  g.science = buildScienceModel(save.science);
  save.science.races.forEach((r, race) =>
    r.designGen.forEach((gen, k) => {
      g.designGeneration[race * 11 + k] = gen;
    }),
  ); // DAT_00501328: the name counters of the designs
  const dangling = danglingDesignIds(save.ai, save.designs);
  if (dangling.length > 0)
    console.warn(
      "native save: aistate.dat design ids without a design in designs.dat, slots left empty:",
      dangling,
    );
  const byId = installNativeDesigns(g, save.ai, save.designs);
  g.nextDesignId = Math.max(0, ...byId.keys()) + 1; // DAT_005b4050: the ids of the save are unique, new designs continue after them
  return byId;
};
