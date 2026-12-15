import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseDipsav } from "../../../../tools/native-save/native/dipsav";
import { createMemoryState } from "./memoryState";
import { Interpreter } from "./interp";
import { loadSavedWorld, racesWithRules } from "./loadworld";
import { parseRtqText } from "./rtqtext";
import { readScriptText } from "./scriptFile";

const gen = parseRtqText(readScriptText());
const saved = parseDipsav(new Uint8Array(readFileSync("tools/native-save/fixtures/native_save8/dipsav.11")));

describe("loading the script world of a native save", () => {
  it("finds the races that still have event rules", () => {
    expect(racesWithRules(saved)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("applies attribute values, list attributes and cells", () => {
    const vm = new Interpreter(gen, createMemoryState());
    vm.initClasses();
    for (const race of racesWithRules(saved)) {
      vm.ask(`REGISTER RACE ${race}`);
    }
    expect(vm.scopes.get(3)!.attrs.get("RELATIONS")!.value).toBe(5);
    expect(vm.lists.get("6.TECHNOLOGYPATH")!.length).toBe(1);
    loadSavedWorld(vm, saved);
    expect(vm.scopes.get(3)!.attrs.get("RELATIONS")!.value).toBe(4); // the save's value
    expect(vm.scopes.get(2)!.attrs.get("NOTCOLONIZEDCOUNT")!.value).toBe(1);
    expect(vm.ask("GET RELATIONS VALUE 1")).toBe(4);
    expect(vm.stringVars.get(0)).toBe("ROOM_URGANS");
    expect(vm.lists.get("6.TECHNOLOGYPATH")).toEqual([{ kind: "string", value: "SCALAGA" }]); // the save's own list (read from the object it indexes)
  });
});

it("restores the remembered weighted choices and run-once keys", () => {
  const vm = new Interpreter(gen, createMemoryState());
  vm.initClasses();
  for (const race of racesWithRules(saved)) {
    vm.ask(`REGISTER RACE ${race}`);
  }
  loadSavedWorld(vm, saved);
  const memory = vm as unknown as {
    decisions: Map<string, number>;
    onceKeys: Set<string>;
  };
  expect(memory.decisions.get("4:27")).toBe(2);
  expect([...memory.onceKeys].sort()).toEqual(["10:7", "5:7", "9:7"]);
});

it("forgets a restored choice when its timer runs out", () => {
  const vm = new Interpreter(gen, createMemoryState());
  vm.initClasses();
  for (const race of racesWithRules(saved)) {
    vm.ask(`REGISTER RACE ${race}`);
  }
  loadSavedWorld(vm, saved);
  const memory = vm as unknown as {
    decisions: Map<string, number>;
    onceKeys: Set<string>;
  };
  vm.advanceTime(232);
  expect(memory.decisions.has("4:27")).toBe(true); // 233 time units were left
  vm.advanceTime(1);
  expect(memory.decisions.has("4:27")).toBe(false);
  expect(memory.onceKeys.has("9:7")).toBe(true); // 1171 left
});
