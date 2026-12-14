// End to end: the player's fleet meets a hostile one at a star during the AI turn, the engine parks a battle, the player plays it and the losses reach the fleets.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../index";
import { loadNativeSave } from "../../game/nativeSave";
import { parseEquip } from "../../game/equip";
import { installScriptData } from "../ai/vmhost";
import { readScriptText } from "../ai/vm/scriptFile";

const equip = parseEquip(
  new Uint8Array(
    readFileSync(resolve(__dirname, "../../../../game/equip.all")),
  ),
);
const slot = (dir: string) => {
  const base = resolve(__dirname, "../../game/fixtures", dir);
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(
      b.byteOffset,
      b.byteOffset + b.byteLength,
    ) as ArrayBuffer;
  }
  return files;
};

describe("interactive battle (native_save3a, seed 5)", () => {
  it("parks a battle, blocks time, and applies the result to the fleets", () => {
    installScriptData({ text: readScriptText() });
    try {
      const e = createEngine({
        ...loadNativeSave(slot("native_save3a"), 5, equip).init,
        ai: true,
      });
      const g = e.debugGalaxy!()!;
      let session = null as ReturnType<NonNullable<typeof e.pendingBattle>>;
      for (let tick = 1; tick <= 900 && !session; tick++) {
        for (let guard = 0; guard < 50; guard++) {
          const d = e.snapshot().dialog;
          if (!d) break;
          e.dispatch({
            type: "answerDialog",
            choice: d.waitForChoice ? d.options[0].value : 0,
          });
        }
        e.dispatch({ type: "advanceTick" });
        session = e.pendingBattle!();
      }
      expect(
        session,
        "a battle with the player within 75 game years",
      ).not.toBeNull();
      const blocked = e.dispatch({ type: "advanceTick" });
      expect(blocked.ok).toBe(false);
      const before = g.stars.flatMap((s) => s.fleets).length;
      const view = session!.view();
      expect(view.ships.some((s) => s.side === "player")).toBe(true);
      expect(view.ships.some((s) => s.side === "enemy")).toBe(true);
      session!.command({ type: "start" });
      session!.command({ type: "pause", paused: false });
      const result = session!.step(10000).result;
      expect(result).not.toBeNull();
      const done = e.dispatch({ type: "battleResult", result: result! });
      expect(done.ok).toBe(true);
      expect(e.pendingBattle!()).toBeNull();
      expect(e.dispatch({ type: "battleResult", result: result! }).ok).toBe(
        false,
      );
      if (result!.outcome === "won")
        expect(g.stars.flatMap((s) => s.fleets).length).toBeLessThan(before);
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    } finally {
      installScriptData(null);
    }
  }, 60000);
  it("a retreat sends the player's fleets away from the star", () => {
    installScriptData({ text: readScriptText() });
    try {
      const e = createEngine({
        ...loadNativeSave(slot("native_save3a"), 5, equip).init,
        ai: true,
      });
      const g = e.debugGalaxy!()!;
      for (let tick = 1; tick <= 900; tick++) {
        for (let guard = 0; guard < 50; guard++) {
          const d = e.snapshot().dialog;
          if (!d) break;
          e.dispatch({
            type: "answerDialog",
            choice: d.waitForChoice ? d.options[0].value : 0,
          });
        }
        const session = e.pendingBattle!();
        if (session) {
          if (!session.view().canRetreat) {
            session.command({ type: "start" });
            e.dispatch({
              type: "battleResult",
              result: session.step(10000).result!,
            });
            continue;
          }
          const star = g.stars.find((s) => s.name === session.view().starName)!;
          session.command({ type: "retreat" });
          const result = session.view().result!;
          expect(result.outcome).toBe("retreated");
          expect(e.dispatch({ type: "battleResult", result }).ok).toBe(true);
          const stillStanding = star.fleets.filter(
            (f) =>
              f.owner === g.player &&
              f.route.length === 0 &&
              f.groups.length > 0,
          );
          expect(stillStanding).toEqual([]); // each retreated fleet is on its way, or gone
          return;
        }
        e.dispatch({ type: "advanceTick" });
      }
    } finally {
      installScriptData(null);
    }
  }, 60000);
});
