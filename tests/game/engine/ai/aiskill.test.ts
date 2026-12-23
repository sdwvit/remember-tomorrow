// The menu difficulty reaches the AI (native: menu button 0 / 1 / 2 -> DAT_004dd17f = AISkill), survives a save / restore, and a restored engine still runs the AI.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine, restoreEngine } from "../../../../src/game/engine/index";
import type { AiSkill } from "../../../../src/game/engine/types";

const king = new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));
const make = (aiSkill?: AiSkill) =>
  createEngine({
    scenario: king,
    seed: 5,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
    ...(aiSkill === undefined ? {} : { aiSkill }),
  });

describe("AI difficulty of a new game", () => {
  it("easy, normal and hard set the AI skill; the default is normal", () => {
    expect(make(0).debugGalaxy!()!.aiSkill).toBe(0);
    expect(make(1).debugGalaxy!()!.aiSkill).toBe(1);
    expect(make(2).debugGalaxy!()!.aiSkill).toBe(2);
    expect(make().debugGalaxy!()!.aiSkill).toBe(1);
  });
  it("a saved game restores with the AI on and the same skill", () => {
    const e = make(2);
    for (let i = 0; i < 5; i++) {
      e.dispatch({ type: "advanceTick" });
    }
    const saved = JSON.parse(JSON.stringify(e.save()));
    expect(saved.ai).toBe(true);
    const back = restoreEngine(saved);
    expect(back.debugGalaxy!()).not.toBeNull();
    expect(back.debugGalaxy!()!.aiSkill).toBe(2);
    expect(back.snapshot()).toEqual(e.snapshot());
  });
  it("a save from before the ai flag existed restores with the AI on", () => {
    const saved = JSON.parse(JSON.stringify(make(1).save()));
    delete saved.ai;
    delete saved.aiSkill;
    expect(restoreEngine(saved).debugGalaxy!()).not.toBeNull();
  });
  it("an engine made without the AI restores without it", () => {
    const e = createEngine({
      scenario: king,
      seed: 5,
      newGameTick: true,
      playerRace: "Humans",
    });
    const saved = JSON.parse(JSON.stringify(e.save()));
    expect(saved.ai).toBe(false);
    expect(restoreEngine(saved).debugGalaxy!()).toBeFalsy();
  });
});
