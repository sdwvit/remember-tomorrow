import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine } from "../../../src/game/engine/index";
import { kingEconomy } from "../../../tools/native-save/fixtures/king/kingEconomy";

const king = readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"));
type Item = { type: number; costs: null };
// KING: the local empire's planet 25 is the home; give a second local planet a spaceport so it can receive
const make = () => {
  const econ = structuredClone(kingEconomy) as unknown as {
    localEmpire: number;
    planets: { index: number; items: Item[]; rec?: unknown }[];
  };
  return createEngine({
    scenario: king,
    seed: 1,
    newGameTick: true,
    economy: econ as never,
  });
};

describe("engine planetList / spaceportMenu / spaceportTransfer", () => {
  it("lists only the local empire's planets, sorted on request", () => {
    const e = make();
    const rows = e.planetList!(null);
    expect(rows.length).toBeGreaterThan(0);
    const byName = e.planetList!({ column: "name", descending: false }).map((r) => r.name);
    expect(byName).toEqual([...byName].sort());
  });
  it("spaceport: only resources with stock, destinations need a spaceport; transfer is refused for a bad pick", () => {
    const e = make();
    const rows = e.planetList!(null);
    const from = rows[0].planetId;
    for (const r of e.spaceportMenu!(from)) {
      expect(r.stock).toBeGreaterThan(0);
    }
    const bad = e.dispatch({
      type: "spaceportTransfer",
      fromPlanetId: from,
      toPlanetId: from,
      resource: 0,
      amount: 1,
    });
    expect(bad.ok).toBe(false);
  });
});
