import { existsSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { near } from "../../../src/game/engine/economy/approx";
import { isIntSlot } from "../../../src/game/engine/economy/tickOutput";
import { createEngine } from "../../../src/game/engine/index";
import * as planner from "../../../src/game/engine/economy/planner";

// Multi-tick parity: KING New game (RT_SEED=1) + N advanceTick against rt-w2's native dumps (native-save/fixtures/king/king_months.json).
// Expected shape: { months: [{ month: N, rngDraws, planets: [{ index, rawHex, queueTypes }] }] }, month N = state after N further economy ticks
// (0 = right after New game). Reports the FIRST divergence as planet / field / month.
const url = new URL("../../../tools/native-save/fixtures/king/king_months.json", import.meta.url);
const king = new Uint8Array(readFileSync(new URL("../../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url)));
type M = {
  month: number;
  rngDraws?: number;
  planets: {
    index: number;
    rawHex?: string;
    rec?: string;
    queueTypes?: number[];
  }[];
};

// planet record field names by offset (for the report)
const FIELDS: [number, string][] = [
  [0x8, "type"],
  [0xc, "empire"],
  [0x10, "type floats"],
  [0x34, "stock0-4"],
  [0x48, "food"],
  [0x4c, "f4c"],
  [0x50, "f50"],
  [0x54, "f54"],
  [0x5c, "f5c"],
  [0x60, "f60"],
  [0x64, "deficit"],
  [0x68, "flag68"],
  [0x6c, "flag6c"],
  [0x70, "plannerMode"],
  [0x74, "plannerKind"],
  [0x78, "star"],
  [0x7c, "caps"],
  [0xac, "multipliers"],
];
const fieldAt = (o: number) => [...FIELDS].reverse().find(([s]) => o >= s)?.[1] ?? `+0x${o.toString(16)}`;

it.skipIf(!existsSync(url))("every planet, queue and rand count match the native dumps at each reference month", () => {
  const months = (JSON.parse(readFileSync(url, "utf8")) as { months: M[] }).months;
  // The native economy has no constructible academy. Keep this comparison on the original building tables and caps.
  const configureAcademy = vi.spyOn(planner, "configureAcademy").mockImplementation(() => {});
  const e = createEngine({ scenario: king, seed: 1, newGameTick: true });
  configureAcademy.mockRestore();
  let done = 0;
  const problems: string[] = [];
  for (const m of [...months].sort((a, b) => a.month - b.month)) {
    for (; done < m.month; done++) {
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    }
    const d = e.debugDump!();
    if (!process.env.NO_RNG_CHECK && m.rngDraws !== undefined && m.rngDraws !== d.rngDraws) {
      problems.push(`month ${m.month}: rngDraws ${d.rngDraws}, native ${m.rngDraws}`);
    }
    const mine = new Map(d.planets.map((p) => [p.index, p]));
    for (const w of m.planets) {
      const p = mine.get(w.index);
      if (!p) {
        problems.push(`month ${m.month} planet ${w.index}: missing`);
        continue;
      }
      const want = w.rawHex ?? w.rec ?? "";
      for (let o = 0; o < 0xb8 && want; o += 4) {
        if (o === 0 || o === 4 || o === 0x58 || o === 0x78) {
          continue;
        } // pointer words (vtable, next, item list, star)
        const val = (hex: string): number => {
          const b = Buffer.from(hex.slice(o * 2, o * 2 + 8), "hex");
          return isIntSlot(o) ? b.readInt32LE(0) : b.readFloatLE(0);
        };
        const a = val(p.rec),
          b = val(want);
        if (!near(a, b)) {
          problems.push(
            `month ${m.month} planet ${w.index} +0x${o.toString(16)} (${fieldAt(o)}): got ${a}, native ${b}`,
          );
        }
      }
      if (w.queueTypes && JSON.stringify(w.queueTypes) !== JSON.stringify(p.queue)) {
        problems.push(`month ${m.month} planet ${w.index} queue: got ${p.queue}, native ${w.queueTypes}`);
      }
    }
    if (problems.length) {
      break;
    } // first diverging month only
  }
  expect(problems.slice(0, 400)).toEqual([]);
});
