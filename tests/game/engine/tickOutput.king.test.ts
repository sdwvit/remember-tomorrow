import { near } from "../../../src/game/engine/economy/approx";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createEngine, restoreEngine } from "../../../src/game/engine/index";
import type { EconSnapshot } from "../../../src/game/engine/economy/state";
import { kingEconomy } from "../../../tools/native-save/fixtures/king/kingEconomy";

// TheKingOnAHill.SCN end to end: createEngine with the economy snapshot (native-save/fixtures/king/kingEconomy.ts), tickOutput for each planet in native index
// order, compared with the native C pass (native-save/fixtures/king/king_tick_output.json).
const rd = (p: string) => readFileSync(new URL(p, import.meta.url));
const scn = new Uint8Array(rd("../../../public/json/scenarios/TheKingOnAHill.scn.json"));
const econ = kingEconomy as EconSnapshot & { planets: { index: number }[] };
const oracle = JSON.parse(rd("../../../tools/native-save/fixtures/king/king_tick_output.json").toString()) as { steps: { rec: string }[] };
const f32 = (hex: string, off: number) => Buffer.from(hex, "hex").readFloatLE(off);
const i32 = (hex: string, off: number) => Buffer.from(hex, "hex").readInt32LE(off);

it("tickOutput on every KING planet matches the native C pass", () => {
  const e = createEngine({ scenario: scn, seed: 1, economy: econ });
  const snap = e.snapshot();
  const order = [...econ.planets].sort((a, b) => a.index - b.index);
  order.forEach((q, step) => {
    const id = snap.stars[(q as unknown as { star: number }).star].planetIds[(q as unknown as { slot: number }).slot];
    const r = e.dispatch({ type: "tickOutput", planetId: id });
    expect(r.ok).toBe(true);
    if (!r.ok) {
      return;
    }
    const v = r.effects[0].type === "planetOutput" ? r.effects[0].values : {};
    const rec = oracle.steps[step].rec;
    expect(near(v.food, f32(rec, 0x48)), `planet ${q.index}`).toBe(true);
    expect(near(v.f50, f32(rec, 0x50))).toBe(true);
    expect(near(v.f54, f32(rec, 0x54))).toBe(true);
    expect(near(v.f5c, f32(rec, 0x5c))).toBe(true);
    expect(near(v.f60, f32(rec, 0x60))).toBe(true);
    expect(v.deficit).toBe(i32(rec, 0x64));
  });
  expect(e.snapshot().revision).toBe(50);
});

it("save/restore replays to the same state", () => {
  const e = createEngine({ scenario: scn, seed: 1, economy: econ });
  const id = e.snapshot().stars[40].planetIds[0];
  e.dispatch({ type: "tickOutput", planetId: id });
  const saved = JSON.parse(JSON.stringify(e.save()));
  const e2 = restoreEngine(saved);
  expect(e2.save()).toEqual(e.save());
  expect(e2.dispatch({ type: "tickOutput", planetId: id })).toEqual(e.dispatch({ type: "tickOutput", planetId: id }));
});

it("advanceTick runs the whole first tick and the snapshot shows the post-tick planets", () => {
  const e = createEngine({ scenario: scn, seed: 1, economy: econ });
  const before = e.snapshot().planets[0].econ!;
  expect(before.queue).not.toContain(0x77);
  const r = e.dispatch({ type: "advanceTick" });
  expect(r.ok).toBe(true);
  const s = e.snapshot();
  expect(s.revision).toBe(1);
  expect(s.planets.every((p) => p.econ!.queue.includes(0x77) === p.econ!.empire < 9)).toBe(true);
  const e2 = restoreEngine(JSON.parse(JSON.stringify(e.save())));
  expect(e2.snapshot().planets).toEqual(s.planets);
});

it("advanceTick moves the clock one month and the bonus draw uses the rand stream", () => {
  const e = createEngine({
    scenario: scn,
    seed: 1,
    economy: econ,
    newGameTick: true,
  });
  expect(e.snapshot().date).toEqual({ tick: 0, year: 2030, month: 1, day: 1 });
  // native New game already ran one economy tick: planets own the 119 item before any command
  expect(
    e
      .snapshot()
      .planets.filter((p) => p.econ!.empire < 9)
      .every((p) => p.econ!.queue.includes(0x77)),
  ).toBe(true);
  const r = e.dispatch({ type: "advanceTick" });
  expect(r.ok && r.effects[0].type === "economyTick" && r.effects[0].date).toEqual({
    tick: 10,
    year: 2030,
    month: 2,
    day: 1,
  });
  for (let i = 0; i < 11; i++) {
    e.dispatch({ type: "advanceTick" });
  }
  expect(e.snapshot().date).toEqual({
    tick: 120,
    year: 2031,
    month: 1,
    day: 1,
  });
  expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
});
