import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import {
  tickCountPositive,
  tickFoodBalance,
  tickStockPay,
} from "../../../../src/game/engine/economy/tickBalance";

// rt-w2's native captures (native-save/fixtures/king/tick_output.json: foodBalance, countPositive, stockPay)
type Dump = {
  empire: number;
  food: number;
  f4c: number;
  f50: number;
  f54: number;
  f5c: number;
  f60: number;
  deficit: number;
  i98: number;
  fac: number;
  fb0: number;
  fb4: number;
  stock13: number;
  stock: number[];
  items: { type: number; cost: [number, number][] }[];
};
const fx = JSON.parse(
  readFileSync(
    new URL("../../../../tools/native-save/fixtures/king/tick_output.json", import.meta.url),
    "utf8",
  ),
);
const mk = (d: Dump) =>
  new EconPlanet({
    empire: d.empire,
    floats: {
      0x48: d.food,
      0x4c: d.f4c,
      0x50: d.f50,
      0x54: d.f54,
      0x5c: d.f5c,
      0x60: d.f60,
    },
    ints: { 0x64: d.deficit, 0x98: d.i98 },
    items: (d.items ?? []).map((i) => ({
      type: i.type,
      costs: i.cost.map(([kind, amt]) => ({ kind, amt })),
    })),
  });
const fields = (p: EconPlanet) => ({
  food: p.getF(0x48),
  f4c: p.getF(0x4c),
  f50: p.getF(0x50),
  f5c: p.getF(0x5c),
  deficit: p.getI(0x64),
});
const want = (a: Dump) => ({
  food: a.food,
  f4c: a.f4c,
  f50: a.f50,
  f5c: a.f5c,
  deficit: a.deficit,
});

it("food balance matches the native cases", () => {
  for (const c of fx.foodBalance) {
    const ps = (c.before as Dump[]).map(mk);
    tickFoodBalance(ps);
    ps.forEach((p, i) =>
      expect(fields(p), `${c.name} planet ${i}`).toEqual(want(c.after[i])),
    );
  }
});

it("count positive matches", () => {
  expect(tickCountPositive(new Float64Array(fx.countPositive.rows))).toEqual(
    fx.countPositive.counts,
  );
});

it("stock pay matches the native cases", () => {
  for (const c of fx.stockPay) {
    const p = mk({ ...c.planet, items: [] });
    c.planet.stock.forEach((v: number, k: number) => p.setF(0x34 + 4 * k, v));
    const rows = new Float64Array(
      c.rowsBefore.length === 9 ? 81 : c.rowsBefore.length,
    );
    const e = c.planet.empire;
    c.rowsBefore.forEach((v: number, k: number) => (rows[e * 9 + k] = v));
    const prodB = new Float64Array(81);
    c.prodBBefore.forEach((v: number, k: number) => (prodB[e * 9 + k] = v));
    const counts = Array(9).fill(0);
    counts[e] = c.countsBefore;
    tickStockPay(rows, prodB, [p], counts, c.localEmpire, c.difficulty);
    expect(Array.from(rows.slice(e * 9, e * 9 + 9)), c.name).toEqual(
      c.rowsAfter,
    );
    expect(counts[e], c.name).toBe(c.countsAfter);
    c.planetAfter.stock.forEach((v: number, k: number) =>
      expect(p.getF(0x34 + 4 * k), `${c.name} stock${k}`).toBe(v),
    );
  }
});
