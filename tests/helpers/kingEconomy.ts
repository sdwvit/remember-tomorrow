import { readFileSync } from "node:fs";
import { economyBase } from "../../src/game/engine/economy/economyBase";
import { buildScenarioEconomy } from "../../src/game/engine/economy/scenarioEconomy";
import { parseScenarioFull } from "../../src/game/scenarios/scenarioFull";

const scenario = parseScenarioFull(readFileSync(new URL("../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url)));
export const kingEconomy = buildScenarioEconomy(scenario, economyBase, undefined, 1)!;
