import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine } from "../../../../src/game/engine/index";

describe("a new game with the AI", () => {
  it("builds ships for four years: no item of an unknown type, fleets appear, the fleet walk survives merges", () => {
    const e = createEngine({
      scenario: readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
      seed: 5,
      newGameTick: true,
      ai: true,
      playerRace: "Humans",
    });
    const g = e.debugGalaxy!()!;
    for (let i = 0; i < 480; i++) {
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    }
    expect(g.planets.some((p) => p.items.some((it) => Number.isNaN(it.type)))).toBe(false); // designs made in the game carry their body id (ship order type = bodyId + 1000)
    expect(g.fleets.length).toBeGreaterThan(0);
  }, 60000);
});
