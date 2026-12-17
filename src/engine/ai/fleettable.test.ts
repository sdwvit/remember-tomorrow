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
  ({ design: { name, speed, fuelTank: range } as never, count, range: 1 }) as unknown as ShipGroup;
const fleet = (
  id: number,
  owner: number,
  at: Star | null,
  groups: ShipGroup[],
  route: Star[] = [],
) =>
  ({ id, name: `N${id}`, owner, star: at, route, groups }) as unknown as Fleet;

describe("fleetTable (КОСМОПОРТ window)", () => {
  it("lists all the owner's fleets, docked or flying, with ship count (one per group, not its hit points), models, slowest speed and smallest range", () => {
    const rows = fleetTable(
      [
        fleet(1, 0, star, [group("Scout", 40, 9, 12), group("Scout", 35, 9, 12), group("Tank", 90, 4, 7)]),
        fleet(2, 1, star, [group("Enemy", 1, 5, 5)]),
        fleet(3, 0, star, [group("Moving", 1, 5, 5)], [{ id: 2 } as Star]),
        fleet(4, 0, { id: 9 } as Star, [group("Elsewhere", 1, 5, 5)]),
      ],
      0,
    );
    expect(rows.map((r) => r.fleetId)).toEqual([1, 3, 4]);
    expect(rows[0]).toEqual(
      {
        fleetId: 1,
        name: "N1",
        ships: 3,
        model: "Scout x2, Tank x1",
        speed: 4,
        range: 7,
      });
  });
  it("speed is at least 3 and unknown while a design has none", () => {
    expect(
      fleetTable([fleet(1, 0, star, [group("A", 1, 1, 5)])], 0)[0].speed,
    ).toBe(3);
    expect(
      fleetTable(
        [fleet(1, 0, star, [group("A", 1, undefined, undefined)])],
        0,
      )[0],
    ).toMatchObject({ speed: null, range: null });
  });
  it("range is the smallest fuel tank volume: the fitted fuel specials, not the jump range left", () => {
    const tanked = (items: { tech: string; forClass: number }[]) =>
      ({ design: { name: "T", speed: 5, range: 9999, items } as never, count: 1, range: 3 }) as unknown as ShipGroup;
    const row = fleetTable(
      [
        fleet(1, 0, star, [
          tanked([{ tech: "SCCL0", forClass: 2 }, { tech: "SCCL2", forClass: 2 }]),
          tanked([{ tech: "SCCL1", forClass: 2 }]),
        ]),
      ],
      0,
    )[0];
    expect(row.range).toBe(1000);
  });
});
