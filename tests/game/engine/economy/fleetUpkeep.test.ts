import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { MESSAGE_KIND } from "../../../../src/game/engine/ai/messages";
import type { Fleet, Galaxy, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";
import {
  addFleetUpkeep,
  addGroupUpkeep,
  disbandUnpaidFleets,
  fleetMonthlyUpkeep,
  localFleetUpkeep,
} from "../../../../src/game/engine/economy/fleetUpkeep";

const design = (
  shipClass: number,
  extra: Partial<ShipDesign> = {},
): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  health: 100,
  shipClass,
  attack: 0,
  defence: 0,
  refs: 5,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
  ...extra,
});
const group = (
  d: ShipDesign,
  count: number,
  children: ShipGroup[] = [],
): ShipGroup => ({
  kind: 0,
  state: 0,
  target: null,
  design: d,
  count,
  modules: 0,
  children,
  loaded: 0,
  owner: 0,
});

const world = (): {
  g: Galaxy;
  fleet: (groups: ShipGroup[], owner: number) => Fleet;
} => {
  const g = buildGalaxy(
    parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
    [],
    6,
  );
  return {
    g,
    fleet: (groups, owner) => {
      const f = createFleet(g, groups, g.stars[0]);
      f.owner = owner;
      return f;
    },
  };
};

describe("fleet upkeep (00425730 / 004251c0 / 004254c0)", () => {
  it("charges the same upkeep for stacked and separate ships, including damaged carried fighters", () => {
    const { g, fleet } = world();
    const carrier = makeShipDesign({ shipClass: 3, sizeIndex: 10, shieldReload: 1 });
    const fighter = makeShipDesign({ shipClass: 1, shieldReload: 1 });
    const f = fleet(
      [
        makeShipGroup(carrier, {
          owner: 0,
          count: 20,
          children: [makeShipGroup(fighter, { count: 21 })],
        }),
      ],
      0,
    );
    const rows = new Float64Array(81);
    addFleetUpkeep(rows, [f]);
    const demand = Array.from(rows.slice(0, 6));
    expect(demand[0]).toBeCloseTo(12 + 3 * 0.03);
    expect(demand[5]).toBe(2 * 200 + 3 * 2);
    expect(fleetMonthlyUpkeep(f)).toEqual(demand);
    expect(localFleetUpkeep(g, 0)).toEqual(demand);
    f.groups = [
      makeShipGroup(carrier),
      makeShipGroup(carrier),
      makeShipGroup(fighter),
      makeShipGroup(fighter),
      makeShipGroup(fighter, { count: 1 }),
    ];
    fleetMonthlyUpkeep(f).forEach((amount, k) => expect(amount).toBeCloseTo(demand[k]));
  });

  it("adds the small and big hull tables, with the shield and the child groups", () => {
    const rows = new Float64Array(81);
    addGroupUpkeep(
      rows,
      1,
      group(design(1, { shieldReload: 3 }), 1, [
        group(design(3, { sizeIndex: 10 }), 1),
      ]),
    );
    // small hull + shield on kind 0, plus a class 3 hull of size 10 (factor 2): (3 - 1) * 2 * 0.5 per kind, 50 on kind 5
    expect(rows[9]).toBeCloseTo(0.01 + 0.02 + 2);
    expect(rows[9 + 5]).toBeCloseTo(2.0 + 200);
    expect(rows[9 + 6]).toBe(0);
  });

  it("warns the player once, cuts groups of an unpaid fleet and posts the loss when the fleet is gone", () => {
    const { g, fleet } = world();
    g.messages.notifyKinds.clear();
    const before = g.messages.count;
    const first = group(design(1, { health: 100 }), 2);
    const second = group(design(1, { health: 100 }), 1);
    const f = fleet([first, second], 0);
    const rows = new Float64Array(81);
    rows[0] = 0.5; // kind 0 unpaid: the player's count is 1
    const counts = Array(9).fill(0);
    counts[0] = 1;
    const env = {
      galaxy: g,
      localEmpire: 0,
      difficulty: 0,
      produced: new Float64Array(81),
    };
    disbandUnpaidFleets(env, rows, counts);
    // the first group loses one hit point for the 0.01 payback; the demand 0.5 is not paid by it yet, so the loop goes on to the second group
    expect(first.count).toBe(1);
    expect(f.groups).toContain(first);
    const kinds = g.messages.kind.slice(before, g.messages.count);
    expect(kinds).toContain(MESSAGE_KIND.fleetUpkeepShort);
    // a second tick with the shortage still there does not warn again
    const n = g.messages.count;
    disbandUnpaidFleets(env, rows, counts);
    expect(g.messages.kind.slice(n, g.messages.count)).not.toContain(
      MESSAGE_KIND.fleetUpkeepShort,
    );
  });

  it("removes a middle group without losing the groups before it (native head bug fixed) and kills the emptied fleet", () => {
    const { g, fleet } = world();
    const a = group(design(1), 5);
    const b = group(design(1), 1);
    const c = group(design(1), 5);
    const f = fleet([a, b, c], 0);
    const rows = new Float64Array(81);
    rows[0] = 100;
    const counts = Array(9).fill(0);
    counts[0] = 1;
    // the first group survives (count 5 -> 4), the second is used up and leaves, the third survives (5 -> 4): nothing is dropped
    disbandUnpaidFleets(
      {
        galaxy: g,
        localEmpire: 0,
        difficulty: 0,
        produced: new Float64Array(81),
      },
      rows,
      counts,
    );
    expect(f.groups).toEqual([a, c]);
    expect(b.design.refs).toBe(4);
    // a lone ship group of the player: the fleet dies and the loss is posted with the star as its ref
    const g2 = world();
    const lone = g2.fleet([group(design(1), 1)], 0);
    const rows2 = new Float64Array(81);
    rows2[0] = 100;
    const c2 = Array(9).fill(0);
    c2[0] = 1;
    disbandUnpaidFleets(
      {
        galaxy: g2.g,
        localEmpire: 0,
        difficulty: 0,
        produced: new Float64Array(81),
      },
      rows2,
      c2,
    );
    expect(lone.owner).toBe(9);
    const at = g2.g.messages.kind.lastIndexOf(MESSAGE_KIND.fleetLost);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(g2.g.messages.ref[at]).toBe(g2.g.stars[0]);
  });

  it("spares moving fleets and AI empires whose demand is within the tolerance", () => {
    const { g, fleet } = world();
    const moving = fleet([group(design(1), 1)], 0);
    moving.route = [g.stars[1]];
    const ai = fleet([group(design(1), 1)], 2);
    const rows = new Float64Array(81);
    rows[0] = 100;
    rows[2 * 9] = 5; // AI demand 5 against (production 2 + 1) * 2
    const prod = new Float64Array(81);
    prod[2 * 9] = 2;
    const counts = Array(9).fill(0);
    counts[0] = 1;
    counts[2] = 1;
    disbandUnpaidFleets(
      { galaxy: g, localEmpire: 0, difficulty: 0, produced: prod },
      rows,
      counts,
    );
    expect(moving.groups).toHaveLength(1);
    expect(ai.groups).toHaveLength(1);
    rows[2 * 9] = 7; // above 6: the AI fleet is cut
    counts[2] = 1;
    disbandUnpaidFleets(
      { galaxy: g, localEmpire: 0, difficulty: 0, produced: prod },
      rows,
      counts,
    );
    expect(ai.owner).toBe(9);
  });
});
