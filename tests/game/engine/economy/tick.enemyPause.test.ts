import { expect, it } from "vitest";
import { loadPlanet, loadTables, type EconSnapshot } from "../../../../src/game/engine/economy/state";
import { kingEconomy } from "../../../../tools/native-save/fixtures/king/kingEconomy";
import { tickEconomy } from "../../../../src/game/engine/economy/tick";
import { PROJECT_ORDER_TYPE, SHIP_ORDER_TYPE } from "../../../../src/game/engine/economy/itemTypes";
import { planetQueue } from "../../../../src/game/engine/economy/projects";
import { queueText } from "../../../../src/i18n/queueText";
import type { Item } from "../../../../src/game/engine/economy/tickOutput";

// Not native: a player's ship order waits unpaid while an enemy fleet sits at the star; the building behind it is paid instead.
const econ = kingEconomy as EconSnapshot & { planets: { index: number }[] };

const run = (enemy: boolean) => {
  const t = loadTables(econ);
  const planets = [...econ.planets].sort((a, b) => a.index - b.index).map(loadPlanet);
  const p = planets.find((q) => q.empire === econ.localEmpire)!;
  p.setStock(0, 100);
  const ship: Item = { type: SHIP_ORDER_TYPE, costs: null, shipName: "Scout", sub: [{ kind: 0, amt: 100 }] };
  const building: Item = { type: PROJECT_ORDER_TYPE, costs: null, sub: [{ kind: 0, amt: 100 }] };
  p.items.push(ship, building);
  tickEconomy(t, planets, { localEmpire: econ.localEmpire, enemyAtStar: (q) => enemy && q === p });
  return { p, ship, building };
};

it("an enemy fleet at the star pauses the player's ship order and the building behind it takes the stock", () => {
  const { p, ship, building } = run(true);
  expect(ship.sub).toEqual([{ kind: 0, amt: 100 }]);
  expect(ship.paused).toBe(true);
  expect(building.sub).toEqual([]);
  const row = planetQueue(p).find((r) => r.ship)!;
  expect(row.paused).toBe(true);
  expect(queueText(row, (s) => s)).toBe("Ship Scout (paused: enemy at star)");
});

it("without an enemy the ship order is paid first, as natively", () => {
  const { ship, building } = run(false);
  expect(ship.sub).toEqual([]);
  expect(ship.paused).toBeUndefined();
  expect(building.sub).toEqual([{ kind: 0, amt: 100 }]);
});
