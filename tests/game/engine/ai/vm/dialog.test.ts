import { describe, expect, it } from "vitest";
import { unportedEngineState } from "../../../../../src/game/engine/ai/script";
import { createMemoryState } from "../../../../../src/game/engine/ai/vm/memoryState";
import { Interpreter } from "../../../../../src/game/engine/ai/vm/interp";
import { Kind } from "../../../../../src/game/engine/ai/vm/kinds";
import type { RtqGen, ScriptNode } from "../../../../../src/game/engine/ai/vm/rtqgen";

// A hand-built script: ON "HELLO" says a question with two options, reads the menu in a condition, a switch and an assignment, and sets variables so the branch taken is visible.
const node = (type: number, children: ScriptNode[] = [], extra: Partial<ScriptNode> = {}): ScriptNode => ({
  type,
  value: 0,
  children,
  ...extra,
});
const int = (value: number) => node(Kind.integer, [], { value });
const str = (text: string) => node(Kind.string, [], { text });
const v = (id: number) => node(Kind.intVar, [], { value: id });
const set = (id: number, value: number) => node(Kind.assign, [v(id), int(value)]);
const menu = () => node(Kind.askMenu);
const hello = (body: ScriptNode[]) =>
  node(Kind.onTrigger, [node(Kind.eventPattern, [], { text: "HELLO" }), node(Kind.block, body)]);
const script = (body: ScriptNode[]): RtqGen => ({
  phrases: [],
  header: [],
  tops: [
    {
      offset: 0,
      node: node(Kind.classBlock, [node(Kind.block, [hello(body)])]),
    },
  ],
});
const question = [
  node(Kind.say, [str("Pick")]),
  node(Kind.sayOption, [str("A"), int(1)]),
  node(Kind.sayOption, [str("B"), int(2)]),
];

const vmOf = (body: ScriptNode[]) => {
  const vm = new Interpreter(script(body), createMemoryState());
  vm.initClasses();
  return vm;
};

