import { describe, expect, it } from "vitest";
import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import {
  nextPlanetSort,
  planetListRow,
  sortPlanetList,
  spaceportDestinations,
  spaceportResources,
  taskName,
  transferStock,
} from "../../../../src/game/engine/economy/planetList";

const planet = (floats: Record<number, number>, types: number[] = []) =>
  new EconPlanet({
    empire: 1,
    floats,
    items: types.map((type) => ({ type, costs: null })),
  });

describe("planet list (native 0042b370, planet_table.c)", () => {
  const row = (id: number, name: string, pop: number, task: number[] = []) =>
    planetListRow(id, name, "Normal", planet({ 0x50: pop * 2 + 0.9, 0x5c: pop + 0.9 }, task));
  it("truncates the numbers and names the first order in progress, '-' when none", () => {
    expect(row(0, "a", 12)).toMatchObject({ workers: 24, population: 12, task: "-" });
    expect(taskName(planet({}, [9, 6, 5]))).toBe("-"); // built buildings only: nothing in progress
    expect(taskName(planet({}, [9, 6, 0x6f + 6, 0x6f + 5]))).toBe("Laboratory");
  });
  it("a header click sorts ascending, again descending; ties keep array order (stable)", () => {
    const rows = [row(0, "b", 5), row(1, "a", 5), row(2, "c", 1)];
    expect(sortPlanetList(rows, null).map((r) => r.planetId)).toEqual([
      0, 1, 2,
    ]);
    const asc = nextPlanetSort(null, "population");
    expect(sortPlanetList(rows, asc).map((r) => r.planetId)).toEqual([2, 0, 1]);
    const desc = nextPlanetSort(asc, "population");
    expect(sortPlanetList(rows, desc).map((r) => r.planetId)).toEqual([
      0, 1, 2,
    ]);
    expect(nextPlanetSort(desc, "name")).toEqual({
      column: "name",
      descending: false,
    });
    expect(
      sortPlanetList(rows, { column: "name", descending: false }).map(
        (r) => r.planetId,
      ),
    ).toEqual([1, 0, 2]);
  });
});

describe("spaceport (native 0042bf00 / 0042b740)", () => {
  it("offers resources with stock > 0, only while another owned planet exists", () => {
    const p = planet({ 0x34: 5, 0x44: 7 });
    expect(spaceportResources(p, 1)).toEqual([0, 4]);
    expect(spaceportResources(p, 0)).toEqual([]);
  });
  it("destinations need a spaceport (item type 5)", () => {
    const a = { planet: planet({}, [5]) };
    const b = { planet: planet({}, [6]) };
    expect(spaceportDestinations([a, b])).toEqual([a]);
  });
  it("sends amount, destination gets amount / 1.2; the whole stock or more empties the source", () => {
    const from = planet({ 0x34: 100 });
    const to = planet({ 0x34: 1 });
    expect(transferStock(from, to, 0, 60)).toBe(true);
    expect(from.getF(0x34)).toBe(40);
    expect(to.getF(0x34)).toBeCloseTo(51);
    expect(transferStock(from, to, 0, 500)).toBe(true);
    expect(from.getF(0x34)).toBe(0);
    expect(to.getF(0x34)).toBeCloseTo(51 + 40 / 1.2);
    expect(transferStock(from, to, 0, 5)).toBe(false);
    expect(transferStock(planet({ 0x34: 9 }), to, 0, 0)).toBe(false);
  });
});
