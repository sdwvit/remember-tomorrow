import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { kingEconomy } from "../../../../tools/native-save/fixtures/king/kingEconomy";
import { near } from "../../../../src/game/engine/economy/approx";
import { economyBase } from "../../../../src/game/engine/economy/economyBase";
import { buildScenarioEconomy } from "../../../../src/game/engine/economy/scenarioEconomy";
import { loadPlanet } from "../../../../src/game/engine/economy/state";

const scn = parseScenarioFull(new Uint8Array(readFileSync(new URL("../../../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url))));

it("constructs KING's native start economy from the scenario file alone", () => {
  const built = buildScenarioEconomy(scn, economyBase, undefined, 1)!;
  expect(built.planets).toHaveLength(kingEconomy.planets.length);
  expect(built.rngDraws).toBe(kingEconomy.rngDraws);
  expect(built.localEmpire).toBe(kingEconomy.localEmpire);
  const native = new Map(kingEconomy.planets.map((p) => [`${p.star}:${p.slot}`, p]));
  for (const p of built.planets) {
    const n = native.get(`${p.star}:${p.slot}`)!;
    expect(p.index, `planet ${p.star}:${p.slot} index`).toBe(n.index);
    const [a, b] = [loadPlanet(p), loadPlanet(n)];
    for (let o = 0; o < 0xb8; o += 4) {
      if (o === 4 || o === 0x58 || o === 0x78) {
        continue; // pointers: name, queue head, star
      }
      expect(near(a.slots[o >> 2], b.slots[o >> 2]), `planet ${p.star}:${p.slot} +0x${o.toString(16)}`).toBe(true);
    }
    expect(p.items, `planet ${p.star}:${p.slot} queue`).toEqual(n.items);
  }
});

it("is a function of the seed: the same seed rebuilds the same economy, another seed changes the neutral planets", () => {
  const a = buildScenarioEconomy(scn, economyBase, undefined, 1)!;
  expect(buildScenarioEconomy(scn, economyBase, undefined, 1)).toEqual(a);
  expect(buildScenarioEconomy(scn, economyBase, undefined, 2)!.planets).not.toEqual(a.planets);
});
