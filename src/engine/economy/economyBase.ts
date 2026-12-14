// What every start economy shares, whatever the scenario: the item tables, planner constants, planet type records, research state and
// the rng plan. Captured once from the original game; the planets are not part of it (scenarioEconomy.ts constructs them from the file).
import baseJson from "../data/economy_base.json";
import type { EconSnapshot } from "./state";

export type EconomyBase = Omit<EconSnapshot, "localEmpire" | "planets" | "scenarioSha256" | "rngDraws">;
export const economyBase = baseJson as unknown as EconomyBase;
