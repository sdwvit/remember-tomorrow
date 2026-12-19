// A player fleet ordered to another star departs, moves in snapshot().fleets step by step and arrives (the path the star map takes: fleetOrder route, then advanceStep).
import { BODY_TABLE } from "./ai/bodyTable";
import { autoLayout } from "./ai/designeditor";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { createEngine } from "./index";
import { loadNativeSave } from "../../tools/native-save/nativeSave";
import type { Equip } from "../game/equip";

const equip = JSON.parse(readFileSync(resolve(__dirname, "../../public/json/design/equip.json"), "utf8")) as Equip[];
const nativeSave = (name: string) => {
  const base = resolve(__dirname, "../../tools/native-save/fixtures", name);
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  return loadNativeSave(files, 7, equip).init;
};

it("a player fleet flies to the next star and arrives", () => {
  const e = createEngine({ ...nativeSave("native_save8"), ai: true });
  const g = e.debugGalaxy!()!;
  const mine = g.fleets.find((f) => f.owner === g.player && f.star && f.groups.length > 0);
  expect(mine, "the save has a player fleet").toBeTruthy();
  for (let i = 0; i < 400 && mine!.route.length > 0; i++) {
    expect(e.dispatch({ type: "advanceStep" }).ok).toBe(true);
  } // the save's fleet is mid-flight: let it land first
  const fleet = mine!.route.length === 0 ? mine : undefined;
  expect(fleet, "the save has a resting player fleet").toBeTruthy();
  for (const grp of fleet!.groups) {
    grp.range = grp.design.range;
  } // the fleet used its fuel on the way: refuel it (the star is not a friendly port)
  const target = fleet!
    .star!.links.map((l) => l.star)
    .find(
      (s) =>
        e.dispatch({
          type: "fleetOrder",
          fleetId: fleet!.id,
          order: "route",
          starId: s.id,
        }).ok,
    );
  expect(target, "a reachable neighbour").toBeTruthy();
  const view = () => e.snapshot().fleets.find((f) => f.id === fleet!.id)!;
  const v0 = view();
  expect(v0.moving).toBe(true);
  expect(v0.destStarId).toBe(target!.id);
  expect(v0.etaStepsTotal).toBeGreaterThan(0);
  let last = v0.progress,
    steps = 0;
  while (view().moving && steps < 400) {
    expect(e.dispatch({ type: "advanceStep" }).ok).toBe(true);
    steps++;
    const v = view();
    if (v.moving && v.fromStarId === v0.fromStarId) {
      expect(v.progress).toBeGreaterThanOrEqual(last);
    }
    if (v.moving) {
      last = v.progress;
    }
  }
  const v = view();
  console.log("FLIGHT", {
    steps,
    eta: v0.etaStepsTotal,
    at: v.starId,
    target: target!.id,
  });
  expect(v.moving).toBe(false);
  expect(v.starId).toBe(target!.id);
  expect(Math.abs(steps - v0.etaStepsTotal!)).toBeLessThanOrEqual(1);
});

it("new game: a built player ship appears as a fleet, can be routed, flies and arrives", () => {
  const e = createEngine({
    scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    seed: 3,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
  });
  const g = e.debugGalaxy!()!;
  const planet = g.planets.find((p) => p.owner === g.player)!;
  const id = planet.planetId;
  expect(e.dispatch({ type: "projectChoose", planetId: id, item: "cancelAutomaton" }).ok).toBe(true);
  const body = BODY_TABLE.find((b) => b && b.race === g.player && b.class >= 2 && b.typeNo <= 8)!;
  expect(
    e.dispatch({
      type: "saveDesign",
      draft: {
        name: "Flyer",
        bodyId: body.id,
        layers: autoLayout(
          body.id,
          Array.from({ length: 5 }, () => ({ tech: "SCCL0", forClass: body.class })),
        )!, // the tanks set the range: 5000 covers the map's longest link
      },
    }).ok,
  ).toBe(true);
  const pick = e.projectChoices!(id, "ship").find((r) => r.label === "Flyer")!;
  expect(
    e.dispatch({
      type: "projectChoose",
      planetId: id,
      item: "ship",
      choice: pick.id,
    }).ok,
  ).toBe(true);
  const mine = () => g.fleets.filter((f) => f.owner === g.player);
  let steps = 0;
  while (mine().length === 0 && steps < 2400) {
    expect(e.dispatch({ type: "advanceStep" }).ok).toBe(true);
    steps++;
  }
  console.log("BUILT", {
    steps,
    fleets: mine().length,
    queue: e.planetQueue!(id)!.map((r) => r.label),
  });
  expect(mine().length, "the queued ship was built").toBeGreaterThan(0);
  const fleet = mine()[0];
  expect(fleet.star).toBeTruthy();
  expect(e.fleetMenu!(fleet.id)).toContain("route");
  const target = fleet
    .star!.links.map((l) => l.star)
    .find(
      (st) =>
        e.dispatch({
          type: "fleetOrder",
          fleetId: fleet.id,
          order: "route",
          starId: st.id,
        }).ok,
    );
  expect(target, "a star in jump range").toBeTruthy();
  const view = () => e.snapshot().fleets.find((f) => f.id === fleet.id)!;
  const v0 = view();
  expect(v0).toMatchObject({
    moving: true,
    destStarId: target!.id,
    starId: null,
  });
  let flight = 0;
  while (view().moving && flight < 600) {
    expect(e.dispatch({ type: "advanceStep" }).ok).toBe(true);
    flight++;
  }
  console.log("FLIGHT2", { flight, eta: v0.etaStepsTotal });
  expect(view()).toMatchObject({ moving: false, starId: target!.id });
  expect(Math.abs(flight - v0.etaStepsTotal!)).toBeLessThanOrEqual(1);
});

it("AI fleets fly too: in a native save the moving fleets of other empires change position and some arrive", () => {
  const e = createEngine({ ...nativeSave("native_save8"), ai: true });
  const g = e.debugGalaxy!()!;
  const at = () =>
    new Map(
      e
        .snapshot()
        .fleets.filter((f) => f.owner !== g.player)
        .map((f) => [f.id, f]),
    );
  const before = at();
  const movingBefore = [...before.values()].filter((f) => f.moving);
  expect(movingBefore.length).toBeGreaterThan(0);
  for (let i = 0; i < 30; i++) {
    expect(e.dispatch({ type: "advanceStep" }).ok).toBe(true);
  }
  const after = at();
  const changed = movingBefore.filter((f) => {
    const a = after.get(f.id);
    return !a || a.x !== f.x || a.y !== f.y || a.z !== f.z || a.starId !== f.starId;
  });
  expect(changed.length).toBeGreaterThan(0);
  expect(movingBefore.some((f) => after.get(f.id)?.starId != null)).toBe(true); // at least one landed
});
