// Puts the script world of a native save (dipsav.11, parsed by game/native/dipsav.ts) into the interpreter, so a loaded game continues from its real script state.
//
// What the save holds and how it maps (checked against native_save8):
//  - classes[i] is scope i: the attribute values (relations, counters, flags, ...). An attribute that is a list or object reference is saved as an index into `objects`.
//  - objects[k]: a saved list; entries are scope references (ref, p1 = scope id), numbers or strings. They become the interpreter's `<scope>.<ATTRIBUTE>` lists.
//  - vars / strings: the numbered world cells (ints / strings of the script variables).
//  - tickLists[0]: the live event rules, one per race and statement, with the race baked into the pattern text. Running initClasses and REGISTER RACE for the races that still have
//    rules recreates the same rules (the interpreter evaluates the race from `this`), so the rules are not copied; a race without rules in the save is not registered.
//  - pairs / ints (top level of the file): remembered weighted choices (key = this << 16 | node, option) and run-once keys.
//  - tickLists[1]: the timers that forget a remembered choice / run-once key after its `ADD 'T' n` time (see Interpreter.advanceTime).
// Not loaded, on purpose (details in vm/README.md): world.ints (the object-reference cells, leftovers every rule reassigns), the room globals (one room), the `var N`
// scratch lists (objects 0..2), and countdowns of timers inside live rules (none in the sample save).
import type {
  Dipsav,
  ObjectEntry,
  ScriptObject,
} from "../../../game/native/dipsav";
import type { Attr, Interpreter, ListItem } from "./interp";

const SCOPE_REF_KIND = 61; // symbol kind of a class scope in an object entry
const PATTERN_PREFIX = "GET MAY ATTACK ";

/** Races whose event rules are in the save: the per-race rule "GET MAY ATTACK <race>" exists. */
export function racesWithRules(saved: Dipsav): number[] {
  const races = new Set<number>();
  for (const task of saved.tickLists[0] ?? []) {
    const text = task.trees[0]?.[0]?.text?.replace(/"/g, "");
    if (text?.startsWith(PATTERN_PREFIX))
      races.add(Number(text.slice(PATTERN_PREFIX.length)));
  }
  return [...races].sort((a, b) => a - b);
}

const listItem = (e: ObjectEntry): ListItem | null => {
  if (e.kind === "int") return { kind: "int", value: e.value };
  if (e.kind === "string") return { kind: "string", value: e.value };
  return e.p0 === SCOPE_REF_KIND ? { kind: "object", value: e.p1 } : null;
};

const itemsOf = (o: ScriptObject | null): ListItem[] =>
  (o?.entries ?? []).map(listItem).filter((i): i is ListItem => i !== null);

/** Native memory keys are `this << 16 | node`; the interpreter keys them "<this>:<node>". */
const memoryKey = (key: number): string => `${key >>> 16}:${key & 0xffff}`;

const DECISION_KEY_NODE = 116; // node kinds in the timer's second tree: key of a remembered choice / of a run-once key
const ONCE_KEY_NODE = 117;

/** The tick tasks of the second list count a remembered choice or run-once key down (counters[0] left of counters[10] time units) and then forget it. */
function forgetTimers(
  saved: Dipsav,
): {
  list: "decision" | "once";
  key: string;
  remaining: number;
  start: number;
}[] {
  return (saved.tickLists[1] ?? []).flatMap((task) => {
    const node = task.trees[1]?.[0];
    if (node?.type !== DECISION_KEY_NODE && node?.type !== ONCE_KEY_NODE)
      return [];
    return [
      {
        list:
          node.type === DECISION_KEY_NODE
            ? ("decision" as const)
            : ("once" as const),
        key: memoryKey(node.value),
        remaining: task.counters[0],
        start: task.counters[10],
      },
    ];
  });
}

/** Applies attribute values, list attributes and the numbered cells of the save onto an interpreter whose classes are declared and whose races are registered. */
export function loadSavedWorld(vm: Interpreter, saved: Dipsav): void {
  vm.restoreMemory(
    saved.pairs.map(
      ([key, option]) => [memoryKey(key), option] as [string, number],
    ),
    saved.ints.map(memoryKey),
    forgetTimers(saved),
  );
  saved.world.vars.forEach((v, i) => vm.intVars.set(i, v));
  saved.world.strings.forEach((s, i) => vm.stringVars.set(i, s));
  saved.world.classes.forEach((cls, scopeId) => {
    const scope = vm.scopes.get(scopeId);
    if (!scope || !cls) return;
    for (const a of cls.attrs) {
      const name = a.name.toUpperCase();
      const known: Attr | undefined = scope.attrs.get(name);
      if (
        known?.kind === "ref" &&
        typeof a.value === "number" &&
        a.value >= 0
      ) {
        vm.lists.set(
          `${scopeId}.${name}`,
          itemsOf(saved.world.objects[a.value]),
        ); // list attribute: the saved value indexes `objects`
      } else if (known) known.value = a.value;
      else
        scope.attrs.set(name, {
          kind: a.kind === 0 ? "int" : "string",
          value: a.value,
          refScope: null,
        });
    }
  });
}
