import { describe, expect, it } from "vitest";
import { kingEconomy } from "../../../../tools/native-save/fixtures/king/kingEconomy";
import { loadPlanet, loadTables, type EconSnapshot } from "../../../../src/game/engine/economy/state";
import { tickPlanetOutput } from "../../../../src/game/engine/economy/tickOutput";
import { monthlyGrowth, MONTHS_PER_YEAR, planetStats } from "../../../../src/game/engine/economy/planetStats";

const econ = kingEconomy;

describe("planetStats (native 00425730)", () => {
  it("monthlyGrowth equals the population change of one real tick, on every planet of KING", () => {
    let grew = 0;
    for (const j of econ.planets) {
      const t = loadTables(econ);
      const p = loadPlanet(j);
      if (p.empire >= 9) {
        continue;
      }
      const predicted = monthlyGrowth(t, p, econ.localEmpire);
      const before = p.getF(0x5c);
      tickPlanetOutput(t, [p], econ.localEmpire);
      expect(p.getF(0x5c) - before).toBeCloseTo(predicted, 9);
      if (predicted > 0) {
        grew++;
      }
    }
    expect(grew).toBeGreaterThan(0);
  });
  it("per year is 12 months; numbers are truncated ints", () => {
    const t = loadTables(econ);
    const p = loadPlanet(econ.planets.find((q) => q.items.length > 0)!);
    const s = planetStats(t, p, econ.localEmpire);
    expect(s.populationPerYear).toBeCloseTo(monthlyGrowth(t, p, econ.localEmpire) * MONTHS_PER_YEAR, 9);
    expect(
      Number.isInteger(s.population) &&
        Number.isInteger(s.workers) &&
        Number.isInteger(s.production) &&
        Number.isInteger(s.science),
    ).toBe(true);
  });
});
