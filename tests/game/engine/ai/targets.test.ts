import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { MsvcRng } from "../../../../src/game/engine/rng";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { NO_EMPIRE } from "../../../../src/game/engine/ai/model";
import { evaluateStar, pickTargetStar } from "../../../../src/game/engine/ai/targets";
import { INT32_MIN } from "../../../../src/game/engine/ai/nativeInts";
import { UNREACHED } from "../../../../src/game/engine/ai/starlists";

const scn = parseScenarioFull(
  readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
);
const fx = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../tools/native-save/fixtures/king/king_planets.json"), "utf8"),
);
const galaxy = (known = false) => {
  const g = buildGalaxy(scn);
  if (known) {
    for (const s of g.stars) {
      s.knownBy.add(0);
    }
  } // at game start the empire knows only its own star: every neighbour is closed (flags -4)
  g.planets = fx.planetsAfterNewGame.map((p: { star: number; fac: number; fb0: number; fb4: number }) => ({
    star: g.stars[p.star],
    prodMod: p.fac,
    sciMod: p.fb0,
    popMod: p.fb4,
  }));
  return g;
};

describe("00497150 evaluateStar", () => {
  it("value of a neutral slot from the planet record modifiers", () => {
    const g = galaxy();
    const s = g.stars.find((x) => x.slots.length === 1 && x.slots[0].owner === NO_EMPIRE && x.slots[0].quality === 2)!;
    const p = g.planets.find((q) => q.star === s)!;
    const f = Math.fround;
    const expected =
      ((Math.trunc(f(p.popMod) * 100 - 100) / 2) | 0) +
      ((Math.trunc(f(p.prodMod) * 100 - 100) / 2) | 0) -
      Math.trunc(f(p.sciMod) * -100 + 100) +
      10;
    expect(evaluateStar(g, s, 0)).toEqual({ index: 0, value: expected });
  });
  it("a star with a foreign owner or no neutral slot gives -1 / 0", () => {
    const g = galaxy();
    const home = g.stars.find((x) => x.slots.every((q) => q.owner === 0))!;
    expect(evaluateStar(g, home, 0)).toEqual({ index: -1, value: 0 });
    const mixed = g.stars.find(
      (x) => x.slots.some((q) => q.owner === NO_EMPIRE) && x.slots.some((q) => q.owner !== NO_EMPIRE),
    )!;
    const other = mixed.slots.find((q) => q.owner !== NO_EMPIRE)!.owner;
    expect(evaluateStar(g, mixed, other === 0 ? 1 : 0).index).toBe(-1);
    expect(evaluateStar(g, mixed, other).index).toBeGreaterThanOrEqual(0);
  });
  it("with a hostility test only a hostile race's colony rules the star out", () => {
    const g = galaxy();
    const mixed = g.stars.find(
      (x) => x.slots.some((q) => q.owner === NO_EMPIRE) && x.slots.some((q) => q.owner !== NO_EMPIRE),
    )!;
    const other = mixed.slots.find((q) => q.owner !== NO_EMPIRE)!.owner;
    const me = other === 0 ? 1 : 0;
    expect(evaluateStar(g, mixed, me, () => false).index).toBeGreaterThanOrEqual(0);
    expect(evaluateStar(g, mixed, me, (o) => o === other).index).toBe(-1);
  });
});

describe("004972f0 pickTargetStar", () => {
  it("nothing is known at game start: no candidate, and the home star has no neutral slot", () => {
    const g = galaxy();
    const home = g.stars.find((s) => s.presence.has(0))!;
    expect(pickTargetStar(g, new MsvcRng(1), 1, 0, home, UNREACHED)).toEqual({
      star: null,
      value: INT32_MIN,
      cls: 0x6f,
    });
  });
  it("with the stars known it picks a neutral star, deterministic, a second call agrees", () => {
    const g = galaxy(true);
    const home = g.stars.find((s) => s.presence.has(0))!;
    const a = pickTargetStar(g, new MsvcRng(1), 1, 0, home, UNREACHED);
    expect(a.star).not.toBeNull();
    expect(a.cls).toBeLessThan(9);
    const g2 = galaxy(true);
    const b = pickTargetStar(g2, new MsvcRng(1), 1, 0, g2.stars[home.id], UNREACHED);
    expect(b.star?.id).toBe(a.star!.id);
    expect(b.value).toBe(a.value);
  });
  it("with a hostility test a peaceful race's fleet leaves a star open, a hostile one closes it", () => {
    const g = galaxy(true);
    const home = g.stars.find((s) => s.presence.has(0))!;
    const first = pickTargetStar(g, new MsvcRng(1), 1, 0, home, UNREACHED, () => false).star!;
    const visitor = g.races.findIndex((_, i) => i !== 0 && !g.races[0].allies.has(i) && !g.races[0].enemies.has(i));
    first.fleetOwners.add(visitor);
    g.starList = null;
    expect(pickTargetStar(g, new MsvcRng(1), 1, 0, home, UNREACHED, () => false).star).toBe(first);
    g.starList = null;
    expect(pickTargetStar(g, new MsvcRng(1), 1, 0, home, UNREACHED, (o) => o === visitor).star).not.toBe(first);
    g.starList = null;
    expect(pickTargetStar(g, new MsvcRng(1), 1, 0, home, UNREACHED).star).not.toBe(first);
  });
  it("maxDist 0 leaves only the start star: nothing to pick, falls back to the from star evaluation", () => {
    const g = galaxy(true);
    const home = g.stars.find((s) => s.presence.has(0))!;
    const r = pickTargetStar(g, new MsvcRng(1), 1, 0, home, 0);
    expect(r.cls === 0x6f || r.star === home).toBe(true);
  });
});
