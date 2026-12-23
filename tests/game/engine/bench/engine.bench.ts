// Engine speed benchmarks, to catch slowdowns: `npm run bench`. Each sample plays the same steps from the same saved game: the engines are restored
// before the timed runs (the `setup` hook), so a sample measures the steps alone.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { resolve } from "node:path";
import { bench, describe } from "vitest";
import { createEngine, restoreEngine } from "../../../../src/game/engine/index";
import type { Engine } from "../../../../src/game/engine/types";
import { installScriptData } from "../../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../../src/game/engine/ai/vm/scriptFile";

type Saved = ReturnType<Engine["save"]>;

const STEPS = 300;
const SAMPLES = 5;
// exactly SAMPLES timed runs after one warm-up run (tinybench otherwise repeats until a time budget is spent)
const OPTIONS = { iterations: SAMPLES, time: 0, warmupIterations: 1, warmupTime: 0 };

installScriptData({ text: readScriptText() }); // the AI script, as the game loads it

const advance = (e: Engine, steps: number): void => {
  for (let i = 0; i < steps; i++) {
    const r = e.dispatch({ type: "advanceStep" });
    if (!r.ok) {
      throw new Error(r.error.message);
    }
  }
};

/** A game saved by the player in the browser (a save slot record, gzipped): the engine save is its payload.engine. */
const playerSave = (file: string): Saved =>
  JSON.parse(gunzipSync(readFileSync(resolve(__dirname, "saves", file))).toString()).payload.engine as Saved;

/** A new game of a bundled scenario, saved after `warmup` steps. */
const scenarioSave = (scenario: string, warmup: number): Saved => {
  const e = createEngine({
    scenario: new Uint8Array(readFileSync(resolve(__dirname, `../../../../public/json/scenarios/${scenario}.scn.json`))),
    seed: 5,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
  });
  advance(e, warmup);
  return JSON.parse(JSON.stringify(e.save())) as Saved;
};

/** A bench of STEPS steps from the save `make` returns (made once, on first use: bench mode runs no beforeAll hooks). */
const stepsFrom = (name: string, make: () => Saved) => {
  let saved: Saved | undefined;
  let ready: Engine[] = [];
  bench(name, () => advance(ready.pop() ?? restoreEngine(saved!), STEPS), {
    ...OPTIONS,
    setup: () => {
      saved ??= make();
      ready = Array.from({ length: SAMPLES + 1 }, () => restoreEngine(saved!));
    },
  });
};

describe(`${STEPS} game steps`, () => {
  // the lagging game of 2026-12-18: a late game of a custom Europe map with many fleets, planets and script triggers
  stepsFrom("player save: Europe, late game", () => playerSave("europe-late.slot.json.gz"));
  stepsFrom("The King on a Hill, after 1500 steps", () => scenarioSave("TheKingOnAHill", 1500));
});