describe("a script run that waits for the player's choice", () => {
  it("waits for a conversation in a comparison block and uses the returned choice", () => {
    const operand = node(Kind.block, [...question, node(Kind.returnValue, [menu()])]);
    const vm = vmOf([node(Kind.ifThenElse, [node(Kind.equal, [operand, int(2)]), set(5, 20), set(5, 10)])]);
    vm.ask("HELLO");
    expect(vm.pendingDialog?.text).toBe("Pick");
    vm.answerDialog(2);
    expect(vm.intVars.get(5)).toBe(20);
  });

  it("expires a repeating post-battle peace check restored from an older save", () => {
    const vm = vmOf([]);
    vm.triggers.push({
      id: -16,
      patterns: [],
      cancelPatterns: [],
      body: node(Kind.inlineCall, [], { value: 11 }),
      remaining: null,
      savedThis: 0,
      savedObjRefs: new Map(),
      timer: 1,
      timerStart: 1,
    });
    const restored = vmOf([]);
    restored.importState(vm.exportState());
    expect(restored.triggers.find((t) => t.id === -16)?.remaining).toBe(1);
  });

  it("parks on the menu, continues down the picked branch of a condition", () => {
    const vm = vmOf([
      ...question,
      node(Kind.ifThenElse, [node(Kind.equal, [menu(), int(2)]), set(5, 20), set(5, 10)]),
      set(6, 1),
    ]);
    vm.ask("HELLO");
    expect(vm.pendingDialog).toMatchObject({
      text: "Pick",
      options: [
        { label: "A", value: 1 },
        { label: "B", value: 2 },
      ],
      waitForChoice: true,
    });
    expect(vm.intVars.get(6)).toBeUndefined(); // nothing after the menu ran yet
    vm.answerDialog(2);
    expect(vm.pendingDialog).toBeNull();
    expect(vm.intVars.get(5)).toBe(20);
    expect(vm.intVars.get(6)).toBe(1);
  });
  it("the other option takes the other branch", () => {
    const vm = vmOf([...question, node(Kind.ifThenElse, [node(Kind.equal, [menu(), int(2)]), set(5, 20), set(5, 10)])]);
    vm.ask("HELLO");
    vm.answerDialog(1);
    expect(vm.intVars.get(5)).toBe(10);
  });
  it("reads the menu in a switch and in an assignment", () => {
    const caseOf = (value: number, body: ScriptNode) => node(Kind.block, [node(Kind.block, [int(value)]), body]);
    const vm = vmOf([
      ...question,
      node(Kind.switchOn, [menu(), node(Kind.block, [caseOf(1, set(5, 100)), caseOf(2, set(5, 200))]), set(5, 300)]),
      node(Kind.assign, [v(7), menu()]),
    ]);
    vm.ask("HELLO");
    vm.answerDialog(2);
    expect(vm.intVars.get(5)).toBe(200);
    expect(vm.pendingDialog).not.toBeNull(); // the second menu waits as well
    vm.answerDialog(1);
    expect(vm.intVars.get(7)).toBe(1);
  });
  it("splits texts at + into pieces", () => {
    const joined = (...parts: ScriptNode[]) => parts.reduce((a, b) => node(Kind.concat, [a, b]));
    const vm = vmOf([
      node(Kind.say, [joined(str("Hello, "), str("world"))]),
      node(Kind.sayOption, [joined(str("A"), str("B")), int(1)]),
      menu(),
    ]);
    vm.ask("HELLO");
    expect(vm.pendingDialog).toMatchObject({
      text: "Hello, world",
      parts: ["Hello, ", "world"],
      options: [{ label: "AB", labelParts: ["A", "B"], value: 1 }],
    });
  });
  it("a show-only conversation waits for the dismissal and ignores the value", () => {
    const vm = vmOf([node(Kind.say, [str("Hi")]), node(Kind.showDialog), set(5, 1)]);
    vm.ask("HELLO");
    expect(vm.pendingDialog).toMatchObject({
      text: "Hi",
      waitForChoice: false,
    });
    vm.answerDialog(0);
    expect(vm.intVars.get(5)).toBe(1);
  });
  it("an event that arrives while a conversation is open waits its turn", () => {
    const vm = vmOf([...question, node(Kind.assign, [v(5), menu()])]);
    vm.ask("HELLO");
    vm.ask("HELLO"); // queued
    vm.answerDialog(1);
    expect(vm.intVars.get(5)).toBe(1);
    expect(vm.pendingDialog).not.toBeNull(); // the queued run opened its own conversation
    vm.answerDialog(2);
    expect(vm.intVars.get(5)).toBe(2);
    expect(vm.pendingDialog).toBeNull();
  });
  it("a sync dialog still answers inline and a script without conversations is unaffected", () => {
    const vm = new Interpreter(
      script([...question, node(Kind.assign, [v(5), menu()])]),
      createMemoryState(),
      Math.random,
      { show: (_t, options) => options[1].value },
    );
    vm.initClasses();
    vm.ask("HELLO");
    expect(vm.pendingDialog).toBeNull();
    expect(vm.intVars.get(5)).toBe(2);
    expect(new Interpreter(script([set(5, 9)]), unportedEngineState)).toBeDefined();
  });
});

describe("local ids outside a method frame (0043c090 / 0043c160)", () => {
  it("log a warning and use world cell 0 instead of throwing", () => {
    const vm = vmOf([]);
    vm.setInt(0, 7);
    expect(vm.getInt(-1)).toBe(7);
    vm.setInt(-3, 9);
    expect(vm.getInt(0)).toBe(9);
    vm.setString(0, "a");
    vm.setString(-1, "b");
    expect(vm.getString(0)).toBe("b");
    expect(vm.getRef(-2)).toBe(vm.currentThis);
    expect(vm.warnings.length).toBe(4);
    expect(vm.warnings[0]).toContain("out of range");
  });
});

