// End-to-end run of the ported AI on a new KING game, ai switched on. Behavioural checks only (no native comparison).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../../../../src/game/engine/index";
import { installScriptData } from "../../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../../src/game/engine/ai/vm/scriptFile";

// A month, answering every script conversation that opens with its first option (a player clicking through; the conversation blocks the clock like native 0044ef60).
const tick = (e: ReturnType<typeof createEngine>): boolean => {
  for (let guard = 0; guard < 50; guard++) {
    const d = e.snapshot().dialog;
    if (d) {
      if (
        !e.dispatch({
          type: "answerDialog",
          choice: d.waitForChoice ? d.options[0].value : 0,
        }).ok
      ) {
        return false;
      }
      continue;
    }
    return e.dispatch({ type: "advanceTick" }).ok;
  }
  return false;
};

describe("AI end to end on the KING scenario (new game)", () => {
  it("runs a year", () => {
    const e = createEngine({
      scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
      seed: 7,
      ai: true,
    });
    for (let month = 0; month < 12; month++) {
      expect(tick(e)).toBe(true);
    }
    expect(e.debugGalaxy!()!.serial).toBeGreaterThan(0);
  });
});

describe("AI end to end with the race scripts (rtq.gen)", () => {
  it("runs a year on KING with the VM answering", () => {
    installScriptData({ text: readScriptText() });
    try {
      const k = createEngine({
        scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
        seed: 7,
        ai: true,
      });
      for (let month = 0; month < 12; month++) {
        expect(tick(k)).toBe(true);
      }
    } finally {
      installScriptData(null);
    }
  });
});
