// End to end: the player's fleet meets a hostile one at a star during the AI turn, the engine parks a battle, the player plays it and the losses reach the fleets.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine, restoreEngine } from "../index";
import { loadNativeSave } from "../../../tools/native-save/nativeSave";
import type { Equip } from "../../game/equip";
import { installScriptData } from "../ai/vmhost";
import { readScriptText } from "../ai/vm/scriptFile";
import { fillNativeTanks } from "./nativeTanks.testutil";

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

describe("interactive battle (native_save3a, seed 5)", () => {
  it("parks a battle, blocks time, and applies the result to the fleets", () => {
    installScriptData({ text: readScriptText() });
    try {
      const init = loadNativeSave(slot("native_save3a"), 5, equip).init;
      const e = createEngine({ ...init, ai: true });
      const g = e.debugGalaxy!()!;
      fillNativeTanks(g, init.aiSave!.designs); // the save's AI designs list no tanks: give them their stored range, so the AI travels as it did natively
      let session = null as ReturnType<NonNullable<typeof e.pendingBattle>>;
      for (let tick = 1; tick <= 1200 && !session; tick++) {
        for (let guard = 0; guard < 50; guard++) {
          const d = e.snapshot().dialog;
          if (!d) {
            break;
          }
          e.dispatch({
            type: "answerDialog",
            choice: d.waitForChoice ? d.options[0].value : 0,
          });
        }
        e.dispatch({ type: "advanceTick" });
        session = e.pendingBattle!();
      }
      expect(session, "a battle with the player within 100 game years").not.toBeNull();
      const blocked = e.dispatch({ type: "advanceTick" });
      expect(blocked.ok).toBe(false);
      // a save made while the battle waits is the state just before it: a full state (no log replay), and its load sets the same fight up again
      const saved = e.save();
      expect(saved.state).toBeDefined();
      const back = restoreEngine(saved).pendingBattle!();
      expect(back).not.toBeNull();
      const pick = (v: typeof view) => v.ships.map((s) => [s.name, s.side, s.pos.x, s.pos.y, s.hp]);
      const view = session!.view();
      expect(pick(back!.view())).toEqual(pick(view));
      // a save made before the setup kept the opponent's retreat link: the restore picks it again
      type Dump = { opponentRetreat: unknown };
      const dumpBattle = () => (globalThis as unknown as { dumpBattle(): Dump }).dumpBattle();
      const link = dumpBattle().opponentRetreat;
      expect(link).not.toBeNull();
      const old = JSON.parse(JSON.stringify(saved)) as typeof saved;
      const setup = (old.state!.graph as { objs: { o?: Record<string, unknown> }[] }).objs.find(
        (o) => o.o && "opponentRetreat" in o.o && "playerAttacked" in o.o,
      )!;
      delete setup.o!.opponentRetreat;
      expect(restoreEngine(old).pendingBattle!()).not.toBeNull();
      expect(dumpBattle().opponentRetreat).toEqual(link);
      const before = g.stars.flatMap((s) => s.fleets).length;
      expect(view.ships.some((s) => s.side === "player")).toBe(true);
      expect(view.ships.some((s) => s.side === "enemy")).toBe(true);
      session!.command({ type: "start" });
      session!.command({ type: "pause", paused: false });
      const result = session!.step(10000).result;
      expect(result).not.toBeNull();
      const done = e.dispatch({ type: "battleResult", result: result! });
      expect(done.ok).toBe(true);
      expect(e.pendingBattle!()).toBeNull();
      expect(e.dispatch({ type: "battleResult", result: result! }).ok).toBe(false);
      if (result!.outcome === "won") {
        expect(g.stars.flatMap((s) => s.fleets).length).toBeLessThan(before);
      }
      // the fleets the fight killed (owner 9, no groups) leave the global list at once: a save made now has no ghost fleet at the star
      expect(g.fleets.filter((f) => f.owner === 9)).toEqual([]);
      expect(e.snapshot().fleets.filter((f) => f.owner === 9)).toEqual([]);
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    } finally {
      installScriptData(null);
    }
  }, 60000);
  it("a retreat sends the player's fleets away from the star", () => {
    installScriptData({ text: readScriptText() });
    try {
      const init = loadNativeSave(slot("native_save3a"), 5, equip).init;
      const e = createEngine({ ...init, ai: true });
      const g = e.debugGalaxy!()!;
      fillNativeTanks(g, init.aiSave!.designs); // the save's AI designs list no tanks: give them their stored range, so the AI travels as it did natively
      for (let tick = 1; tick <= 1200; tick++) {
        for (let guard = 0; guard < 50; guard++) {
          const d = e.snapshot().dialog;
          if (!d) {
            break;
          }
          e.dispatch({
            type: "answerDialog",
            choice: d.waitForChoice ? d.options[0].value : 0,
          });
        }
        // the player's ships get the range to take the retreat link (sides.ts canRetreat), so the retreat has ships to fly off the field
        for (const f of g.fleets) {
          if (f.owner === g.player) {
            for (const gr of f.groups) {
              gr.design.range = Math.max(gr.design.range ?? 0, 1e6);
            }
          }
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
          session.command({ type: "start" });
          session.command({ type: "pause", paused: false });
          session.command({ type: "retreat" });
          const result = session.step(10000).result!;
          expect(result.outcome).toBe("retreated");
          expect(e.dispatch({ type: "battleResult", result }).ok).toBe(true);
          const stillStanding = star.fleets.filter(
            (f) => f.owner === g.player && f.route.length === 0 && f.groups.length > 0,
          );
          expect(stillStanding).toEqual([]); // each retreated fleet is on its way, or gone
          return;
        }
        e.dispatch({ type: "advanceTick" });
      }
      expect.fail("no battle with a retreat link came up");
    } finally {
      installScriptData(null);
    }
  }, 60000);
});