describe("a world reference set by one trigger", () => {
  // The player's object (#1) is set once by the SET PLAYER RACE trigger; every later trigger (the first-contact rules compare `this == o1`) must still see it,
  // or the comparison is true for any race and an AI-to-AI meeting opens a conversation for the player.
  const ref = (id: number) => node(Kind.objectRef, [], { value: id });
  const on = (id: number, pattern: string, body: ScriptNode[]) =>
    node(Kind.onTrigger, [node(Kind.eventPattern, [], { text: pattern }), node(Kind.block, body)], { value: id }); // a trigger id replaces an earlier one with the same id
  it("is visible in triggers that run later", () => {
    const gen: RtqGen = {
      phrases: [],
      header: [],
      tops: [
        {
          offset: 0,
          node: node(Kind.classBlock, [
            node(Kind.block, [
              on(1, "HELLO", [node(Kind.assign, [ref(1), node(Kind.scope, [], { value: 3 })])]),
              on(2, "WORLD", [node(Kind.assign, [ref(2), ref(1)])]),
            ]),
          ]),
        },
      ],
    };
    const vm = new Interpreter(gen, createMemoryState());
    vm.initClasses();
    vm.ask("HELLO");
    expect(vm.getRef(1)).toBe(3);
    vm.ask("WORLD");
    expect(vm.getRef(2)).toBe(3); // read #1 inside the later trigger and kept it in #2 (an unset reference would read as the current `this`, 0)
  });
});

describe("the duel (UserFunc 65) after a menu", () => {
  // the shape of rule #22 of rtq.rtq: accept the challenge, then `if (startStrongestDesignBattle(race) == 0)` picks the branch
  const duelBody = [
    ...question,
    node(Kind.ifThenElse, [node(Kind.equal, [menu(), int(2)]), set(4, 1), set(4, 0)]),
    node(Kind.ifThenElse, [
      node(Kind.equal, [node(Kind.userFunc, [node(Kind.block, [int(3)])], { value: 65 }), int(0)]),
      set(5, 20),
      set(5, 10),
    ]),
  ];
  const duelVm = (start: (race: number, resume?: (r: number) => void) => number | null) => {
    const vm = new Interpreter(script(duelBody), createMemoryState({ startStrongestDesignBattle: start }));
    vm.initClasses();
    return vm;
  };
  it("waits for the battle the host started and continues with its result byte", () => {
    let resume: ((r: number) => void) | undefined;
    const races: number[] = [];
    const vm = duelVm((race, r) => {
      races.push(race);
      resume = r;
      return null;
    });
    vm.ask("HELLO");
    vm.answerDialog(2);
    expect(races).toEqual([3]);
    expect(vm.pendingDialog).toBeNull(); // the duel is not a conversation
    expect(vm.pendingDuel).toBe(3);
    expect(vm.intVars.get(5)).toBeUndefined(); // the branch waits for the fight
    expect(vm.idle).toBe(false);
    resume!(0);
    expect(vm.pendingDuel).toBeNull();
    expect(vm.intVars.get(5)).toBe(20);
    expect(races).toEqual([3]); // the evaluation reads the result, it does not start the duel again
  });
  it("a lost duel takes the other branch", () => {
    let resume: ((r: number) => void) | undefined;
    const vm = duelVm((_race, r) => {
      resume = r;
      return null;
    });
    vm.ask("HELLO");
    vm.answerDialog(2);
    resume!(1);
    expect(vm.intVars.get(5)).toBe(10);
  });
  it("a host that answers at once does not stop the run", () => {
    const vm = duelVm(() => 0);
    vm.ask("HELLO");
    vm.answerDialog(2);
    expect(vm.pendingDuel).toBeNull();
    expect(vm.intVars.get(5)).toBe(20);
  });
});
