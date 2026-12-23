import { near } from "../../../../src/game/engine/economy/approx";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { EconPlanet, type TickOutTables, tickPlanetOutput } from "../../../../src/game/engine/economy/tickOutput";

// rt-w2's native capture (native-save/fixtures/king/tick_output.json, planetOutput case A), stepped planet by planet.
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
const fx = JSON.parse(readFileSync(new URL("../../../../tools/native-save/fixtures/king/tick_output.json", import.meta.url), "utf8")).planetOutput;

const mkPlanet = (d: Dump) => {
  return new EconPlanet({
    empire: d.empire,
    floats: {
      0x48: d.food,
      0x4c: d.f4c,
      0x50: d.f50,
      0x54: d.f54,
      0x5c: d.f5c,
      0x60: d.f60,
      0xac: d.fac,
      0xb0: d.fb0,
      0xb4: d.fb4,
    },
    ints: { 0x64: d.deficit, 0x98: d.i98 },
    items: d.items.map((i) => ({
      type: i.type,
      costs: i.cost.map(([kind, amt]) => ({ kind, amt })),
    })),
  });
};
const check = (p: EconPlanet, a: Dump) => {
  expect(near(p.getF(0x48), a.food)).toBe(true);
  expect(near(p.getF(0x4c), a.f4c)).toBe(true);
  expect(near(p.getF(0x50), a.f50)).toBe(true);
  expect(near(p.getF(0x54), a.f54)).toBe(true);
  expect(near(p.getF(0x5c), a.f5c)).toBe(true);
  expect(near(p.getF(0x60), a.f60)).toBe(true);
  expect(p.getI(0x64)).toBe(a.deficit);
  expect(p.getF(0x34 + 13 * 4)).toBe(a.stock13);
  a.stock.forEach((v, k) => expect(p.getF(0x34 + k * 4), `stock${k}`).toBe(v));
};

it("matches the native capture after each planet", () => {
  const loVal = new Float64Array(0x6c * 2);
  for (const [k, v] of Object.entries(fx.tables.lo_val)) {
    loVal[Number(k)] = v as number;
  }
  const prov = Array.from({ length: 9 }, () => ({ total: 0 }));
  for (const [e, v] of Object.entries(fx.tables.provTotal)) {
    prov[Number(e)].total = v as number;
  }
  const t: TickOutTables = {
    loIdx: new Int32Array(48),
    loVal,
    hiIdx: new Int32Array(48),
    hiVal: new Float64Array(0x6c * 2),
    prodB: new Float64Array(100),
    prov,
    scale: fx.tables.scale,
  };
  const planets = (fx.planets as Dump[]).map(mkPlanet);
  for (const step of fx.steps) {
    // run exactly the planets up to this step (the native capture steps one planet at a time)
    tickPlanetOutput(t, [planets[step.planet]], fx.tables.localEmpire);
    check(planets[step.planet], step.after);
    expect(prov.map((p) => p.total).slice(0, step.provTotal.length)).toEqual(step.provTotal);
    for (const [key, v] of Object.entries(step.prodB)) {
      const m = /^e(\d+)k(\d+)$/.exec(key)!;
      expect(t.prodB[Number(m[1]) * 9 + Number(m[2])], key).toBe(v);
    }
  }
});
