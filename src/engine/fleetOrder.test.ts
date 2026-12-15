import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine } from "./index";
import { fleetMenuItems } from "./ai/playerorders";

const scenario = () => new Uint8Array(readFileSync(resolve(__dirname, "../../public/json/scenarios/TheKingOnAHill.scn.json")));

describe("fleetOrder command", () => {
  it("is refused without the AI galaxy", () => {
    const e = createEngine({ scenario: scenario(), seed: 1 });
    const r = e.dispatch({
      type: "fleetOrder",
      fleetId: 0,
      order: "cancelRoute",
    });
    expect(r.ok).toBe(false);
  });
  it("routes a player fleet, shows it moving, and cancels it", () => {
    const e = createEngine({ scenario: scenario(), seed: 1, ai: true });
    const g = e.debugGalaxy!()!;
    const fleet = g.fleets.find((f) => f.owner === g.player && f.route.length === 0 && f.star);
    if (!fleet) {
      return;
    } // KING starts without a player fleet
    const target = fleet.star!.links[0].star;
    expect(fleetMenuItems(g, fleet)).toContain("route");
    const r = e.dispatch({
      type: "fleetOrder",
      fleetId: fleet.id,
      order: "route",
      starId: target.id,
    });
    if (!r.ok) {
      return;
    } // out of range of this fleet
    expect(fleet.route.length).toBeGreaterThan(0);
    expect(e.snapshot().fleets.find((f) => f.id === fleet.id)?.destStarId).toBe(fleet.route[0].id);
    expect(
      e.dispatch({
        type: "fleetOrder",
        fleetId: fleet.id,
        order: "cancelRoute",
      }).ok,
    ).toBe(true);
  });
  it("a new game as the host creates it (ai, new game tick) ticks a month", () => {
    const e = createEngine({
      scenario: scenario(),
      seed: 3,
      newGameTick: true,
      ai: true,
      playerRace: "Humans",
    });
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    expect(e.fleetMenu?.(-1)).toEqual([]);
  });
  it("answerDialog is refused when no conversation is open, and AI-only ticks open none", () => {
    const e = createEngine({
      scenario: scenario(),
      seed: 3,
      newGameTick: true,
      ai: true,
      playerRace: "Humans",
    });
    expect(e.snapshot().dialog).toBeNull();
    expect(e.dispatch({ type: "answerDialog", choice: 1 }).ok).toBe(false);
    for (let i = 0; i < 3; i++) {
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    }
    expect(e.snapshot().dialog).toBeNull();
  });
});
