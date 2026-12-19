// @vitest-environment happy-dom
// The battle the turn parks opens the battle screen through the host, and Continue sends the result back as battleResult (real engine, native_save3a seed 5, as engine/battle/e2e.test.ts).
import { beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
});
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { createHost } from "./host";
import { useGame, game } from "../app/store";
import * as realEngine from "../engine";
import { loadNativeSave } from "../../tools/native-save/nativeSave";
import type { Equip } from "../game/equip";
import { installScriptData } from "../engine/ai/vmhost";
import * as realPersist from "../app/persist";
import { readScriptText } from "../engine/ai/vm/scriptFile";
import { fillNativeTanks } from "../engine/battle/nativeTanks.testutil";

const bytes = readFileSync(resolve(__dirname, "../../public/json/scenarios/TheKingOnAHill.scn.json"));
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

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

it("a parked battle opens store.battle; Continue dispatches battleResult and the clock may run again", async () => {
  installScriptData({ text: readScriptText() });
  try {
    // the saved game plays with the original joint-research bonus; the exchange rule would change its course
    useGame.setState({ settings: { ...useGame.getState().settings, scientificExchange: false } });
    let engine!: ReturnType<typeof realEngine.createEngine>;
    const h = createHost({
      fetchScenario: async () => bytes,
      engine: {
        restoreEngine: realEngine.restoreEngine,
        createEngine: () => {
          const init = loadNativeSave(slot("native_save3a"), 5, equip).init;
          engine = realEngine.createEngine({ ...init, ai: true });
          fillNativeTanks(engine.debugGalaxy!()!, init.aiSave!.designs); // the save's AI designs list no tanks: give them their stored range (engine/battle/e2e.test.ts)
          return engine;
        },
      },
    });
    expect(
      await h.newGame({
        scenario: "TheKingOnAHill.SCN",
        race: "HUMAN",
        level: "NORM",
        seed: 5,
      }),
    ).toBe(true);
    const d = (h as any).dispatch;
    for (let tick = 0; tick < 1200 && !useGame.getState().battle; tick++) {
      for (let guard = 0; guard < 50; guard++) {
        const dlg = engine.snapshot().dialog;
        if (!dlg) {
          break;
        }
        d({
          type: "answerDialog",
          choice: dlg.waitForChoice ? dlg.options[0].value : 0,
        });
      }
      d({ type: "advanceTick" });
    }
    const session = useGame.getState().battle;
    expect(session, "a battle opened the screen").not.toBeNull();
    expect(engine.pendingBattle!()).toBe(session);
    session!.command({ type: "start" });
    session!.command({ type: "pause", paused: false });
    const result = session!.step(10000).result;
    expect(result).not.toBeNull();
    game.endBattle(result!);
    expect(useGame.getState().battle).toBeNull();
    expect(engine.pendingBattle!()).toBeNull();
    expect(useGame.getState().lastCommand?.type).toBe("battleResult");
    expect(useGame.getState().lastCommand?.ok).toBe(true);
    expect(d({ type: "advanceTick" })?.ok).toBe(true);
  } finally {
    installScriptData(null);
  }
}, 120000);
