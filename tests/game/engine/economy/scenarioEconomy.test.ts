import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { economyBase } from "../../../../src/game/engine/economy/economyBase";
import { buildScenarioEconomy } from "../../../../src/game/engine/economy/scenarioEconomy";

const scn = parseScenarioFull(new Uint8Array(readFileSync(new URL("../../../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url))));

it("is a function of the seed: the same seed rebuilds the same economy, another seed changes the neutral planets", () => {
  const a = buildScenarioEconomy(scn, economyBase, undefined, 1)!;
  expect(buildScenarioEconomy(scn, economyBase, undefined, 1)).toEqual(a);
  expect(buildScenarioEconomy(scn, economyBase, undefined, 2)!.planets).not.toEqual(a.planets);
});
