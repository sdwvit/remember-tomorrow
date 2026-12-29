import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy, roundEven } from "../../../../src/game/engine/ai/galaxy";

const scn = parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));

describe("galaxy graph (g_00492910, g_00492fe0)", () => {
  it("round half to even like x87 fistp", () => {
    expect([0.5, 1.5, 2.5, 2.4, 2.6].map(roundEven)).toEqual([0, 2, 2, 2, 3]);
  });
  it("star list is in file order (native dump); links are symmetric, unique, head-inserted", () => {
    const g = buildGalaxy(scn);
    expect(g.stars.map((s) => s.id)).toEqual(scn.stars.map((_, i) => i));
    const n = g.stars.reduce((a, s) => a + s.links.length, 0);
    const pairs = new Set(scn.tunnels.map((t) => Math.min(t.a, t.b) + "," + Math.max(t.a, t.b)));
    expect(n).toBe(pairs.size * 2);
    for (const s of g.stars) {
      for (const l of s.links) {
        const back = l.star.links.find((x) => x.star === s);
        expect(back?.dist).toBe(l.dist);
      }
    }
    // head insertion: the last connect line touching a star is its first link
    const t = scn.tunnels;
    const last = [...t].reverse().find((x) => x.a === 0 || x.b === 0)!;
    expect(g.stars.find((s) => s.id === 0)!.links[0].star.id).toBe(last.a === 0 ? last.b : last.a);
  });
  it.each(["Tryptophan", "Peptide", "Polypeptide", "HoldTheSirius"])(
    "derives missing tunnel lengths from coordinates in %s",
    (name) => {
      const scenario = parseScenarioFull(readFileSync(resolve(__dirname, `../../../../public/json/scenarios/${name}.scn.json`)));
      const g = buildGalaxy(scenario);
      const lengths = g.stars.flatMap((star) => star.links.map((link) => link.dist));
      expect(Math.min(...lengths)).toBeGreaterThan(0);
      expect(g.linkStats.mean).toBeCloseTo(2000);
      if (name === "Tryptophan") {
        expect(lengths).toEqual(Array(64).fill(2000));
      }
    },
  );
  it("Star::Normalize link statistics match DAT_005a727c / DAT_005a950c / DAT_005a9510", () => {
    const g = buildGalaxy(scn);
    expect(g.linkStats.min).toBe(0x495);
    expect(g.linkStats.max).toBe(0xdfe);
    expect(g.linkStats.mean).toBeCloseTo(2000, 9);
    // the farthest star ends on the radius 5000 sphere (g_00494130)
    expect(Math.max(...g.stars.map((s) => Math.hypot(s.x, s.y, s.z)))).toBeCloseTo(5000, 6);
  });
});
