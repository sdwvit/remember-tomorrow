import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import { repairShips } from "../../../../src/game/engine/economy/repairs";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

function setup() {
  const g = buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
  const planet = new EconPlanet({ empire: 6, items: [{ type: 1, costs: [{ kind: 8, amt: 10 }] }] });
  planet.star = g.stars[0];
  g.planets = [planet];
  const design = makeShipDesign({ health: 100, productionCost: 1000 });
  const escort = makeShipGroup(design, { owner: 6, count: 98 });
  const ship = makeShipGroup(design, { owner: 6, count: 50, children: [escort] });
  const second = makeShipGroup(design, { owner: 6, count: 40 });
  createFleet(g, [ship], planet.star);
  createFleet(g, [second], planet.star);
  g.races[6].partners[6] = 3;
  return { g, planet, ship, escort, second };
}

it("shares the colony budget across fleets, repairing escorts before their carrier", () => {
  const { g, ship, escort, second } = setup();
  repairShips(g);
  expect([escort.count, ship.count, second.count]).toEqual([100, 53, 40]);
  ship.count = 99;
  repairShips(g);
  expect([ship.count, second.count]).toEqual([100, 44]);
});

it("requires level 3 with the colony owner and positive planned production", () => {
  const { g, planet, escort } = setup();
  planet.empire = 2;
  g.races[6].partners[2] = 2;
  repairShips(g);
  expect(escort.count).toBe(98);
  g.races[6].partners[2] = 3;
  planet.items = [];
  repairShips(g);
  expect(escort.count).toBe(98);
  planet.items = [{ type: 1, costs: [{ kind: 8, amt: 3 }] }];
  repairShips(g);
  expect(escort.count).toBe(99);
});
