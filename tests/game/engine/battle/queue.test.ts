import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { createFleet } from "../../../../src/game/engine/ai/fleetops";
import { buildGalaxy } from "../../../../src/game/engine/ai/galaxy";
import type { ShipDesign, ShipGroup, Star } from "../../../../src/game/engine/ai/model";
import type { ScriptHost } from "../../../../src/game/engine/ai/script";
import { makeTurnHost } from "../../../../src/game/engine/aiHost";
import { MsvcRng } from "../../../../src/game/engine/rng";
import type { EngineCtx } from "../../../../src/game/engine/context";
import { dumpState, loadState } from "../../../../src/game/engine/snapshot/state";
import { startNextBattle, type BattleSlot } from "../../../../src/game/engine/battle/pending";
import type { BattleResult } from "../../../../src/game/engine/battle/types";

const PLAYER = 5;
const FOE = 1;
const design = (name: string): ShipDesign => ({
  id: 1,
  invasionModules: 0,
  colonyModules: 0,
  health: 10,
  shipClass: 2,
  attack: 5,
  defence: 5,
  range: 9,
  refs: 50,
  name,
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});
const grp = (owner: number, d: ShipDesign): ShipGroup => ({
  kind: 4,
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
const result = (outcome: "won" | "lost"): BattleResult => ({
  outcome,
  playerSurvivors: [],
  enemySurvivors: [],
  playerHealth: [outcome === "won" ? 10 : 0],
  enemyHealth: [outcome === "won" ? 0 : 10],
  ticks: 1,
});

const setup = () => {
  const scn = readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"));
  const g = buildGalaxy(parseScenarioFull(scn), [], 6);
  g.player = PLAYER;
  g.races[PLAYER].enemies.add(FOE);
  g.races[FOE].enemies.add(PLAYER);
  const stars = g.stars.slice(0, 2);
  for (const s of stars) {
    s.fleets = [];
    s.fleetOwners = new Set();
    s.transit = [];
    createFleet(g, [grp(PLAYER, design("Mine"))], s);
    createFleet(g, [grp(FOE, design("Theirs"))], s);
  }
  const slot: BattleSlot = { pending: null, queue: [] };
  const script = { ask: () => 0 } as unknown as ScriptHost;
  const host = makeTurnHost(script, { rng: new MsvcRng(1) } as never, slot);
  const fight = (star: Star) =>
    host.interactiveBattle(g, {
      star,
      opponent: FOE,
      fleetOwnerIsForeign: true,
      playerRetreat: null,
      opponentRetreat: null,
    });
  const finish = (outcome: "won" | "lost") => {
    slot.pending!.resolve(result(outcome));
    startNextBattle(slot);
  };
  const owners = (s: Star) => s.fleets.filter((f) => f.groups.length > 0).map((f) => f.owner);
  return { g, stars, slot, fight, finish, owners };
};

describe("two battles of the player in the same step", () => {
  it("plays both, each with its own result", () => {
    const { stars, slot, fight, finish, owners } = setup();
    fight(stars[0]);
    fight(stars[1]);
    expect(slot.pending!.place).toBe(stars[0].name);
    expect(owners(stars[1])).toEqual(expect.arrayContaining([PLAYER, FOE])); // not fought yet
    finish("lost");
    expect(owners(stars[0])).toEqual([FOE]);
    expect(slot.pending!.place).toBe(stars[1].name);
    expect(owners(stars[1])).toEqual(expect.arrayContaining([PLAYER, FOE]));
    finish("won");
    expect(owners(stars[1])).toEqual([PLAYER]);
    expect(slot).toEqual({ pending: null, queue: [] });
  });

  it("drops a second fight at the same star when the first left one side only", () => {
    const { stars, slot, fight, finish } = setup();
    fight(stars[0]);
    fight(stars[0]);
    finish("lost");
    expect(slot).toEqual({ pending: null, queue: [] });
  });

  it("a save keeps the queued fight, at the star of the saved galaxy", () => {
    const { g, stars, slot, fight } = setup();
    fight(stars[0]);
    fight(stars[1]);
    const ctx = { galaxy: g, battle: slot, diplomacy: { dump: () => ({}) }, rng: { dump: () => ({}) } };
    const saved = JSON.parse(JSON.stringify(dumpState(ctx as unknown as EngineCtx)));
    const back = loadState(saved, null);
    expect(back.battle!.star).toBe(back.galaxy.stars[0]);
    expect(back.battleQueue.map((b) => b.star)).toEqual([back.galaxy.stars[1]]);
    expect(back.battleQueue[0].star).toBe(back.galaxy.stars[1]);
  });
});
