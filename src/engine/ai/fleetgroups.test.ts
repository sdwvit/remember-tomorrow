import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseScenarioFull } from "../../game/scenarioFull";
import type { FleetInit, GroupInit } from "../types";
import { buildGalaxy, installFleetGroups } from "./galaxy";
import type { ShipDesign } from "./model";

const design = (id: number, name: string): ShipDesign =>
  ({
    id,
    invasionModules: 0,
    health: 10,
    shipClass: 2,
    attack: 1,
    defence: 1,
    range: 1,
    refs: 0,
    name,
    capacity: 0,
    costs: [0, 0, 0, 0, 0],
    sizeIndex: 0,
  }) as ShipDesign;
const group = (designId: number, designName?: string): GroupInit => ({
  designId,
  designName,
  kind: 0,
  state: 0,
  targetStarId: null,
  dpn: 0,
  count: 1,
  range: 0,
  colonyModules: 0,
  descentModules: 0,
  fighters: [],
});

describe("installFleetGroups: a group whose design id has no row (native 004b02e0 'Wrong designId')", () => {
  const scn = parseScenarioFull(
    readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")),
  );
  const fleet = (groups: GroupInit[]): FleetInit =>
    ({ id: 0, owner: 0, starId: 0, ships: [], groups, name: "f" }) as FleetInit;
  const known = design(5, "Known");
  const table = (id: number, name?: string) =>
    known.id === id ? known : [known].find((d) => d.name === name);
  it("takes the design by name when the id is absent", () => {
    const init = [fleet([group(68, "Known")])];
    const g = buildGalaxy(scn, init, 6);
    expect(installFleetGroups(g, init, table)).toEqual([]);
    expect(g.fleets[0].groups[0].design).toBe(known);
  });
  it("drops a group with neither id nor name, reports it and keeps the others", () => {
    const init = [fleet([group(5), group(68, "Gone")])];
    const g = buildGalaxy(scn, init, 6);
    const dropped = installFleetGroups(g, init, table);
    expect(dropped.map((x) => x.designId)).toEqual([68]);
    expect(g.fleets[0].groups).toHaveLength(1);
  });
});
