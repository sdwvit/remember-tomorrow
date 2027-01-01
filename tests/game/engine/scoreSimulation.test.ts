import { readFileSync, writeSync } from "node:fs";
import { expect, it } from "vitest";
import { createEngine } from "../../../src/game/engine";
import { stepsPerSecond, SPEED_FRAMES } from "../../../src/game/engine/types";
import { empireScores } from "../../../src/game/engine/score";
import { installScriptData } from "../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../src/game/engine/ai/vm/scriptFile";

// RT_SCORE_REPORT=1 npx vitest run tests/game/engine/scoreSimulation.test.ts
// Count running time only. The player gives no economic or fleet orders, takes the
// first dialog option and retreats from battles. AI totals are the active players' proxy.
const perMinute = 60 * stepsPerSecond(SPEED_FRAMES.length - 1);
const minutes = 15;
// These seeds let the unattended player survive to the end of the observation period.
it.runIf(process.env.RT_SCORE_REPORT === "1").each([
  { scenario: "Sphere", seed: 2 },
  { scenario: "Peptide", seed: 5 },
  { scenario: "Tryptophan", seed: 5 },
])(
  "reports $scenario scores for 15 minutes at full speed",
  ({ scenario, seed }) => {
    installScriptData({ text: readScriptText() });
    const engine = createEngine({
      scenario: new Uint8Array(readFileSync(`public/json/scenarios/${scenario}.scn.json`)),
      seed,
      ai: true,
      newGameTick: true,
      winConditions: [],
    });
    const galaxy = engine.debugGalaxy!()!;
    const start = engine.snapshot().date.tick;
    for (let step = 1; step <= minutes * perMinute; step++) {
      while (engine.dialogOpen?.()) {
        const dialog = engine.snapshot().dialog!;
        expect(engine.dispatch({ type: "answerDialog", choice: dialog.options[0]?.value ?? 0 }).ok).toBe(true);
      }
      while (engine.pendingBattle?.()) {
        const battle = engine.pendingBattle()!;
        battle.command({ type: "retreat" });
        const { result } = battle.step(200000);
        if (!result) {
          throw new Error("Battle did not finish");
        }
        expect(engine.dispatch({ type: "battleResult", result }).ok).toBe(true);
      }
      const result = engine.dispatch({ type: "advanceStep" });
      if (!result.ok) {
        throw new Error(result.error.message);
      }
      if (step % perMinute === 0) {
        const scores = empireScores(galaxy);
        const ai = scores
          .filter(
            (_, i) =>
              i !== galaxy.player && galaxy.races[i].present && galaxy.stars.some((star) => star.presence.has(i)),
          )
          .map((score) => score.total)
          .sort((a, b) => b - a);
        expect(ai.length).toBeGreaterThan(0);
        expect(scores.every((score) => Number.isSafeInteger(score.total))).toBe(true);
        expect(engine.snapshot().date.tick - start).toBe(step);
        writeSync(
          1,
          JSON.stringify({ scenario, seed, minutes: step / perMinute, idlePlayer: scores[galaxy.player].total, ai }) +
            "\n",
        );
      }
    }
  },
  240000,
);
