import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FleetSummary, summarize, summarizeFleets } from "../../../../src/screens/starmap/StarMap/SelectionSummary";
import type { FleetMark, StarSystem } from "../../../../src/app/state/store";

const fleet = (id: number, over: Partial<FleetMark>): FleetMark => ({
  id,
  owner: "Humans",
  starId: 1,
  destStarId: null,
  name: `F${id}`,
  shipCount: 0,
  ships: [],
  x: 0,
  y: 0,
  z: 0,
  ...over,
});

it("combines enemy ship counts before describing their size and hides player totals", () => {
  const fleets = [1, 2].map((id) => fleet(id, { owner: "Gavaks", ships: [{ class: 3, count: 8 }] }));
  const html = renderToStaticMarkup(
    createElement(FleetSummary, { fleets, playerRace: "Humans", onPick: () => {}, t: (key) => key }),
  );
  expect(html).toContain("Enemy fleets: 2");
  expect(html).toContain("A great many large ships");
  expect(html).not.toMatch(/Own fleets|Ships:|Colony ships|Troop ships|Fleets moving|Fleets idle/);
});

it("the fleet summary counts the player's ships per class, the colony and troop ships, and lists the idle fleets", () => {
  const sum = summarizeFleets(
    [
      fleet(1, {
        shipCount: 3,
        hulls: [
          { cls: 0, count: 2 },
          { cls: 4, count: 1 },
        ],
        colonyShips: 1,
        moving: false,
      }),
      fleet(2, { shipCount: 2, hulls: [{ cls: 0, count: 2 }], troopShips: 2, moving: true, starId: null }),
      fleet(3, { shipCount: 1, hulls: [{ cls: 9, count: 1 }] }),
      fleet(4, { owner: "Gavaks", shipCount: 9, hulls: [{ cls: 8, count: 9 }], colonyShips: 9 }),
    ],
    "Humans",
  );
  expect(sum).toMatchObject({ own: 3, enemy: 1, ships: 6, colonyShips: 1, troopShips: 2, moving: 1 });
  expect(sum.classes).toEqual([
    { label: "Fighter", count: 4 },
    { label: "Corvette", count: 1 },
    { label: "Combat Satellite", count: 1 },
  ]);
  expect(sum.idle.map((f) => f.id)).toEqual([1, 3]);
});

it("the star summary leaves the planets of unexplored stars out", () => {
  const star = (id: number, explored: boolean): StarSystem => ({
    id,
    name: `S${id}`,
    x: 0,
    y: 0,
    owner: "",
    planets: 1,
    pop: "",
    note: "",
    explored,
    planetList: [{ id: id * 10, owner: "Humans" } as NonNullable<StarSystem["planetList"]>[number]],
    planetEcon: [{ id: id * 10, name: "", econ: { stockTotal: 5, production: 2, orders: 1 } as never }],
  });
  const sum = summarize([star(1, true), star(2, false)], [], "Humans", () => true);
  expect(sum).toMatchObject({ explored: 1, planets: 1, pop: 5, production: 2, building: 1 });
  expect(sum.rows.map((r) => r.starId)).toEqual([1]);
  expect(summarize([star(2, false)], [], "Humans", () => true)).toMatchObject({ explored: 0, planets: 0, pop: 0 });
});

it("aligns troop and colonist loads with their fleet summary headers", () => {
  const fleets = [
    fleet(1, {
      auto: "scout",
      troopShips: 1,
      troops: { loaded: 2, capacity: 3 },
      colonyShips: 1,
      colony: { loaded: 4, capacity: 5 },
    }),
  ];
  const html = renderToStaticMarkup(
    createElement(FleetSummary, { fleets, playerRace: "Humans", onPick: () => {}, t: (key) => key }),
  );
  expect(html).toMatch(/>Fleet<.*>Reason<.*>Troops<.*>Colonists<.*>F1<.*>2\/3<.*>4\/5</);
});
