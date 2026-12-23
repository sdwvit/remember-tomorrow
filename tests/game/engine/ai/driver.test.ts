import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import {} from "../../../../src/game/engine/ai/model";
import { runAiDriver, resetAiState } from "../../../../src/game/engine/ai/driver";
import type { AiCtx } from "../../../../src/game/engine/ai/aictx";

const galaxy = () =>
  buildGalaxy(parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))), [], 6);

describe("AI driver (0049ffa0) and AI state reset (004a01d0)", () => {
  it("runs the turn of every empire with presence except the player, kills the others", () => {
    const g = galaxy();
    const present = Array.from({ length: 9 }, (_, e) => g.stars.some((s) => s.presence.has(e)));
    const turns: number[] = [],
      killed: number[] = [];
    const result = runAiDriver({ g } as unknown as AiCtx, {
      empireTurn: (_c, e) => turns.push(e),
      killRace: (e) => killed.push(e),
    });
    expect(turns).toEqual(present.flatMap((p, e) => (p && e !== g.player ? [e] : [])));
    if (!present[g.player]) {
      expect(result.playerEliminated).toBe(true);
    } else {
      expect(killed).toEqual(present.flatMap((p, e) => (p ? [] : [e])));
      expect(result.lastEmpireStanding).toBe(present.filter(Boolean).length === 1);
    }
    expect(g.starList).toBeNull();
  });
  it("resetAiState empties plans, invasions and the serial", () => {
    const g = galaxy();
    g.serial = 9;
    g.ai[1].plans.q0.push({} as never);
    resetAiState(g);
    expect(g.serial).toBe(0);
    expect(g.ai[1].plans.q0).toEqual([]);
  });
});
