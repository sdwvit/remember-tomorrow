import { describe, expect, it } from "vitest";
import type { BattleHost } from "../../../../src/game/engine/ai/battle";
import type { Fleet, Galaxy, Star } from "../../../../src/game/engine/ai/model";
import { applyBattleResult } from "../../../../src/game/engine/battle/pending";
import type { SideEntry } from "../../../../src/game/engine/battle/sides";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

describe("applyBattleResult", () => {
  it("sets each stack to its own ship's health: three damaged one-ship stacks of a design all survive", () => {
    const design = makeShipDesign({ name: "Corvette", health: 10, refs: 3 });
    const group = () => makeShipGroup(design, { count: 10 });
    const fleet = { owner: 0, groups: [group(), group(), group()] } as unknown as Fleet;
    const player: SideEntry[] = fleet.groups.map((g) => ({ group: g, fleet, design, count: 10, carrier: null, canRetreat: false }));
    const host = { fleetsChanged: () => {}, redrawStar: () => {} } as unknown as BattleHost;
    applyBattleResult({} as Galaxy, host, {} as Star, { player, enemy: [] }, {
      outcome: "won",
      playerSurvivors: [{ name: "Corvette", count: 15 }], // 5 + 5 + 5: under two ships' worth by name
      enemySurvivors: [],
      playerHealth: [5, 5, 5],
      enemyHealth: [],
      ticks: 1,
    });
    expect(fleet.groups.map((g) => g.count)).toEqual([5, 5, 5]);
  });
});
