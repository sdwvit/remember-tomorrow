import { makeShipDesign, makeShipGroup } from "../../../../helpers/ships";
import { makeGalaxyScriptState } from "../../../../../src/game/engine/ai/scriptbind";
import type { Galaxy } from "../../../../../src/game/engine/ai/model";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unportedEngineState } from "../../../../../src/game/engine/ai/script";
import { createMemoryState } from "../../../../../src/game/engine/ai/vm/memoryState";
import { Interpreter, SCRIPT_FALSE, SCRIPT_TRUE } from "../../../../../src/game/engine/ai/vm/interp";
import { parseRtqText } from "../../../../../src/game/engine/ai/vm/rtqtext";
import { readScriptText } from "../../../../../src/game/engine/ai/vm/scriptFile";

const gen = parseRtqText(readScriptText());

describe("script interpreter", () => {
  it("declares the class scopes from the class block", () => {
    const vm = new Interpreter(gen, unportedEngineState);
    vm.initClasses();
    expect(vm.scopes.get(1)!.attrs.get("RELATIONS")!.value).toBe(5);
    expect(vm.scopes.get(1)!.methods.get("GETMAYATTACK")).toBe(153);
  });
});

function registeredRaces(random: () => number = () => 0) {
  const state = createMemoryState();
  const vm = new Interpreter(gen, state, random);
  vm.initClasses();
  for (let race = 0; race < 9; race++) {
    vm.ask(`REGISTER RACE ${race}`);
  }
  return { vm, state };
}

describe("statements", () => {
  it("answers GET MAY ATTACK like the KING oracle", () => {
    const answers = (random: number) => {
      const { vm } = registeredRaces(() => random);
      const set = (race: number, attr: string, value: number) => {
        vm.scopes.get(race + 2)!.attrs.get(attr)!.value = value;
      };
      // oracle (king_galaxy.json scriptLog): races 1, 2, 4 answer 1, races 0, 3, 5, 7, 8 answer 0.
      // Races 0, 3, 4, 8 answer by NotVisitedPresent alone; race 1 rolls a 50/50 choice (answer 1 on option 2); 2 answers 1 when nothing is left to visit, else rolls; 5 and 7 never attack.
      set(1, "NOTCOLONIZEDCOUNT", 0);
      for (const race of [2, 4]) {
        set(race, "NOTVISITEDPRESENT", SCRIPT_FALSE);
      }
      for (const race of [0, 3, 8]) {
        set(race, "NOTVISITEDPRESENT", SCRIPT_TRUE);
      }
      return [0, 1, 2, 3, 4, 5, 7, 8].map((race) => vm.ask(`GET MAY ATTACK ${race}`));
    };
    expect(answers(0)).toEqual([0, 0, 1, 0, 1, 0, 0, 0]); // first option (answer 0); the oracle rolled option 2 for race 1
    expect(answers(0.99)).toEqual([0, 1, 1, 0, 1, 0, 0, 0]);
  });

  it("starts a war and makes an alliance through the script", () => {
    const { vm, state } = registeredRaces();
    vm.ask("START WAR", [
      { cell: 0, value: 0 },
      { cell: 1, value: 1 },
    ]);
    expect(state.isAtWar(0, 1)).toBe(true);
    expect(state.isAtWar(1, 0)).toBe(true);
    vm.ask("CREATE ALLIANCE", [
      { cell: 0, value: 2 },
      { cell: 1, value: 3 },
    ]);
    expect(state.isAllied(2, 3)).toBe(true);
    expect(state.partnershipLevel(2, 3)).toBe(3);
  });

  it("answers GET RELATIONS VALUE from the Relations attribute", () => {
    const { vm } = registeredRaces();
    expect(vm.ask("GET RELATIONS VALUE 4")).toBe(5);
  });
});

it("disarms only the Sharatars when they accept the player's peace counteroffer", () => {
  const { vm, state } = registeredRaces();
  const fleet = (owner: number) => ({
    owner,
    groups: [3, 4, 8].map((sizeIndex) => makeShipGroup(makeShipDesign({ sizeIndex }), { owner })),
  });
  const fleets = [fleet(0), fleet(6)];
  const bindings = makeGalaxyScriptState({ fleets, player: 6, races: Array.from({ length: 9 }, () => ({ present: true })) } as unknown as Galaxy);
  const banned: number[] = [];
  Object.assign(state, {
    fleetsOfRace: bindings.fleetsOfRace,
    groupsOf: bindings.groupsOf,
    shipGroupHullSize: bindings.shipGroupHullSize,
    removeShipGroup: bindings.removeShipGroup,
    setNoHeavyShips: (race: number) => banned.push(race),
  });
  vm.ask("SET PLAYER RACE", [{ cell: 0, value: 6 }]);
  state.declareWar(0, 6);
  vm.callByName(2, "AskForPeace");
  vm.answerDialog(3);
  vm.answerDialog(0);
  expect(state.isAtWar(0, 6)).toBe(false);
  expect(banned).toEqual([0]);
  expect(fleets.map((f) => f.groups.map((group) => group.design.sizeIndex))).toEqual([[3], [3, 4, 8]]);
});
