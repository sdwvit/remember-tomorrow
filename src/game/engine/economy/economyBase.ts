// What every start economy shares, whatever the scenario: the item tables, planner constants, planet type records, research state and
// the rng plan. Captured once from the original game; the planets are not part of it (scenarioEconomy.ts constructs them from the file).
// Data: public/json/economy/base.json, filled in by setEngineData (engine/data.ts).
import type { EconSnapshot } from "./state";

export type EconomyBase = Omit<EconSnapshot, "localEmpire" | "planets" | "scenarioSha256" | "rngDraws">;
export const economyBase = {} as EconomyBase;
export const setEconomyBase = (json: unknown): void => {
  Object.assign(economyBase, json);
};
