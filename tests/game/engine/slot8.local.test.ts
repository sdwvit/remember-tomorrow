import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { restoreEngine } from "../../../src/game/engine";
import { installScriptData } from "../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../src/game/engine/ai/vm/scriptFile";

it("restores slot 8 and advances 100 steps", () => {
  installScriptData({ text: readScriptText() });
  const save = gunzipSync(readFileSync("tests/game/engine/bench/saves/europe-late.slot.json.gz"));
  const engine = restoreEngine(JSON.parse(save.toString()).payload.engine);
  expect(engine.snapshot().fleets.length).toBeGreaterThan(0);
  for (let i = 0; i < 100; i++) {
    expect(engine.dispatch({ type: "advanceStep" }).ok).toBe(true);
  }
}, 30000);
