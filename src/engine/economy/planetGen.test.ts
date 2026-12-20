import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MsvcRng } from "../rng";
import { genRand, type PlanetGenRows } from "./planetGen";
import { ITEM_AMT } from "./nativeTables";

// Rows from Remember.exe .data (DAT_004e1c80 rows 0 and 1, DAT_004e1ce0).
const rows: PlanetGenRows = {
  fixed: [
    [1, 2, 2, 2, 1, 1, 8, 10, 6, 1, 0, 1],
    [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1],
  ],
  drawn: [1, 1, 1, 1, 1, 1, 4, 4, 3, 1, 0, 1],
};
const rd = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

it("MSVC rand reproduces the native rand log (RT_SEED=1)", () => {
  const log = rd("../../../tools/native-save/fixtures/king/king_queues.json").randLog as { value: number }[];
  const r = new MsvcRng(1);
  expect(log.map(() => r.rand())).toEqual(log.map((l) => l.value));
});

it("constructor draws reproduce the multipliers and the int row of all 50 KING planets", () => {
  // king_pretick.json "pre": the planet records straight out of the constructor (before the first economy tick), RT_SEED=1
  const planets = rd("../../../tools/native-save/fixtures/king/king_pretick.json").pre.planets as {
    type: number;
    fac: number;
    fb0: number;
    fb4: number;
    rawHex: string;
  }[];
  const rng = new MsvcRng(1);
  rng.skip(9 + 48); // g_004a92c0 and g_0048b310 draws before the planets (their effect is not ported yet)
  planets.forEach((p, i) => {
    const g = genRand(rng, p.type, rows);
    const b = Buffer.from(p.rawHex, "hex");
    expect(
      diff([g.fac, g.fb0, g.fb4], [b.readFloatLE(0xac), b.readFloatLE(0xb0), b.readFloatLE(0xb4)]),
      `planet ${i} mult`,
    ).toBeNull();
    expect(g.ints, `planet ${i} ints`).toEqual(Array.from({ length: 12 }, (_, k) => b.readInt32LE(0x7c + 4 * k)));
  });
});

import { near, diff } from "./approx";
import { isIntSlot } from "./tickOutput";
import { genPlanet, type PlanetGenData } from "./planetGen";
import { loadTables, type EconSnapshot } from "./state";

it("genPlanet rebuilds all 50 constructor records and queues (before the first tick)", () => {
  const pre = rd("../../../tools/native-save/fixtures/king/king_pretick.json").pre as {
    tableBase: number;
    tableHex: string;
    ctorConsts: { DAT_0050abac_9w: string };
    planets: {
      type: number;
      empire: number;
      rawHex: string;
      queue: { type: number; costs: { kind: number; fHex: string }[] }[];
    }[];
  };
  const t = loadTables({
    version: 1,
    localEmpire: 0,
    tables: { base: pre.tableBase, hex: pre.tableHex },
    planets: [],
  } as EconSnapshot);
  const tableBuf = Buffer.from(pre.tableHex, "hex");
  const itemAmt = new Float64Array(12);
  for (let i = 0; i < 12; i++) {
    itemAmt[i] = tableBuf.readFloatLE(ITEM_AMT - pre.tableBase + 4 * i);
  }
  const typeRec: Record<number, number[]> = {};
  for (const p of pre.planets) {
    const b = Buffer.from(p.rawHex, "hex");
    typeRec[p.type] = Array.from({ length: 9 }, (_, k) => b.readFloatLE(0x10 + 4 * k)); // the type table itself is not dumped: read back from a record
  }
  const tpl = Buffer.from(pre.ctorConsts.DAT_0050abac_9w, "hex");
  const data: PlanetGenData = {
    rows,
    template: Array.from({ length: 9 }, (_, k) => tpl.readFloatLE(4 * k)),
    typeRec,
    loVal: t.loVal,
    loIdx: t.loIdx,
    itemAmt,
  };
  const rng = new MsvcRng(1);
  rng.skip(9 + 48);
  pre.planets.forEach((p, i) => {
    const g = genPlanet(rng, p.type, p.empire, data);
    const want = Buffer.from(p.rawHex, "hex");
    for (let o = 0; o < 0xb8; o += 4) {
      if (o === 4 || o === 0x58 || o === 0x78) {
        continue;
      } // pointers: name, queue head, star
      const w = isIntSlot(o) ? want.readInt32LE(o) : want.readFloatLE(o);
      expect(near(g.slots[o >> 2], w), `planet ${i} +0x${o.toString(16)}: ${g.slots[o >> 2]} vs ${w}`).toBe(true);
    }
    expect(
      g.items.map((x) => x.type),
      `planet ${i} queue`,
    ).toEqual(p.queue.map((x) => x.type));
    g.items.forEach((it, k) =>
      expect(
        diff(
          (it.costs ?? []).map((c) => [c.kind, c.amt]),
          p.queue[k].costs.map((c) => [c.kind, Buffer.from(c.fHex, "hex").readFloatLE(0)]),
        ),
        `planet ${i} item ${k}`,
      ).toBeNull(),
    );
  });
});
