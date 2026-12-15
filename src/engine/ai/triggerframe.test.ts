// Repro for a script VM throw (vm/interp.ts `cell`): a trigger body that assigns an attribute through a local object reference runs
// outside any method frame. Native logs "Local variable ID is out of range." and uses a dummy cell; the VM throws, which stops the AI step.
// Found by a 20-year soak of this save (seed 5): it throws at tick 883. `it.fails` documents the open bug; once the VM follows native
// (empty frame / dummy cell), this test passes, so change `it.fails` to `it`.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../index";
import { loadNativeSave } from "../../../tools/native-save/nativeSave";
import type { Equip } from "../../game/equip";
import { installScriptData } from "./vmhost";
import { readScriptText } from "./vm/scriptFile";

const equip = JSON.parse(readFileSync(resolve(__dirname, "../../../public/json/design/equip.json"), "utf8")) as Equip[];
const slot = (dir: string) => {
  const base = resolve(__dirname, "../../../tools/native-save/fixtures", dir);
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  return files;
};

describe("script trigger outside a method frame (native_save3a, seed 5)", () => {
  it("runs to tick 900 without a VM error", () => {
    installScriptData({ text: readScriptText() });
    try {
      const e = createEngine({
        ...loadNativeSave(slot("native_save3a"), 5, equip).init,
        ai: true,
      });
      for (let tick = 1; tick <= 900; tick++) {
        for (let guard = 0; ; guard++) {
          const d = e.snapshot().dialog;
          if (!d || guard > 50) {
            break;
          }
          e.dispatch({
            type: "answerDialog",
            choice: d.waitForChoice ? d.options[0].value : 0,
          });
        }
        const battle = e.pendingBattle?.();
        if (battle) {
          battle.command({ type: "start" });
          e.dispatch({
            type: "battleResult",
            result: battle.step(10000).result!,
          });
        } // the player's fight is played out by the sim
        const r = e.dispatch({ type: "advanceTick" });
        expect(r.ok, `tick ${tick}: ${JSON.stringify(r)}`).toBe(true);
      }
    } finally {
      installScriptData(null);
    }
  }, 60000);
});
