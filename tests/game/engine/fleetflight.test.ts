// A player fleet ordered to another star departs, moves in snapshot().fleets step by step and arrives (the path the star map takes: fleetOrder route, then advanceStep).
import { BODY_TABLE } from "../../../src/game/engine/ai/bodyTable";
import { autoLayout } from "../../../src/game/engine/ai/designeditor";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { createEngine } from "../../../src/game/engine/index";

it("new game: a built player ship appears as a fleet, can be routed, flies and arrives", () => {
  const e = createEngine({
    scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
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
    queue: e.planetQueue!(id)!.map((r) => r.name),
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
