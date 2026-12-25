import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";
import { makeGalaxyScriptState } from "../../../../src/game/engine/ai/scriptbind";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import {} from "../../../../src/game/engine/ai/model";
import type { ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import { addFleetToStar, createFleet, moveToTransit, removeFleet, setFleetRoute } from "../../../../src/game/engine/ai/fleetops";
import { logMessage } from "../../../../src/game/engine/ai/messages";
import { UINT32_MAX } from "../../../../src/game/engine/ai/nativeInts";

const g0 = () =>
  buildGalaxy(
    parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    [],
    6,
  );
const design = (range: number): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  health: 10,
  shipClass: 2,
  attack: 1,
  defence: 1,
  range,
  refs: 1,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});
const grp = (d: ShipDesign, owner: number, state = 0): ShipGroup => ({
  kind: 8,
  state,
  target: null,
  design: d,
  count: 1,
  modules: 0,
  children: [],
  loaded: 0,
  range: 0,
  owner,
});

describe("fleet ops", () => {
  it("createFleet: name counter bumps twice, head of list, tail of star, range for non-player", () => {
    const g = g0();
    const s = g.stars[0];
    const d = design(50);
    const f1 = createFleet(g, [grp(d, 2)], s);
    const f2 = createFleet(g, [grp(d, 3)], s);
    expect([f1.name, f2.name]).toEqual(["N12", "N14"]);
    expect(g.fleets[0]).toBe(f2);
    expect(s.fleets).toEqual([f1, f2]);
    expect(s.fleetOwners.has(2) && s.fleetOwners.has(3)).toBe(true);
    expect(f1.groups[0].range).toBe(50);
    const mine = createFleet(g, [grp(d, 6)], s);
    expect(mine.groups[0].range).toBe(0);
  });
  it("removeFleet keeps the record with owner 9, drops the groups and purges messages", () => {
    const g = g0();
    const s = g.stars[0];
    const d = design(1);
    const f = createFleet(g, [grp(d, 2)], s);
    logMessage(g, 7, f, "x");
    removeFleet(g, f);
    expect(f.owner).toBe(9);
    expect(g.fleets).toContain(f);
    expect(s.fleets).not.toContain(f);
    expect(d.refs).toBe(0);
    expect(g.messages.ref[0]).toBeNull();
    expect(s.fleetOwners.has(2)).toBe(false);
  });
  it("setFleetRoute: range check, transit list, arrival message", () => {
    const g = g0();
    const s = g.stars[0];
    const next = s.links[0].star;
    const f = createFleet(g, [grp(design(0), 6)], s);
    setFleetRoute(g, f, [s, next]); // range 0 < dist: route refused, player idle fleet gets the message
    expect(f.route).toEqual([]);
    expect(g.messages.count).toBe(1);
    expect(g.messages.texts[0]).toContain(s.name);
    f.groups[0].range = UINT32_MAX;
    setFleetRoute(g, f, [s, next]);
    expect(f.route).toEqual([next]);
    expect(s.fleets).not.toContain(f);
    expect(s.transit).toEqual([f]);
    expect(f.hopLength).toBe(s.links[0].dist);
    removeFleet(g, f);
    expect(s.transit).toEqual([]);
  });
  it('a fleet that is already the head of the list is the native fatal_error("!")', () => {
    const g = g0();
    const s = g.stars[0];
    const f = createFleet(g, [grp(design(1), 2)], s);
    expect(() => addFleetToStar(s, f)).toThrow(/native fatal_error/);
    moveToTransit(f);
    expect(s.transit).toEqual([f]);
    expect(() => moveToTransit(f)).toThrow(/native fatal_error/);
  });
  it("message ring compacts the texts at 0x3ff entries", () => {
    const g = g0();
    g.messages.notifyKinds = new Set([8]); // only kind 8 raises the flag (the native default of a loaded save); a new game shows every kind
    for (let i = 0; i < 0x3ff; i++) {
      logMessage(g, 1, null, `m${i}`);
    }
    expect(g.messages.count).toBe(0x3ff);
    logMessage(g, 1, null, "new");
    expect(g.messages.count).toBe(0x201);
    expect(g.messages.texts[0]).toBe("m512");
    expect(g.messages.texts[510]).toBe("m1022");
    expect(g.messages.texts[0x200]).toBe("new");
    expect(g.messages.newFlag).toBe(false);
    logMessage(g, 8, null, "k8");
    expect(g.messages.newFlag).toBe(true);
  });
});

it("a reassigned fleet discovers its next star for the new empire", () => {
  const g = g0();
  const [start, next] = g.stars;
  const fleet = createFleet(g, [makeShipGroup(makeShipDesign(), { owner: 4 })], start);
  next.knownBy.clear();
  makeGalaxyScriptState(g).reassignRace(4, g.player);
  expect(start.fleetOwners.has(g.player)).toBe(true);
  expect(start.fleetOwners.has(4)).toBe(false);
  moveToTransit(fleet);
  addFleetToStar(next, fleet);
  expect(next.knownBy).toEqual(new Set([g.player]));
});
