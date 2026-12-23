import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import {
  addInvasion,
  deleteInvasion,
  isInvasionStart,
  targetStartingFrom,
} from "../../../../src/game/engine/ai/invasionlist";
import {
  cancelInvader,
  cancelStateTwoSix,
  clearQueueBucket,
  orderAttackersToHoldStar,
} from "../../../../src/game/engine/ai/ordercancel";
import type { InvasionRecord, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";

const g0 = () =>
  buildGalaxy(
    parseScenarioFull(
      readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
    [],
    6,
  );
const d: ShipDesign = {
  id: 1,
  invasionModules: 0,
  colonyModules: 1,
  health: 10,
  shipClass: 2,
  attack: 4,
  defence: 2,
  range: 9,
  refs: 1,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
};
const grp = (
  kind: number,
  state: number,
  target: ShipGroup["target"] = null,
): ShipGroup => ({
  kind,
  state,
  target,
  design: d,
  count: 5,
  modules: 0,
  children: [],
  loaded: 0,
  range: 9,
  owner: 1,
});
const rec = (
  g: ReturnType<typeof g0>,
  i: number,
  primary = false,
): InvasionRecord => ({
  target: g.stars[i],
  start: null,
  value: 1,
  primary,
  plannedEnemies: new Set(),
  executing: false,
});

describe("invasion list", () => {
  it("a primary record goes to the head, others to the tail; lookups by start", () => {
    const g = g0();
    const a = rec(g, 0),
      b = rec(g, 1, true),
      c = rec(g, 2);
    addInvasion(g, 1, a);
    addInvasion(g, 1, c);
    addInvasion(g, 1, b);
    expect(g.ai[1].invasions).toEqual([b, a, c]);
    c.start = g.stars[5];
    expect(targetStartingFrom(g, 1, g.stars[5])).toBe(g.stars[2]);
    expect(isInvasionStart(g, undefined as never, 0, 1, g.stars[5])).toBe(true);
    deleteInvasion(g, 1, a);
    expect(g.ai[1].invasions).toEqual([b, c]);
  });
});

describe("order cancelling", () => {
  it("0049afa0: a non-player fleet in state 2 aimed at the star is freed and its route trimmed", () => {
    const g = g0();
    const s = g.stars[0];
    const f = createFleet(g, [grp(1, 2, g.stars[3])], s);
    f.route = [g.stars[3], g.stars[4], g.stars[5]];
    cancelStateTwoSix(g, g.stars[3], f);
    expect(f.route).toEqual([g.stars[3]]);
    expect(f.groups[0].state).toBe(0);
    expect(f.groups[0].target).toBeNull();
  });
  it("0049b0d0: a state-4 invader releases the executing flag of its target's records", () => {
    const g = g0();
    const s = g.stars[0];
    const f = createFleet(g, [grp(4, 4, g.stars[3])], s);
    f.owner = 1;
    const r = rec(g, 3);
    r.executing = true;
    addInvasion(g, 1, r);
    cancelInvader(g, g.stars[3], f);
    expect(r.executing).toBe(false);
    expect(f.groups[0].state).toBe(0);
  });
  it("004af650 drops build-star-less nodes and strips the others", () => {
    const g = g0();
    const s = g.stars[0];
    const keep = {
      empire: 1,
      kind: 0,
      sub: 0,
      target: s,
      flag: 3,
      serial: 1,
      buildStar: g.stars[1],
    };
    const drop = { empire: 1, kind: 0, sub: 0, target: s, flag: 3, serial: 2 };
    const q = [{ key: s, nodes: [drop, keep] }];
    clearQueueBucket(q, s);
    expect(q[0].nodes).toEqual([keep]);
    expect(keep.target).toBeNull();
    expect(keep.flag).toBe(0);
  });
  it("0049b450 holds resting attackers", () => {
    const g = g0();
    const s = g.stars[0];
    const f = createFleet(g, [grp(5, 0), grp(5, 0)], s);
    orderAttackersToHoldStar(s, 1);
    expect(f.groups.map((x) => [x.state, x.target])).toEqual([
      [8, s],
      [8, s],
    ]);
  });
});
