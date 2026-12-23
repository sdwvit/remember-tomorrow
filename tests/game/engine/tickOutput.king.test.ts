import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createEngine, restoreEngine } from "../../../src/game/engine/index";

const scn = new Uint8Array(readFileSync(new URL("../../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url)));

it("save/restore replays to the same state", () => {
  const e = createEngine({ scenario: scn, seed: 1 });
  const id = e.snapshot().stars[40].planetIds[0];
  e.dispatch({ type: "tickOutput", planetId: id });
  const saved = JSON.parse(JSON.stringify(e.save()));
  const e2 = restoreEngine(saved);
  expect(e2.save()).toEqual(e.save());
  expect(e2.dispatch({ type: "tickOutput", planetId: id })).toEqual(e.dispatch({ type: "tickOutput", planetId: id }));
});

it("advanceTick runs the whole first tick and the snapshot shows the post-tick planets", () => {
  const e = createEngine({ scenario: scn, seed: 1 });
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
