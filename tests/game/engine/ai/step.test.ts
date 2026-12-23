import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine, restoreEngine } from "../../../../src/game/engine/index";
import { StepTable, STEP_ORDER, stepWhen } from "../../../../src/game/engine/ai/step";
import { MsvcRng } from "../../../../src/game/engine/rng";

const king = new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));

describe("per-step clock (g_004a0e50)", () => {
  it("runs the native calls in native order with their native conditions", () => {
    const t = new StepTable(),
      seen: string[] = [];
    for (const a of STEP_ORDER) {
      t.register(a, () => seen.push(a));
    }
    t.run({ tick: 0x2b, phase: 1, rng: new MsvcRng(1) }); // 0x2b & 0xf == 0xb
    expect(seen).toEqual(["004a0d20", "0042ccf0", "0048bb80", "004adb10", "0049ffa0"]);
    seen.length = 0;
    t.run({ tick: 0x30, phase: 0, rng: new MsvcRng(1) }); // 0x30 % 0x30 == 0
    expect(seen).toEqual(["0042ccf0", "0048bf50", "0048bb80", "004adb10", "0049ffa0"]);
    seen.length = 0;
    t.run({ tick: 13, phase: 3, rng: new MsvcRng(1) });
    expect(seen).toEqual(["0042ccf0", "0048bb80", "0044bbc0", "004adb10", "0049ffa0"]);
    expect(stepWhen["0048bf50"]({ tick: 47, phase: 7, rng: new MsvcRng(1) })).toBe(false);
  });
  it("10 advanceStep == one advanceTick (same snapshot, same rand() count), and replay keeps working", () => {
    const a = createEngine({ scenario: king, seed: 1 }),
      b = createEngine({ scenario: king, seed: 1 });
    for (let m = 0; m < 3; m++) {
      expect(a.dispatch({ type: "advanceTick" }).ok).toBe(true);
      for (let i = 0; i < 10; i++) {
        expect(b.dispatch({ type: "advanceStep" }).ok).toBe(true);
      }
      expect(b.snapshot().date).toEqual(a.snapshot().date);
      expect(b.debugDump!().rngDraws).toBe(a.debugDump!().rngDraws);
      expect(b.debugDump!().planets).toEqual(a.debugDump!().planets);
    }
    const r = restoreEngine(JSON.parse(JSON.stringify(b.save())));
    expect(r.debugDump!().rngDraws).toBe(b.debugDump!().rngDraws);
    expect(r.snapshot().date).toEqual(b.snapshot().date);
  });
  it("a partial month: advanceTick finishes the month", () => {
    const e = createEngine({ scenario: king, seed: 1 });
    for (let i = 0; i < 4; i++) {
      e.dispatch({ type: "advanceStep" });
    }
    e.dispatch({ type: "advanceTick" });
    expect(e.snapshot().date.tick % 10).toBe(0);
  });
});
