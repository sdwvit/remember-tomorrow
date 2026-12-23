import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import {
  runBriefBattle,
  unwiredBattleHost,
  type BattleHost,
  type ScriptArg,
} from "../../../../src/game/engine/ai/battle";
import { enterOrbit } from "../../../../src/game/engine/ai/orbit";
import { type ShipDesign, type ShipGroup } from "../../../../src/game/engine/ai/model";

const g0 = () => {
  const g = buildGalaxy(
    parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
    [],
    6,
  );
  g.player = 5;
  const s = g.stars[0];
  s.fleets = [];
  s.fleetOwners = new Set();
  s.transit = [];
  return { g, s };
};
const design = (attack: number, defence: number): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  colonyModules: 0,
  health: 10,
  shipClass: 2,
  attack,
  defence,
  range: 9,
  refs: 50,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});
const grp = (owner: number, d: ShipDesign, kind = 4): ShipGroup => ({
  kind,
  state: 0,
  target: null,
  design: d,
  count: 10,
  modules: 0,
  children: [],
  loaded: 0,
  range: 5,
  owner,
});
const events: { name: string; args: ScriptArg[] }[] = [];
const host: BattleHost = {
  ...unwiredBattleHost,
  scriptEvent: (_g, name, args) => {
    events.push({ name, args });
  },
  fleetsChanged: () => {},
  selectedFleet: () => null,
  clearSelection: () => {},
  redrawStar: () => {},
};
const seq = (...v: number[]) =>
  ({ rand: () => (v.length ? v.shift()! : 0) }) as never;

describe("004ac800 brief battle", () => {
  it("the stronger first side wins: the enemy fleet dies, both races get an event", () => {
    events.length = 0;
    const { g, s } = g0();
    g.races[1].enemies = new Set([2]);
    g.races[2].enemies = new Set([1]);
    const a = createFleet(g, [grp(1, design(100, 100))], s);
    const b = createFleet(g, [grp(2, design(1, 1))], s);
    runBriefBattle(g, seq(0), host, s, 1);
    expect(b.owner).toBe(9);
    expect(a.owner).toBe(1);
    expect(a.groups.length).toBe(1);
    expect(events.map((e) => e.name)).toEqual([
      "BRIEF BATTLE FINISHED 1",
      "BRIEF BATTLE FINISHED 2",
    ]);
    expect(events[0].args.map((x) => x.value)).toEqual([s, 2, 0]); // opponent 2, race 1 not lost
    expect(events[1].args.map((x) => x.value)).toEqual([s, 1, 1]); // race 2 lost
  });
  it("when the first side loses the roll its fleet dies instead", () => {
    events.length = 0;
    const { g, s } = g0();
    g.races[1].enemies = new Set([2]);
    g.races[2].enemies = new Set([1]);
    const a = createFleet(g, [grp(1, design(100, 100))], s);
    const b = createFleet(g, [grp(2, design(1, 1))], s);
    runBriefBattle(g, seq(999, 0), host, s, 1); // win 1000 < 999 is false, so use a weak first side:
    expect(a.owner).toBe(1);
    expect(b.owner).toBe(9);
    const { g: g2, s: s2 } = g0();
    g2.races[1].enemies = new Set([2]);
    g2.races[2].enemies = new Set([1]);
    const a2 = createFleet(g2, [grp(1, design(1, 1))], s2);
    const b2 = createFleet(g2, [grp(2, design(100, 100))], s2);
    runBriefBattle(g2, seq(999, 0), host, s2, 1);
    expect(a2.owner).toBe(9);
    expect(b2.owner).toBe(2);
  });
});

describe("004ad290 enter orbit", () => {
  it("joins the star, announces itself and fights the enemy standing there", () => {
    events.length = 0;
    const { g, s } = g0();
    g.races[1].enemies = new Set([2]);
    g.races[2].enemies = new Set([1]);
    const b = createFleet(g, [grp(2, design(1, 1))], s);
    const a = createFleet(g, [grp(1, design(100, 100), 3)], g.stars[1]);
    g.stars[1].fleets.splice(g.stars[1].fleets.indexOf(a), 1);
    a.star = g.stars[1];
    g.stars[1].transit.push(a);
    a.route = [s];
    const rng = seq(0);
    enterOrbit(g, rng, 0, undefined as never, host, a, s);
    expect(a.star).toBe(s);
    expect(g.stars[1].transit).not.toContain(a);
    expect(a.route).toEqual([]);
    expect(events[0].name).toBe("FLEET 1 ENTERED ORBIT");
    expect(b.owner).toBe(9);
    expect(events.filter((e) => e.name.startsWith("BRIEF")).length).toBe(2);
  });
  it("the interactive battle is a seam that throws", () => {
    const { g, s } = g0();
    g.races[1].enemies = new Set([g.player]);
    g.races[g.player].enemies = new Set([1]);
    createFleet(g, [grp(g.player, design(1, 1))], s);
    const a = createFleet(g, [grp(1, design(1, 1), 3)], g.stars[1]);
    expect(() =>
      enterOrbit(g, seq(0), 0, undefined as never, host, a, s),
    ).toThrow(/battle not wired/);
  });
});
