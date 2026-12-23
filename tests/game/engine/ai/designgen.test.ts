import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { MsvcRng } from "../../../../src/game/engine/rng";
import { generateShipDesigns } from "../../../../src/game/engine/ai/designgen";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { setDesign } from "../../../../src/game/engine/ai/designs";
import type { ShipDesign } from "../../../../src/game/engine/ai/model";
import { UINT32_MAX } from "../../../../src/game/engine/ai/nativeInts";

const mk = (shipClass: number, attack: number, defence: number): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  health: 10,
  shipClass,
  attack,
  defence,
  range: UINT32_MAX,
  refs: 1,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});

describe("0049dd60 generateShipDesigns", () => {
  it("queues kind-0 flag-3 plans and adds the class-scaled strength to the star until the win chance passes", () => {
    const g = buildGalaxy(
      parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
      [],
      6,
    );
    for (let s = 0; s < 3; s++) {
      setDesign(g, 0, 0, s, mk(2, 100, 50));
    }
    const star = g.stars[0];
    star.force.fill(0);
    const p = generateShipDesigns(g, new MsvcRng(1), star, 0, 1, 1, 1, 1, 1);
    const plans = g.ai[0].plans.q0.flatMap((b) => b.nodes);
    expect(plans.length).toBeGreaterThan(0);
    expect(plans.every((n) => n.kind === 0 && n.flag === 3 && n.target === star)).toBe(true);
    expect(star.force[8]).toBe(100 * plans.length);
    expect(star.force[9]).toBe(50 * plans.length);
    expect(p).toBeGreaterThan(299);
  });
});
