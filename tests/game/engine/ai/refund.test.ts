import { describe, expect, it } from "vitest";
import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import { refundGroupCost } from "../../../../src/game/engine/ai/refund";
import type { ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";

const d: ShipDesign = {
  id: 1,
  invasionModules: 0,
  health: 10,
  shipClass: 2,
  attack: 4,
  defence: 2,
  range: 9,
  refs: 1,
  name: "",
  capacity: 10,
  costs: [10, 20, 0, 0, 0],
  sizeIndex: 0,
};
const grp: ShipGroup = {
  kind: 8,
  state: 0,
  target: null,
  design: d,
  count: 1,
  modules: 0,
  children: [],
  loaded: 0,
  range: 9,
  owner: 2,
};

describe("004976f0 refundGroupCost", () => {
  it("pays unpaid ship-item nodes of the last planet first, the rest goes to the stock of that planet", () => {
    const a = new EconPlanet({ empire: 2 });
    const b = new EconPlanet({
      empire: 2,
      items: [
        {
          type: 0x70,
          costs: null,
          sub: [
            { kind: 0, amt: 4 },
            { kind: 1, amt: 30 },
          ],
        },
      ],
    });
    refundGroupCost([a, b], grp);
    expect(b.items[0].sub).toEqual([
      { kind: 0, amt: 0 },
      { kind: 1, amt: 10 },
    ]); // kind 0 fully covered, kind 1 short by 10 and fully consumed
    expect(b.getF(0x34)).toBe(6); // kind 0: 10 - 4 left over goes to the stock of the first found planet (b)
    expect(b.getF(0x34 + 4 * 8)).toBe(5); // capacity/2
    expect(a.getF(0x34)).toBe(0);
  });
  it("nothing is added when every kind was consumed by the queue", () => {
    const b = new EconPlanet({
      empire: 2,
      items: [
        {
          type: 0x70,
          costs: null,
          sub: [
            { kind: 0, amt: 10 },
            { kind: 1, amt: 20 },
            { kind: 8, amt: 5 },
          ],
        },
      ],
    });
    refundGroupCost([b], grp);
    expect(b.getF(0x34)).toBe(0);
  });
});
