// RT-199: a save is a state snapshot. Run a game, save, restore: the restored state equals the live one, and both go on the same way.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEngine, restoreEngine } from "../index";
import type { Engine } from "../types";
import { installScriptData } from "../ai/vmhost";
import { readScriptText } from "../ai/vm/scriptFile";

const scenario = () =>
  new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")));
const advance = (e: Engine, steps: number) => {
  for (let i = 0; i < steps; i++) {
    const r = e.dispatch({ type: "advanceStep" });
    if (!r.ok) {
      throw new Error(r.error.message);
    }
  }
};
/** The whole state as the snapshot writes it: equal graphs mean equal games. */
const stateOf = (e: Engine) => JSON.stringify(e.save().state);

describe("state snapshot save", () => {
  beforeAll(() => installScriptData({ text: readScriptText() }));
  afterAll(() => installScriptData(null));

  const live = () => {
    const e = createEngine({ scenario: scenario(), seed: 5, newGameTick: true, ai: true, playerRace: "Humans" });
    advance(e, 400);
    return e;
  };

  it("restores without replaying the log", () => {
    const e = live();
    const saved = JSON.parse(JSON.stringify(e.save()));
    expect(saved.state).toBeDefined();
    const back = restoreEngine({ ...saved, commands: saved.commands.slice(0, 1) }); // a log that could not rebuild the game
    expect(back.snapshot()).toEqual(e.snapshot());
  });

  it("the restored state equals the live state at the save point", () => {
    const e = live();
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(stateOf(back)).toBe(stateOf(e));
  });

  it("the restored game goes on exactly like the live one", () => {
    const e = live();
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    advance(e, 300);
    advance(back, 300);
    expect(stateOf(back)).toBe(stateOf(e));
    expect(back.snapshot()).toEqual(e.snapshot());
  });

  it("a save of another snapshot version restores from its command log", () => {
    const e = live();
    const saved = JSON.parse(JSON.stringify(e.save()));
    saved.state.version = 0;
    expect(stateOf(restoreEngine(saved))).toBe(stateOf(e));
  });

  it("a save made while the script waits on a conversation carries the log only", () => {
    const e = live();
    expect(e.save().state).toBeDefined();
    const opened = Array.from({ length: 9 }, (_, race) => race).some((race) => {
      e.dispatch({ type: "talkTo", race });
      return !!e.snapshot().dialog;
    });
    expect(opened).toBe(true);
    const saved = e.save();
    expect(saved.state).toBeUndefined();
    expect(saved.commands.length).toBeGreaterThan(0);
  });
});
