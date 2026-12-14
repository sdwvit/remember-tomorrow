import { describe, expect, it } from "vitest";
import { fleetTable } from "./fleettable";
import type { Fleet, ShipGroup, Star } from "./model";

const star = { id: 1 } as Star;
const group = (
  name: string,
  count: number,
  speed: number | undefined,
  range: number | undefined,
) =>
  ({ design: { name, speed } as never, count, range }) as unknown as ShipGroup;
const fleet = (
  id: number,
  owner: number,
  at: Star | null,
  groups: ShipGroup[],
  route: Star[] = [],
) =>
  ({ id, name: `N${id}`, owner, star: at, route, groups }) as unknown as Fleet;

describe("fleetTable (КОСМОПОРТ window)", () => {
  it("lists the owner's stationary fleets at the star with ship count, models, slowest speed and smallest range", () => {
    const rows = fleetTable(
      [
        fleet(1, 0, star, [group("Scout", 2, 9, 12), group("Tank", 1, 4, 7)]),
        fleet(2, 1, star, [group("Enemy", 1, 5, 5)]),
        fleet(3, 0, star, [group("Moving", 1, 5, 5)], [{ id: 2 } as Star]),
        fleet(4, 0, { id: 9 } as Star, [group("Elsewhere", 1, 5, 5)]),
      ],
      star,
      0,
    );
    expect(rows).toEqual([
      {
        fleetId: 1,
        name: "N1",
        ships: 3,
        model: "Scout x2, Tank x1",
        speed: 4,
        range: 7,
      },
    ]);
  });
  it("speed is at least 3 and unknown while a design has none", () => {
    expect(
      fleetTable([fleet(1, 0, star, [group("A", 1, 1, 5)])], star, 0)[0].speed,
    ).toBe(3);
    expect(
      fleetTable(
        [fleet(1, 0, star, [group("A", 1, undefined, undefined)])],
        star,
        0,
      )[0],
    ).toMatchObject({ speed: null, range: null });
  });
});
