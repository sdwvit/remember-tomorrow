// Long end-to-end run of the AI on a new game: what the AI empires actually do over several simulated years (printed), plus sanity checks (no throw, no NaN).
import { toMask } from "./empireSet";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../index";
import type { EngineInit } from "../types";
import { loadNativeSave } from "../../game/nativeSave";
import { parseEquip } from "../../game/equip";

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

const YEARS = 4;

const scenarios: [string, () => EngineInit][] = [
  [
    "KING new game",
    () => ({
      scenario: new Uint8Array(
        readFileSync(resolve(__dirname, "../../../../game/SCENARIO/KING.SCN")),
      ),
      seed: 11,
      ai: true,
    }),
  ],
  [
    "native save 8 (mid game)",
    () => ({
      ...loadNativeSave(slot("native_save8"), 7, equip).init,
      ai: true,
    }),
  ],
];

describe.each(scenarios)("AI end to end report, %s", (_name, make) => {
  it(`runs ${YEARS} years and reports`, () => {
    const e = createEngine(make());
    const g = e.debugGalaxy!()!;
    const snapshot = (label: string) => {
      const races = g.races
        .map((r, i) => i)
        .filter((i) => g.races[i].present && i !== g.player);
      const row = races.map((i) => ({
        race: i,
        planets: g.planets.filter((p) => p.owner === i).length,
        fleets: g.fleets.filter((f) => f.owner === i && f.groups.length).length,
        ships: g.fleets
          .filter((f) => f.owner === i)
          .reduce((n, f) => n + f.groups.reduce((m, s) => m + s.count, 0), 0),
        plans: [
          g.ai[i].plans.q0,
          g.ai[i].plans.q1,
          g.ai[i].plans.q2,
          g.ai[i].plans.q3,
        ].reduce((n, q) => n + q.reduce((m, b) => m + b.nodes.length, 0), 0),
        queuedShips: g.planets
          .filter((p) => p.owner === i)
          .reduce(
            (n, p) => n + p.items.filter((it) => it.type >= 1000).length,
            0,
          ),
        wars: toMask(g.races[i].enemies).toString(2),
        invasions: g.ai[i].invasions.length,
      }));
      console.log(label, JSON.stringify(row));
    };
    snapshot("start");
    let nan = 0;
    for (let month = 0; month < YEARS * 12; month++) {
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
      for (const p of g.planets)
        for (let off = 0x10; off < 0xb8; off += 4)
          if (
            Number.isNaN(p.getF(off)) &&
            p.getF(off) !== p.getF(off) &&
            !Number.isInteger(p.getI(off))
          )
            nan++;
      if (month % 12 === 11) snapshot(`year ${(month + 1) / 12}`);
    }
    console.log(
      "designs",
      g.designs.filter(Boolean).length,
      "messages",
      g.messages.count,
      "serial",
      g.serial,
      "nan",
      nan,
    );
    expect(nan).toBe(0);
  }, 170000);
});
