import { diff } from "../../../../src/game/engine/economy/approx";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadPlanet, loadPlannerData, type EconSnapshot } from "../../../../src/game/engine/economy/state";
import { kingEconomy } from "../../../../tools/native-save/fixtures/king/kingEconomy";
import { NeedTables, planetIdle } from "../../../../src/game/engine/economy/planner";
import { EconPlanet, type Item } from "../../../../src/game/engine/economy/tickOutput";

// (the native return value is stale eax in the oracle, 256 or a pointer, so only the planet record, items and flags are compared.)
// The real native g_00423800 on 792 prepared states (native-save/fixtures/king/planner_oracle.json), g_004230e0 stubbed to 0.
const rd = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const econ = kingEconomy as EconSnapshot & {
  planets: { index: number }[];
};
// the oracle's "subs" decode the +0x10 cost list of an item (the +0x14 sub-list of a new ship item is not dumped)
type OItem = { type: number; w8: number; subs: [number, number, string][] };
type OPlanet = { rec: string; items: OItem[] };
type Case = {
  name: string;
  planetBefore: OPlanet;
  planetAfter: OPlanet;
  need: { flags: string; valid: string; rows?: string };
  env: {
    local: number;
    difficulty: number;
    dv: number[];
    selSelf: boolean;
    recompute: boolean;
  };
  flagsAfter: string;
  ret: number;
  retSigned: number;
  stub4230e0Calls: number;
};
const cases = (rd("../../../../tools/native-save/fixtures/king/planner_oracle.json") as { cases: Case[] }).cases;
const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));

const toPlanet = (o: OPlanet): EconPlanet => {
  const p = EconPlanet.decode(unhex(o.rec).subarray(0, 0xb8));
  p.items = o.items.map((i): Item => ({
    type: i.type,
    costs: i.subs.length ? i.subs.map(([kind, amt]) => ({ kind, amt })) : null,
    w8: i.w8,
  }));
  return p;
};
const summary = (p: EconPlanet) => ({
  rec: Array.from(p.slots.subarray(0, 0xb8 >> 2)),
  items: p.items.map((i) => ({
    type: i.type,
    w8: i.w8 ?? 0,
    costs: (i.costs ?? []).map((s) => [s.kind, s.amt]),
  })),
});
const bytes = (a: Uint8Array) => Array.from(a);

it("planetIdle matches the native planner on every oracle case", () => {
  const fails: string[] = [];
  for (const c of cases) {
    const d = loadPlannerData(econ)!;
    d.difficulty = c.env.difficulty;
    d.localEmpire = c.env.local;
    d.provIds = c.env.dv;
    const p = toPlanet(c.planetBefore);
    const real = [...econ.planets].sort((a, b) => a.index - b.index).map(loadPlanet);
    const all = c.env.recompute ? real : [p];
    if (c.env.selSelf) {
      d.selectedPlanet = () => p;
    } else {
      d.selectedPlanet = () => real[0];
    }
    const n = new NeedTables();
    n.flags.set(unhex(c.need.flags));
    n.valid = !c.env.recompute;
    if (c.need.rows) {
      n.rows.set(new Float64Array(unhex(c.need.rows).buffer));
    }
    const ret = planetIdle(p, n, all, d);
    const want = toPlanet(c.planetAfter);
    const ok = diff(summary(p), summary(want)) === null && bytes(n.flags).join() === bytes(unhex(c.flagsAfter)).join();
    if (!ok && process.env.ORACLE_DIFF === c.name) {
      console.log(JSON.stringify(summary(p)), "\nWANT", JSON.stringify(summary(want)));
    }
    if (!ok) {
      fails.push(`${c.name} ret ${ret} want ${c.retSigned} stub${c.stub4230e0Calls}`);
    }
  }
  expect(fails.slice(0, 40), `${fails.length}/${cases.length} fail`).toEqual([]);
});
