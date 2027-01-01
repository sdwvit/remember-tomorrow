import { describe, expect, it } from "vitest";
import { fleetTable } from "../../../../src/game/engine/ai/fleettable";
import type { Fleet, ShipGroup, Star } from "../../../../src/game/engine/ai/model";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

const star = { id: 1 } as Star;
const group = (name: string, count: number, speed: number | undefined, range: number | undefined) =>
  makeShipGroup(makeShipDesign({ name, speed, range, health: 100 }), { count, range: 1 });
const fleet = (id: number, owner: number, at: Star | null, groups: ShipGroup[], route: Star[] = []) =>
  ({ id, name: `N${id}`, owner, star: at, route, groups }) as unknown as Fleet;

describe("fleetTable (SPACEPORT window)", () => {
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
    expect(rows[0]).toEqual({
      fleetId: 1,
      name: "N1",
      ships: 3,
      model: "Scout x2, Tank x1",
      speed: 4,
      range: 7,
      upkeep: [1.5, 1.5, 1.5, 1.5, 1.5, 150],
    });
  });
  it("speed is at least 3 and unknown while a design has none", () => {
    expect(fleetTable([fleet(1, 0, star, [group("A", 1, 1, 5)])], 0)[0].speed).toBe(3);
    expect(fleetTable([fleet(1, 0, star, [group("A", 1, undefined, undefined)])], 0)[0]).toMatchObject({
      speed: null,
      range: null,
    });
  });
  it("range is the smallest fuel tank volume (the design range: what the tanks hold), not the fuel left", () => {
    const tanked = (tank: number) =>
      makeShipGroup(makeShipDesign({ name: "T", speed: 5, range: tank }), { count: 1, range: 3 });
    expect(fleetTable([fleet(1, 0, star, [tanked(2500), tanked(1000)])], 0)[0].range).toBe(1000);
    expect(fleetTable([fleet(1, 0, star, [tanked(0)])], 0)[0].range).toBe(0); // no tanks
  });
});
