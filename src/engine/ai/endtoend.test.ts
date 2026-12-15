// First end-to-end run of the ported AI: a native save in progress, ai switched on, a few game months. Behavioural checks only (no native comparison).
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

describe("AI end to end on native_save8", () => {
  it("runs two game years: the AI empires take turns, plan and move fleets, nothing throws", () => {
    const n = loadNativeSave(slot("native_save8"), 7, equip);
    const e = createEngine({ ...n.init, ai: true });
    const g = e.debugGalaxy!()!;
    const before = {
      fleets: g.fleets.filter((f) => f.owner < 9).length,
      plans: g.ai.reduce(
        (k, a) => k + a.plans.q0.length + a.plans.q1.length + a.plans.q2.length + a.plans.q3.length,
        0,
      ),
    };
    for (let month = 0; month < 24; month++) {
      expect(tick(e)).toBe(true);
    }
    const turns = g.ai.filter((a, i) => i !== g.player && g.races[i].present && a.cooldown > 0).length;
    console.log("AI e2e", {
      before,
      after: {
        fleets: g.fleets.filter((f) => f.owner < 9).length,
        serial: g.serial,
      },
      turns,
    });
    expect(turns).toBeGreaterThan(0);
  });
});

describe("AI end to end on the KING scenario (new game)", () => {
  it("runs a year", () => {
    const e = createEngine({
      scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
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
  it("runs two years on native_save8 and a year on KING with the VM answering", () => {
    installScriptData({ text: readScriptText() });
    try {
      const n = loadNativeSave(slot("native_save8"), 7, equip);
      const e = createEngine({ ...n.init, ai: true });
      for (let month = 0; month < 24; month++) {
        expect(tick(e)).toBe(true);
      }
      const k = createEngine({
        scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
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
