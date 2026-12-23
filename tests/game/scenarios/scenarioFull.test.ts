import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseScenarioFull } from "../../../src/game/scenarios/scenarioFull";

const load = (f: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../../public/json/scenarios/${f.replace(/\.scn$/i, ".scn.json")}`, import.meta.url)),
  );

describe("parseScenarioFull", () => {
  const k = parseScenarioFull(load("TheKingOnAHill.SCN"));
  it("counts for TheKingOnAHill.SCN", () => {
    expect(k.stars).toHaveLength(41);
    expect(k.stars.reduce((n, s) => n + s.planets.length, 0)).toBe(50);
    expect(k.tunnels).toHaveLength(92);
    expect(k.races).toHaveLength(9);
    expect(k.warnings).toEqual([]);
  });
  it("first star and globals", () => {
    expect(k.stars[0]).toMatchObject({
      name: "Epsilon Leonis",
      type: "Yellow dwarf",
      visited: ["Urgans"],
    });
    expect(k.stars[0].x).toBeCloseTo(-1529.094196, 6);
    expect(k.stars[0].planets).toEqual([
      { type: "Rich", n: 2, owner: "Urgans" },
    ]);
    expect(k.tunnels[0]).toEqual({ a: 0, b: 1, cost: 2347 });
    expect(k.playerRace).toBe("Humans");
    expect(k.settings.Scale).toBe("0.039573");
  });
  it("parses every shipped scenario without warnings", () => {
    for (const f of [
      "Split2",
      "Cylinder",
      "TheKingOnAHill",
      "Peptide",
      "Polypeptide",
      "HoldTheSirius",
      "Sphere",
      "Blitz",
      "Tryptophan",
    ]) {
      const s = parseScenarioFull(load(`${f}.SCN`));
      expect(s.warnings, f).toEqual([]);
      expect(s.stars.length, f).toBeGreaterThan(0);
    }
  });
});
