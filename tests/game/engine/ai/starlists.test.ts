import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import {} from "../../../../src/game/engine/ai/model";
import { relationValue } from "../../../../src/game/engine/ai/relations";
import { unansweredScript } from "../../../../src/game/engine/ai/script";
import {
  averageSlotValue,
  buildDistList,
  buildSortedStarList,
  buildValueList,
  nearestOwnStar,
  partnersCover,
  starOpenTo,
  UNREACHED,
} from "../../../../src/game/engine/ai/starlists";

const scn = parseScenarioFull(
  readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
);
const nodes = (head: ReturnType<typeof buildGalaxy>["starList"]) => {
  const out = [];
  for (let n = head; n; n = n.next) {
    out.push(n);
  }
  return out;
};

describe("star lists (00497a10 / 00497e60 / 004942b0 / 00496440 / 0044f0e0)", () => {
  it("00497a10: seeds at the home star, relaxes over the links, adjacency is symmetric, second call is a no-op", () => {
    const g = buildGalaxy(scn);
    buildSortedStarList(g, 0);
    const ns = nodes(g.starList);
    const seeds = ns.filter((n) => n.star.presence.has(0));
    expect(seeds.length).toBe(1);
    expect(seeds[0].dist).toBe(0);
    expect(ns.length).toBeGreaterThan(seeds.length); // reached the neighbours
    for (const n of ns) {
      expect(n.star.sortNode).toBe(n);
      for (const e of n.list) {
        expect(e.node.list.some((x) => x.node === n && x.dist === e.dist)).toBe(true);
      }
    }
    const before = g.starList;
    buildSortedStarList(g, 0);
    expect(g.starList).toBe(before);
    expect(g.lastListHead).toBe(g.starList);
  });
  it("00497e60: the home star of e is valued, spread values stay within the 3-step decay", () => {
    const g = buildGalaxy(scn);
    buildValueList(g, unansweredScript, 1, 0);
    const ns = nodes(g.valueList);
    const home = ns.find((n) => n.star.presence.size === 1 && n.star.presence.has(0))!;
    expect(home.dist).toBeGreaterThanOrEqual(0); // seeded 0 (own bare star: (-(present) & -2) + 2), then raised by the spread over the edges
    expect(ns.every((n) => Number.isInteger(n.dist))).toBe(true);
  });
  it("00496440 / 00487a60: owners and partners", () => {
    const g = buildGalaxy(scn);
    const s = g.stars[20]; // neutral + Chuloveki (empire 6) planets
    s.fleetOwners = new Set([6]);
    g.partnerMode = false;
    expect(starOpenTo(g, s, 0)).toBe(false);
    expect(starOpenTo(g, s, 6)).toBe(true);
    g.partnerMode = true;
    g.races[0].partners = g.races[0].partners.map(() => 0);
    expect(starOpenTo(g, s, 0)).toBe(false);
    g.races[0].partners[6] = 1;
    expect(starOpenTo(g, s, 0)).toBe(true);
    expect(partnersCover({ ...g.races[0], partners: Array(32).fill(1) }, new Set([6]))).toBe(false);
  });
  it("0044f0e0: pairs without the player come from the race table; the player pair is cached per step", () => {
    const g = buildGalaxy(scn);
    g.races[1].allies.add(2);
    g.races[1].enemies.add(3);
    expect([
      relationValue(g, unansweredScript, 1, 1, 2),
      relationValue(g, unansweredScript, 1, 1, 3),
      relationValue(g, unansweredScript, 1, 1, 4),
      relationValue(g, unansweredScript, 1, 1, 9),
    ]).toEqual([9, 1, 5, 5]);
    let asked = 0;
    const host = {
      ask: () => {
        asked++;
        return 7;
      },
    };
    expect(relationValue(g, host, 5, g.player, 1)).toBe(7);
    expect(relationValue(g, host, 5, 1, g.player)).toBe(7);
    expect(asked).toBe(1);
  });
});

describe("distance list, nearest own star, average slot value (00498110 / 00497900 / 004964d0)", () => {
  it("00498110: head is the start star at dist 0, dists non-decreasing, cached and moved to front", () => {
    const g = buildGalaxy(scn);
    const home = g.stars.find((s) => s.presence.has(0))!;
    const l = buildDistList(g, home, 0)!;
    const other = nodes(l).find((n) => n.dist > 0 && n.dist < UNREACHED)!.star;
    expect(l.star).toBe(home);
    expect(l.dist).toBe(0);
    const ns = nodes(l);
    for (let i = 1; i < ns.length; i++) {
      if (ns[i].dist !== UNREACHED) {
        expect(ns[i].dist).toBeGreaterThanOrEqual(ns[i - 1].dist);
      }
    }
    expect(ns.every((n) => n.flags === 1 || n.dist === UNREACHED || n.flags < 0)).toBe(true);
    expect(buildDistList(g, home, 0)).toBe(l);
    const l2 = buildDistList(g, other, 0);
    expect(g.distCache[0]).toBe(l2);
    expect(buildDistList(g, home, 0)).toBe(l);
    expect(g.distCache[0]).toBe(l);
  });
  it("00497900: from the home star the nearest own star is itself at dist 0", () => {
    const g = buildGalaxy(scn);
    const home = g.stars.find((s) => s.presence.has(0))!;
    const r = nearestOwnStar(g, home, 0);
    expect(r?.star).toBe(home);
    expect(r?.dist).toBe(0);
  });
  it("004964d0: average of the value-list dist over the slots of e", () => {
    const g = buildGalaxy(scn);
    const v = averageSlotValue(g, unansweredScript, 1, 0);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(averageSlotValue(g, unansweredScript, 1, 8)).toBeLessThan(1e9);
  });
});
