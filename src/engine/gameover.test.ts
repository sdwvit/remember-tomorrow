// Victory and failure (native 0049ffa0 verdict, main loop 004bf510 states 4 / 5): the engine records the outcome and stops time.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "./index";
import { loadNativeSave } from "../../tools/native-save/nativeSave";
import type { Equip } from "../game/equip";
import { installScriptData } from "./ai/vmhost";
import { type Galaxy } from "./ai/model";
import { EMPIRE_COUNT } from "./races";
import { validateWinConditions, type WinCondition } from "./winConditions";
import { readScriptText } from "./ai/vm/scriptFile";

const equip = JSON.parse(readFileSync(resolve(__dirname, "../../public/json/design/equip.json"), "utf8")) as Equip[];
const slot = (dir: string) => {
  const base = resolve(__dirname, "../../tools/native-save/fixtures", dir);
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  return files;
};
const fresh = (winConditions?: WinCondition[]) => {
  installScriptData({ text: readScriptText() });
  const e = createEngine({
    ...loadNativeSave(slot("native_save3a"), 5, equip).init,
    ai: true,
    ...(winConditions ? { winConditions } : {}),
  });
  return { e, g: e.debugGalaxy!()! };
};
const dropPresence = (g: Galaxy, keep: (empire: number) => boolean): void => {
  for (const star of g.stars) {
    for (let e = 0; e < EMPIRE_COUNT; e++) {
      if (!keep(e)) {
        star.presence.delete(e);
      }
    }
  }
};

describe("game over", () => {
  it("goes on while everyone has a presence", () => {
    const { e } = fresh();
    expect(e.gameOver!()).toBeNull();
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBeNull();
    expect(e.snapshot().gameOver).toBeUndefined();
  });
  it("failure: the player lost every star presence; time stops", () => {
    const { e, g } = fresh();
    dropPresence(g, (empire) => empire !== g.player);
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBe("failure");
    expect(e.snapshot().gameOver).toBe("failure");
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(false);
  });
  it("victory: the player is the only empire left", () => {
    const { e, g } = fresh();
    dropPresence(g, (empire) => empire === g.player);
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBe("victory");
    expect(e.snapshot().gameOver).toBe("victory");
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(false);
  });
  it("conquest is the default and can be listed; with no condition the game is not won (non-native option)", () => {
    for (const list of [undefined, ["conquest" as const]]) {
      const { e, g } = fresh(list);
      dropPresence(g, (empire) => empire === g.player);
      e.dispatch({ type: "advanceTick" });
      expect(e.gameOver!()).toBe("victory");
    }
    const { e, g } = fresh([]);
    dropPresence(g, (empire) => empire === g.player);
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBeNull();
    const lost = fresh([]);
    dropPresence(lost.g, (empire) => empire !== lost.g.player);
    lost.e.dispatch({ type: "advanceTick" });
    expect(lost.e.gameOver!()).toBe("failure"); // failure does not depend on the options
  });
  it("is validated and saved", () => {
    expect(validateWinConditions(["conquest", "conquest"])).toEqual({
      ok: true,
      conditions: ["conquest"],
    });
    expect(validateWinConditions(["alliance"]).ok).toBe(false);
    expect(() => fresh(["nope" as WinCondition])).toThrow(/winConditions/);
    expect(fresh([]).e.save().winConditions).toEqual([]);
    expect(fresh().e.save().winConditions).toBeUndefined();
  });
});
