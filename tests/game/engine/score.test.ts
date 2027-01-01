import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createEngine, restoreEngine } from "../../../src/game/engine";
import { empireScores, sustainableAttack } from "../../../src/game/engine/score";
import { installScriptData } from "../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../src/game/engine/ai/vm/scriptFile";
import { makeShipDesign } from "../../helpers/ships";

function game() {
  installScriptData({ text: readScriptText() });
  return createEngine({
    scenario: new Uint8Array(readFileSync("public/json/scenarios/TheKingOnAHill.scn.json")),
    seed: 5,
    ai: true,
    newGameTick: true,
  });
}

it("maximizes sustainable attack across hulls and respects every budget", () => {
  // One fighter and one heavy ship exhaust food and resource 4 together.
  const ships = [makeShipDesign({ shipClass: 1, attack: 3.2 }), makeShipDesign({ shipClass: 2, attack: 2 })];
  const budget = [10, 10, 10, 10, 1, 52];
  expect(sustainableAttack(budget, ships)).toBeCloseTo(3);
  expect(
    sustainableAttack(
      budget.map((x) => 2 * x),
      ships,
    ),
  ).toBeCloseTo(6);
  expect(sustainableAttack([0, ...budget.slice(1)], ships)).toBe(0);
  expect(sustainableAttack(budget, [])).toBe(0);
});

it("keeps the scenario scale through elimination and loading, and ranks by the floored sum", () => {
  const e = game();
  const g = e.debugGalaxy!()!;
  const reference = structuredClone(g.scoreReference!);
  expect(Object.values(reference).every((v) => v > 0)).toBe(true);
  const planet = g.planets.find((p) => p.owner === g.player)!;
  const initial = empireScores(g)[g.player];
  planet.production += reference.production;
  expect(empireScores(g)[g.player].economy - initial.economy).toBeCloseTo(250);
  g.races.find((r, i) => r.present && i !== g.player)!.present = false;
  const rows = e.snapshot().raceScores!;
  expect(rows[0].score!.total).toBeGreaterThanOrEqual(250);
  for (const [i, row] of rows.entries()) {
    const { economy, military, technology, society, total } = row.score!;
    expect(total).toBe(Math.floor(economy + military + technology + society));
    if (i) {
      expect(total).toBeLessThanOrEqual(rows[i - 1].score!.total);
    }
  }
  const loaded = restoreEngine(e.save());
  expect(loaded.debugGalaxy!()!.scoreReference).toEqual(reference);
  expect(loaded.snapshot().raceScores).toEqual(rows);
});

it("credits player discoveries from the player research record and AI discoveries from science", () => {
  const g = game().debugGalaxy!()!;
  const ai = g.races.findIndex((r, i) => r.present && i !== g.player);
  for (const t of g.science.techs) {
    t.open[ai] = true;
    t.open[g.player] = false;
    const item = g.playerResearch!.techs[t.id];
    if (item) {
      item.open = true;
    }
  }
  const scores = empireScores(g);
  expect(scores[ai].technology).toBe(250);
  expect(scores[g.player].technology).toBe(250);
});
