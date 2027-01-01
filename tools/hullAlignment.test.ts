import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { patchCellMask, patchHullFiles } from "./hullAlignment";

it("saves a batch across maps without changing other races or overwriting cell edits", () => {
  const shared = "Shared-CombatSatellite.json";
  const cruiser = "Urgans-LightCruiser.json";
  const read = (file: string) => readFileSync("public/json/design/cellinfo/" + file, "utf8");
  const edited = patchCellMask(read(cruiser), 0, { 0: 1 });
  const sources = new Map([[shared, read(shared)], [cruiser, edited]]);
  const result = patchHullFiles(sources, { "105/0": { x: 7 }, "133/1": { y: 3 } });
  const expected = JSON.parse(read(shared));
  const satellite = expected.hulls.find((h: { id: number }) => h.id === 105);
  satellite.adjustments ??= satellite.pictures.map(() => ({}));
  satellite.adjustments[0] = { x: 7 };
  expect(JSON.parse(result.get(shared)!)).toEqual(expected);
  const ship = JSON.parse(edited);
  ship.hulls[0].adjustments ??= ship.hulls[0].pictures.map(() => ({}));
  ship.hulls[0].adjustments[1] = { y: 3 };
  expect(JSON.parse(result.get(cruiser)!)).toEqual(ship);
});
