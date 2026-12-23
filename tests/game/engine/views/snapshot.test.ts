import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { knownStarsOf } from "../../../../src/game/engine/views/snapshot";

const g0 = () =>
  buildGalaxy(parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))), [], 6);

describe("knownStarsOf", () => {
  it("adds the stars a race with partnership level 1 or more knows", () => {
    const g = g0();
    const other = g.player === 2 ? 3 : 2;
    const star = g.stars.find((s) => !s.knownBy.has(g.player))!;
    star.knownBy.add(other);
    g.races[g.player].partners = Array(9).fill(0);
    expect(knownStarsOf(g)).not.toContain(star.id);
    g.races[g.player].partners[other] = 1;
    expect(knownStarsOf(g)).toContain(star.id);
  });
});
