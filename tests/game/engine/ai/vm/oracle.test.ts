import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createMemoryState } from "../../../../../src/game/engine/ai/vm/memoryState";
import { Interpreter } from "../../../../../src/game/engine/ai/vm/interp";
import { parseRtqText } from "../../../../../src/game/engine/ai/vm/rtqtext";
import { createEngine } from "../../../../../src/game/engine/index";
import { kingEconomy } from "../../../../../tools/native-save/fixtures/king/kingEconomy";
import { installScriptData, makeVmScriptHost } from "../../../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../../../src/game/engine/ai/vm/scriptFile";

const gen = parseRtqText(readScriptText());

type LogEntry = [tick: number, statement: string, cellBeforeCall: string];
const log: LogEntry[] = JSON.parse(readFileSync("tools/native-save/fixtures/king/king_galaxy.json", "utf8")).snapshots.scriptLog;

/** The native log holds the answer cells BEFORE each call, so the answer of entry i sits in entry i + 1: u32 flag (0 = answered), u64 value at +8. */
const answerOf = (i: number): number | undefined => {
  const cell = Buffer.from(log[i + 1][2], "hex");
  return cell.readUInt32LE(0) === 0 ? Number(cell.readBigInt64LE(8)) : undefined;
};

describe("script VM against the native statement log (KING, seed 1)", () => {
  // The memory state has no galaxy, so answers that depend on stars (NotVisitedPresent, NotColonizedCount) cannot match yet:
  // that comparison needs rt-w3's ScriptEngineState bound to the galaxy. What is checked now: the whole first tick runs without an
  // unported node or UserFunc, and the races whose method never looks at the galaxy (5 and 7: always 0) agree with native.
  it("replays the first tick's statements and agrees on the galaxy-independent races", () => {
    const vm = new Interpreter(gen, createMemoryState(), () => 0);
    vm.initClasses();
    const answers = new Map<string, { ours: number | undefined; native: number | undefined }>();
    for (let i = 0; i < 30; i++) {
      const statement = log[i][1];
      answers.set(statement, { ours: vm.ask(statement), native: answerOf(i) });
    }
    for (const race of [5, 7]) {
      expect(answers.get(`GET MAY ATTACK ${race}`)).toEqual({
        ours: 0,
        native: 0,
      });
    }
  });
});

describe("script VM bound to the KING galaxy against the native log", () => {
  // Native answers (seed 1, first AI turn): race 0..8 = 0 1 1 0 0 0 - 0 1. Races 1 and 2 roll a weighted choice (methods 179, 205), so only the
  // races 0, 3, 4, 5, 7, 8 are deterministic; one of the browser seeds must reproduce the full native row.
  const NATIVE_ROW = "011000-01";
  it("answers GET MAY ATTACK like native on every seed for the deterministic races, and the full row on some seed", () => {
    installScriptData({ text: readScriptText() });
    const real = Interpreter.prototype.ask;
    let answers: Record<number, number | undefined> = {};
    Interpreter.prototype.ask = function (this: Interpreter, statement: string, args?: never) {
      const out = real.call(this, statement, args);
      const race = /^GET MAY ATTACK (\d)$/.exec(statement)?.[1];
      if (race !== undefined && !(Number(race) in answers)) {
        answers[Number(race)] = out;
      }
      return out;
    } as typeof real;
    const rows: string[] = [];
    try {
      for (let seed = 1; seed <= 12; seed++) {
        answers = {};
        const e = createEngine({
          scenario: new Uint8Array(readFileSync(`${process.cwd()}/public/json/scenarios/TheKingOnAHill.scn.json`)),
          economy: kingEconomy, // the native log was taken on this galaxy: only the AI rng varies with the seed
          seed,
          ai: true,
        });
        for (let m = 0; m < 2; m++) {
          e.dispatch({ type: "advanceTick" });
        }
        rows.push([0, 1, 2, 3, 4, 5, 6, 7, 8].map((r) => answers[r] ?? "-").join(""));
      }
    } finally {
      Interpreter.prototype.ask = real;
      installScriptData(null);
    }
    for (const row of rows) {
      for (const race of [0, 3, 4, 5, 6, 7, 8]) {
        expect(row[race]).toBe(NATIVE_ROW[race]);
      }
    }
    expect(rows).toContain(NATIVE_ROW);
  });
});
