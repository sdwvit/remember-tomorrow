import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { availableFightersToLoad } from "../../../../src/game/engine/ai/fighters";
import { HANGAR_DIVISOR } from "../../../../src/game/engine/ai/model";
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
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
};
const grp = (
  kind: number,
  state: number,
  loaded = 0,
  target: ShipGroup["target"] = null,
): ShipGroup => ({
  kind,
  state,
  target,
  design: d,
  count: 1,
  modules: 0,
  children: [],
  loaded,
  range: 9,
  owner: 2,
});

describe("00498880 availableFightersToLoad", () => {
  it("counts free fighters, subtracts loaded units here and under way", () => {
    const g = buildGalaxy(
      parseScenarioFull(
        readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
      ),
      [],
      6,
    );
    const s = g.stars[0];
    const div = HANGAR_DIVISOR[0];
    createFleet(g, [grp(0, 0), grp(0, 0), grp(0, 0)], s); // 3 free fighters
    createFleet(g, [grp(4, 0, div * 2)], s); // carrier already holding 2 units
    const mover = createFleet(g, [grp(0, 6, div, s)], g.stars[1]); // state-6 order to this star
    expect(mover.star).toBe(g.stars[1]);
    const r = availableFightersToLoad(g, 2, s, null, d);
    expect(r).toEqual({ available: 3 - 2 - 1, free: 3 });
  });
});
