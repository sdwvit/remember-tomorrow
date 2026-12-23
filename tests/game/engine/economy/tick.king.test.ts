import { near } from "../../../../src/game/engine/economy/approx";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  loadPlanet,
  loadPlannerData,
  loadTables,
  type EconSnapshot,
} from "../../../../src/game/engine/economy/state";
import { kingEconomy } from "../../../../tools/native-save/fixtures/king/kingEconomy";
import { tickEconomy } from "../../../../src/game/engine/economy/tick";

// First economy tick on TheKingOnAHill.SCN: pre-tick records (native-save/fixtures/king/king_start.json) -> post-tick dump (native-save/fixtures/king/king_pretick.json "post").
// Everything the tick changes; the idle planner is planner.ts.
const rd = (p: string) =>
  JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const econ = kingEconomy as EconSnapshot & {
  planets: { index: number }[];
};
const dump = rd("../../../../tools/native-save/fixtures/king/king_pretick.json") as {
  post: {
    planets: {
      index: number;
      empire: number;
      stock: number[];
      food: number;
      f4c: number;
      f50: number;
      f54: number;
      f5c: number;
      f60: number;
      deficit: number;
      queueTypes: number[];
    }[];
  };
};

it("the first tick reproduces the post-tick planets (real planner)", () => {
  const t = loadTables(econ);
  const ordered = [...econ.planets].sort((a, b) => a.index - b.index);
  const planets = ordered.map(loadPlanet);
  tickEconomy(t, planets, {
    localEmpire: econ.localEmpire,
    planner: loadPlannerData(econ),
  });
  const post = [...dump.post.planets].sort((a, b) => a.index - b.index);
  expect(planets).toHaveLength(post.length);
  planets.forEach((p, i) => {
    const a = post[i];
    const tag = `planet ${a.index}`;
    expect(near(p.getF(0x48), a.food), tag + " food").toBe(true);
    expect(near(p.getF(0x4c), a.f4c), tag + " f4c").toBe(true);
    expect(near(p.getF(0x50), a.f50), tag + " f50").toBe(true);
    expect(near(p.getF(0x54), a.f54), tag + " f54").toBe(true);
    expect(near(p.getF(0x5c), a.f5c), tag + " f5c").toBe(true);
    expect(near(p.getF(0x60), a.f60), tag + " f60").toBe(true);
    expect(p.getI(0x64), tag + " deficit").toBe(a.deficit);
    a.stock.forEach((v, k) =>
      expect(near(p.getF(0x34 + 4 * k), v), `${tag} stock${k}`).toBe(true),
    );
    expect(
      p.items.map((it) => it.type),
      tag + " queue",
    ).toEqual(a.queueTypes);
  });
});
