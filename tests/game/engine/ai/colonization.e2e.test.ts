// End to end through createEngine (new game, AI on): the player's colonize / land orders and the AI's own colonization.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEngine } from "../../../../src/game/engine/index";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { installScriptData } from "../../../../src/game/engine/ai/vmhost";
import type { Galaxy, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import { NO_EMPIRE } from "../../../../src/game/engine/ai/model";
import { RACES } from "../../../../src/game/engine/races";
import { readScriptText } from "../../../../src/game/engine/ai/vm/scriptFile";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

const scenario = () =>
  new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));
const newGame = (seed = 5) =>
  createEngine({
    scenario: scenario(),
    seed,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
  });

const design = (colony: number, descent: number): ShipDesign =>
  makeShipDesign({
    invasionModules: descent,
    colonyModules: colony,
    attack: 4,
    defence: 2,
    range: 50,
    refs: 1,
    name: "T",
    speed: 3,
  });
const group = (owner: number, colony: number, descent = 0): ShipGroup =>
  makeShipGroup(design(colony, descent), {
    kind: 1,
    count: 1,
    modules: colony,
    descent,
    range: 50,
    owner,
  });
const planetsOf = (g: Galaxy, e: number) => g.planets.filter((p) => p.owner === e).length;

describe("colonization end to end", () => {
  // The browser installs the compiled AI scripts at start (host/scriptData.ts).
  beforeAll(() => installScriptData({ text: readScriptText() }));
  afterAll(() => installScriptData(null));

  it("a player colony ship settles a free slot: the planet becomes the player's with an economy", () => {
    const e = newGame();
    const g = e.debugGalaxy!()!;
    const star = g.stars.find(
      (s) => s.slots.some((x) => x.owner === NO_EMPIRE) && !s.slots.some((x) => x.owner !== NO_EMPIRE),
    )!;
    const fleet = createFleet(g, [group(g.player, 2)], star);
    fleet.owner = g.player;
    expect(e.fleetMenu!(fleet.id)).toContain("colonize");
    const slots = e.fleetSlots!(fleet.id, "colonize");
    const before = planetsOf(g, g.player);
    expect(
      e.dispatch({
        type: "fleetOrder",
        fleetId: fleet.id,
        order: "colonize",
        slot: slots[0],
      }).ok,
    ).toBe(true);
    expect(planetsOf(g, g.player)).toBe(before + 1);
    const econ = e.snapshot().planets.find((p) => p.starId === star.id && p.econ?.empire === g.player)?.econ;
    expect(econ?.queue.length).toBeGreaterThan(0);
    expect(econ?.food).toBeGreaterThan(0);
  });

  it("landing troops on a foreign planet takes it at once (native 004a4fc0: the script does not turn a player attack into a war)", () => {
    const e = newGame();
    const g = e.debugGalaxy!()!;
    const foe = g.races.map((_, i) => i).find((i) => i !== g.player && g.planets.some((p) => p.owner === i))!;
    const star = g.stars.find((s) => s.slots.some((x) => x.owner === foe))!;
    const idx = star.slots.findIndex((x) => x.owner === foe);
    const fleet = createFleet(g, [group(g.player, 0, 3)], star);
    fleet.owner = g.player;
    expect(
      e.dispatch({
        type: "fleetOrder",
        fleetId: fleet.id,
        order: "landTroops",
        slot: idx,
      }).ok,
    ).toBe(true);
    expect(star.slots[idx].owner).toBe(g.player);
    expect(fleet.groups[0].descent).toBe(2);
    expect(e.snapshot().planets.find((p) => p.starId === star.id && p.econ?.empire === g.player)).toBeDefined();
  });

  it("an auto scout explores unknown stars and never runs out of fuel away from a refuelling star", () => {
    const e = newGame();
    const g = e.debugGalaxy!()!;
    const home = g.stars.find((s) => s.presence.has(g.player))!;
    const ship = group(g.player, 0);
    ship.design.range = ship.range = 7000; // the tunnels of this map are about 3100 long: one out and back
    ship.design.speed = 30;
    const fleet = createFleet(g, [ship], home);
    fleet.owner = g.player;
    const known = () => g.stars.filter((s) => s.knownBy.has(g.player)).length;
    const before = known();
    expect(e.dispatch({ type: "fleetOrder", fleetId: fleet.id, order: "autoScout" }).ok).toBe(true);
    expect(e.fleetMenu!(fleet.id)).toContain("cancelAutoScout");
    for (let i = 0; i < 60; i++) {
      if (e.snapshot().dialog) {
        e.dispatch({ type: "answerDialog", choice: 0 });
      }
      e.dispatch({ type: "advanceTick" });
      expect(fleet.groups[0].range).toBeGreaterThanOrEqual(0);
    }
    expect(known()).toBeGreaterThanOrEqual(before + 8); // the 8 stars one tunnel from home, back home after each
    expect(e.dispatch({ type: "fleetOrder", fleetId: fleet.id, order: "cancelAutoScout" }).ok).toBe(true);
    expect(fleet.autoScout).toBe(false);
  });

  it("AI empires colonize free planets within 40 game years (480 months)", () => {
    const e = newGame(5);
    const g = e.debugGalaxy!()!;
    const start = g.races.map((_, i) => planetsOf(g, i));
    // A script conversation (first contact) stops the clock until it is answered, so a loop must answer it (the UI does). one advanceTick = one game month (10 ticks), so 480 advances = 40 game years. On seed 5 the first AI fleet appears in month 158 (13 years) and the first new colony in month 190.
    for (let i = 0; i < 480; i++) {
      if (e.snapshot().dialog) {
        e.dispatch({ type: "answerDialog", choice: 0 });
      }
      e.dispatch({ type: "advanceTick" });
    }
    const gained = g.races.map((_, i) => planetsOf(g, i) - start[i]);
    expect(gained.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(10);
    expect(g.fleets.length).toBeGreaterThan(10);
  });

  it("the speaker of a first-contact conversation is already met while its dialog is open (deliberate rule, not native order)", () => {
    const e = newGame();
    const metOf = (race: string) => e.snapshot().diplomacy?.entries.find((x) => x.race === race)?.met;
    for (let month = 0; month < 500 && !e.snapshot().dialog; month++) {
      e.dispatch({ type: "advanceTick" });
    }
    const dialog = e.snapshot().dialog!;
    expect(dialog.speakerRace).not.toBeNull();
    const speaker = RACES[dialog.speakerRace!].name;
    expect(metOf(speaker)).toBe(true);
    expect(e.snapshot().diplomacy?.entries.filter((x) => x.met).length).toBeGreaterThan(0);
  });
});
