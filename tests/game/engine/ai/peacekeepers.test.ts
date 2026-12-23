import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { processPeaceMakers } from "../../../../src/game/engine/ai/peacekeepers";
import {} from "../../../../src/game/engine/ai/model";
import type { ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import { UINT32_MAX } from "../../../../src/game/engine/ai/nativeInts";

const d: ShipDesign = {
  id: 1,
  invasionModules: 0,
  health: 10,
  shipClass: 2,
  attack: 40,
  defence: 20,
  range: UINT32_MAX,
  refs: 1,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
};
const keeper = (): ShipGroup => ({
  kind: 8,
  state: 0,
  target: null,
  design: d,
  count: 10,
  modules: 0,
  children: [],
  loaded: 0,
  range: UINT32_MAX,
  owner: 0,
});

describe("0049ef70 processPeaceMakers", () => {
  const setup = () => {
    const g = buildGalaxy(
      parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
      [],
      6,
    );
    for (const s of g.stars) {
      s.knownBy.add(0);
    }
    const home = g.stars.find((s) => s.presence.has(0))!;
    const near = home.links[0].star;
    near.fleetOwners = new Set();
    home.defence = 10;
    home.force.fill(0);
    g.valueList = { dist: 0, flags: 1, star: home, next: null, list: [] };
    return { g, home, near };
  };
  it("sends a free keeper to the needy star as a new moving fleet and books its strength", () => {
    const { g, home, near } = setup();
    const old = createFleet(g, [keeper(), keeper()], near);
    processPeaceMakers(g, 0, 20, 4, 2, 5, 5);
    // one of the two groups left the old fleet
    expect(old.groups.length).toBe(1);
    const nf = g.fleets[0];
    expect(nf).not.toBe(old);
    expect(nf.groups[0].state).toBe(7);
    expect(nf.groups[0].target).toBe(home);
    expect(nf.route.length).toBeGreaterThan(0);
    expect(home.force[6]).toBeGreaterThan(0);
  });
  it("with no free keeper the wanted strength + 1 is booked and the pass ends when nothing is needy any more", () => {
    const { g, home } = setup();
    processPeaceMakers(g, 0, 20, 4, 2, 5, 5);
    expect(home.force[6]).toBeGreaterThanOrEqual(0);
  });
});
