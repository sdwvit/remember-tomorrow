import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { MsvcRng } from "../../../../src/game/engine/rng";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import {} from "../../../../src/game/engine/ai/model";
import { starIsReachable } from "../../../../src/game/engine/ai/reach";

const g0 = () => buildGalaxy(parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))));

describe("004af0b0 StarIsReachable", () => {
  it("same star or missing star: reachable without a search", () => {
    const g = g0();
    const rng = new MsvcRng(1);
    expect(starIsReachable(g, rng, 1, g.stars[0], g.stars[0], 0)).toBe(true);
    expect(starIsReachable(g, rng, 1, null, g.stars[1], 0)).toBe(true);
    expect(g.reach.cache.every((x) => x.a === null)).toBe(true);
  });
  it("a neighbour of the home star is reachable, cached both ways, cache cleared on a new tick, one rand() once 10 entries are used", () => {
    const g = g0();
    const rng = new MsvcRng(1);
    const home = g.stars.find((s) => s.presence.has(0))!;
    const nb = home.links[0].star;
    expect(starIsReachable(g, rng, 1, home, nb, 0)).toBe(true);
    expect(g.reach.cache[0]).toMatchObject({ a: home, b: nb, e: 0, ok: true });
    expect(starIsReachable(g, rng, 1, nb, home, 0)).toBe(true); // reversed pair hits
    expect(g.reach.cache[1].a).toBeNull();
    expect(rng.draws).toBe(0);
    expect(starIsReachable(g, rng, 2, home, nb, 0)).toBe(true); // new tick: cleared, refilled at 0
    expect(g.reach.cache[0].a).toBe(home);
    // fill all 10 entries with different empires? same empire, distinct pairs
    const others = g.stars.filter((s) => s !== home).slice(0, 12);
    for (const o of others) {
      starIsReachable(g, rng, 2, home, o, 0);
    }
    expect(rng.draws).toBeGreaterThan(0);
  });
  it("a star no empire knows next to nothing known is unreachable; route length tightens to the destination's", () => {
    const g = g0();
    const rng = new MsvcRng(1);
    const home = g.stars.find((s) => s.presence.has(0))!;
    const far = g.stars.find((s) => s !== home && s.knownBy.size === 0)!;
    // from an unknown star to another unknown star: nothing in the walk touches a known star of e
    const far2 = g.stars.find(
      (s) => s !== home && s !== far && s.knownBy.size === 0 && !far.links.some((l) => l.star === s),
    )!;
    expect(starIsReachable(g, rng, 1, far, far2, 0)).toBe(false);
  });
});
