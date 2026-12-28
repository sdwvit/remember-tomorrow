// Tree-walking interpreter for the AI script world (port of the native Execute / Evaluate / Calculate dispatchers).
// Every handler names what the node kind does; the native address sits in one comment. An unported node kind or UserFunc
// id throws (no stubs, no invented values). Host-specific parts (RNG, I/O) are not ported 1:1, see README.md.
import type { RtqGen, ScriptNode } from "./rtqgen";
import { Kind } from "./kinds";
import type { DialogRequest, ScriptDialog, ScriptEngineState } from "../script";

export type Value = number | string;
/** The duel (UserFunc 65) the player fights in the battle screen: the run waits for its result byte (see `duel`). */
type DuelPause = { duel: number };
/** A script run that can stop at a player conversation: it yields the dialog and continues with the player's choice (see `ask` / `answerDialog`); or at a duel. */
type Run<T = void> = Generator<DialogRequest | DuelPause, T, number>;
const isDuel = (p: DialogRequest | DuelPause): p is DuelPause => "duel" in p;
export const SCRIPT_TRUE = -11111; // 0xffffd499, the value the script world uses for true
export const SCRIPT_FALSE = -11110; // 0xffffd49a
const ATTR_NOT_FOUND_VALUE = -20000; // 0xffffb1e0, native recovery value of a missing attribute read

/** Attribute kinds as written by ATTRDECL (first operand of the node): int, string, object reference. */
export type AttrKind = "int" | "string" | "ref";
const ATTR_KINDS: AttrKind[] = ["int", "string", "ref"];

export interface Attr {
  kind: AttrKind;
  value: Value;
  refScope: number | null;
}
/** A class scope; each race is one scope. Names are stored upper-case, as the native tables do. */
export interface Scope {
  attrs: Map<string, Attr>;
  methods: Map<string, number>;
  parent: number | null;
}

/** Variables of one method activation: negative variable ids (-1 - n) live here, the others in the world tables. */
interface Frame {
  ints: Map<number, number>;
  strings: Map<number, string>;
  refs: Map<number, number>;
}

interface Trigger {
  id: number;
  patterns: ScriptNode[];
  cancelPatterns: ScriptNode[];
  body: ScriptNode | null; // null when `action` runs instead
  /** A trigger that only forgets a sticky choice / run-once key when its event fires (data, so a save can hold it). */
  forget?: { list: "decision" | "once"; key: string };
  remaining: number | null; // null = fires forever
  savedThis: number;
  savedObjRefs: Map<number, number>;
  /** Time units left until an `ADD 'T' n` pattern fires (0044a5f0 case 1); `timerStart` is the value it returns to when the trigger repeats. */
  timer?: number;
  timerStart?: number;
}

/** One element of a script list: an object (class scope number), an int or a string. */
export interface ListItem {
  kind: "object" | "int" | "string";
  value: number | string;
}

export class ScriptError extends Error {}
/** The ids of the native UserFunc switch (0044d3a0, runs on id - 1); 78 and 79 do not exist. */
const UserFunc = {
  ANSWER: 19,
  SET_RACE_NAME: 20,
  SELECT_RACE_IN_DIPLOMACY: 21,
  ACTIVATE_RACE: 22,
  DEACTIVATE_RACE: 23,
  CLEAR_RACE_FROM_TABLES: 24,
  HAS_CONTACT: 25,
  IS_ALLIED: 26,
  IS_AT_WAR_WITH_ANYONE: 27,
  IS_AT_WAR: 28,
  DECLARE_WAR: 29,
  MAKE_PEACE: 30,
  BREAK_ALLIANCE: 31,
  MAKE_ALLIANCE: 32,
  MARK_CONTACT: 33,
  SET_PARTNERSHIP_LEVEL: 34,
  PARTNERSHIP_LEVEL: 35,
  SET_PROPOSAL_PENDING: 36,
  CLEAR_PROPOSAL_PENDING: 37,
  HAS_PROPOSAL_PENDING: 38,
  SET_RESEARCH_GOAL: 39,
  HAS_TECHNOLOGY: 40,
  EACH_STAR_KNOWN_TO: 41,
  EACH_PLANET_SLOT_OWNED_BY: 42,
  EACH_FLEET_OF_RACE: 43,
  EACH_FLEET_AT_STAR: 44,
  EACH_GROUP_OF: 45,
  EACH_SHIP_OF_RACE: 46,
  STAR_OF_PLANET: 47,
  PLANET_AUX_STAT: 48,
  PLANET_RESOURCE: 49,
  PLANET_RESOURCE_TOTAL: 50,
  RACE_RESOURCE_TOTAL: 51,
  DISTRIBUTE_RESOURCE: 52,
  WITHDRAW_RESOURCE: 53,
  SET_PLANET_OWNER: 54,
  QUEUED_ITEM_COUNT: 55,
  HAS_FLEET_AT_STAR: 56,
  FLEET_ATTACK_PERCENT: 57,
  SHIP_GROUP_HULL_SIZE: 58,
  RACE_OF_DESIGN: 59,
  HAS_PRESENCE_AT: 60,
  NAME_OF: 61,
  STAR_BY_NAME: 62,
  FLEET_OWNER: 63,
  REMOVE_SHIP_GROUP: 64,
  START_STRONGEST_DESIGN_BATTLE: 65,
  FORBID_HEAVY_SHIPS: 66,
  ALLOW_HEAVY_SHIPS: 67,
  DESIGN_OF: 68,
  DESIGN_BY_NAME: 69,
  DESIGN_NAME: 70,
  HULL_CLASS_NAME: 71,
  STRING_TABLE_ENTRY: 72,
  DESIGN_STAT: 73,
  SHORTEST_BUILD_TIME: 74,
  QUEUE_PLAN_VALUE: 75,
  REASSIGN_RACE: 76,
  ANSWER_TEXT: 77,
  ABANDON_INVASION_PLAN: 80,
} as const;

const unported = (what: string): never => {
  throw new ScriptError(`script VM: not ported yet: ${what}`);
};

const upper = (s: string) => s.toUpperCase();
/** C atoi on a script value (a string operand of a numeric comparison). */
const toNumber = (v: Value): number => (typeof v === "number" ? v : parseInt(v, 10) || 0);
const toText = (v: Value): string => String(v);

/** Native -1 means every race. */
const raceFilter = (race: number): number | null => (race === -1 ? null : race);

/** Every ScriptNode of a parsed script, depth first: the index of a node is stable for the same script text. */
export function scriptNodeTable(gen: RtqGen): ScriptNode[] {
  const out: ScriptNode[] = [];
  const seen = new Set<ScriptNode>();
  const walk = (n: ScriptNode): void => {
    if (seen.has(n)) {
      return;
    }
    seen.add(n);
    out.push(n);
    n.children.forEach(walk);
  };
  gen.tops.forEach((t) => walk(t.node));
  return out;
}

export class Interpreter {
  readonly scopes = new Map<number, Scope>();
  readonly intVars = new Map<number, number>();
  readonly stringVars = new Map<number, string>();
  /** The return cell (DAT_005b4b08): what the last `return` stored. */
  ret: Value = 0;
  readonly lists = new Map<string, ListItem[]>();
  /** Object-reference variables; id 0 is the current `this` (native head of the stack at world+0x438). */
  objRefs = new Map<number, number>([[0, 0]]);
  private thisStack: number[] = [];
  private frames: Frame[] = [];
  readonly triggers: Trigger[] = [];
  /** Reply cells of the last statement: DAT_005b4b28 == 0 means answered, DAT_005b4b30 the value. */
  reply: { answered: boolean; value: number; text?: string } = {
    answered: false,
    value: 0,
  };
  /** Native control flags: return (DAT_005b440c), break (4414), handler done (43ec), loop exit (4410). */
  private stop = false;
  private brk = false;
  private done = false;
  private loopExit = false;
  methodNotFound = false;

  /** Browser RNG behind an injectable source (the native rand() order is not reproduced). */
  constructor(
    readonly gen: RtqGen,
    private readonly host: ScriptEngineState,
    private readonly random: () => number = Math.random,
    private readonly dialog?: ScriptDialog,
  ) {}

  /** Player conversation buffers: text from SAY and options from SAYTO (native DAT_005b4404 / DAT_00518330, 32 option slots). */
  private sayText = "";
  /** The pieces SAY appended to the text, one per statement: constant sentences and values (race names) that a translation table can look up one by one. */
  private sayParts: string[] = [];
  /** A text expression as the pieces its `+` joins (a literal stays whole, a variable such as a race title is its own piece), so the UI can translate each piece. */
  private textPieces(node: ScriptNode): string[] {
    if (node.type === Kind.concat) {
      return [...this.textPieces(node.children[0]), ...this.textPieces(node.children[1])];
    }
    return [toText(this.calc(node))];
  }
  private sayOptions: { label: string; labelParts: string[]; value: number }[] = [];
  /** Keys of "once until event" bodies that already ran (native list DAT_005b4430). */
  private readonly onceKeys = new Set<string>();

  /** Remembered weighted choices (native list DAT_005b442c), keyed by this-object and node value. */
  private readonly decisions = new Map<string, number>();

  // ---- save / load of the world (RT-199) ---------------------------------------------------------------------------------------
  /** Whether the VM is between statements: no method frame, no parked conversation, no run waiting (the this-stack is state: the startup leaves entries on it). Only then is the world plain data. */
  get idle(): boolean {
    return this.frames.length === 0 && this.parked === null && this.waiting.length === 0;
  }

  /** The mutable world as one plain object (maps and sets included; trigger patterns and bodies are ScriptNodes of the loaded script, kept out by the caller's codec). */
  exportState(): Record<string, unknown> {
    if (!this.idle) {
      throw new Error("script VM is not idle");
    }
    return {
      scopes: this.scopes,
      intVars: this.intVars,
      stringVars: this.stringVars,
      ret: this.ret,
      lists: this.lists,
      objRefs: this.objRefs,
      thisStack: this.thisStack,
      triggers: this.triggers,
      reply: this.reply,
      stop: this.stop,
      brk: this.brk,
      done: this.done,
      loopExit: this.loopExit,
      methodNotFound: this.methodNotFound,
      sayText: this.sayText,
      sayParts: this.sayParts,
      sayOptions: this.sayOptions,
      onceKeys: this.onceKeys,
      decisions: this.decisions,
      warnings: this.warnings,
    };
  }

  /** Replaces the world with an exported one (on a VM made by `new Interpreter` over the same script, before it runs anything). */
  importState(state: Record<string, unknown>): void {
    Object.assign(this, state);
    // Older saves registered the post-battle peace check as a repeating timer.
    for (const trigger of this.triggers) {
      if (
        trigger.id === -16 &&
        trigger.body?.type === Kind.inlineCall &&
        trigger.body.value === 11 &&
        trigger.remaining === null
      ) {
        trigger.remaining = 1;
      }
    }
  }

  // ---- world setup -------------------------------------------------------------------------------------------------
  scope(id: number): Scope {
    let s = this.scopes.get(id);
    if (!s) {
      s = { attrs: new Map(), methods: new Map(), parent: null };
      this.scopes.set(id, s);
    }
    return s;
  }

  /** Run the class declaration block (the type-10 top node): declares scopes, attributes, methods, startup triggers. */
  initClasses(): void {
    const classBlock = this.gen.tops.find((t) => t.node.type === Kind.classBlock);
    if (!classBlock) {
      throw new ScriptError("rtq.gen has no class block");
    }
    this.exec(classBlock.node);
  }

  // ---- statements (Execute, 00442c90) ----------------------------------------------------------------------------------
  /** Run a statement to the end. A player conversation inside it needs the sync `dialog` (else it throws): only `ask` / `advanceTime` runs can wait for the player. */
  exec(node: ScriptNode | undefined): void {
    this.drive(this.execG(node), false);
  }

  /**
   * The statement runner. Native Execute blocks inside the menu (0044ef60 waits for the key); here the run is a generator that yields the conversation, so the caller can keep
   * the run parked until the player answers (`answerDialog`). Only the statement kinds that can reach a conversation are generators; leaf statements run plain.
   */
  private *execG(node: ScriptNode | undefined): Run {
    if (!node) {
      return;
    }
    switch (node.type) {
      case Kind.rule:
      case Kind.classBlock:
      case 8:
      case 11: // Execute case 1
        yield* this.execG(node.children[0]);
        if (!this.done) {
          this.stop = false;
        }
        return;
      case Kind.block:
        return yield* this.execBlock(node);
      case Kind.ifThenElse: {
        const [cond, thenBranch, elseBranch] = node.children;
        return yield* this.execG((yield* this.truthG(cond)) ? thenBranch : elseBranch);
      }
      case Kind.whileLoop:
        return yield* this.execWhile(node);
      case Kind.askMenu:
        yield* this.askMenu(true);
        return;
      case Kind.showDialog:
        yield* this.askMenu(false);
        return;
      case Kind.call:
        return yield* this.callMethod(node);
      case Kind.inlineCall: // 0043de10: run the argument assignments in the caller, then the phrase's rule in a new frame
        yield* this.execG(node.children[0]);
        yield* this.runMethodG(node.value);
        return;
      case Kind.emitEvent:
        return yield* this.emitEvent(node);
      case Kind.switchOn:
        return yield* this.switchOn(node);
      case Kind.onceUntilEvent:
        return yield* this.onceUntilEvent(node);
      default: {
        // a conversation menu read inside an expression (`x = ASKMENU`, `ASKMENU == 1`, `return ASKMENU`) is asked first and its answer is handed to the evaluation
        yield* this.menusIn(node);
        try {
          this.execLeaf(node);
        } finally {
          this.menuAnswers.clear();
        }
      }
    }
  }

  private execLeaf(node: ScriptNode): void {
    switch (node.type) {
      case Kind.returnStatement:
        this.stop = true;
        this.brk = false;
        this.done = true;
        return;
      case Kind.assign:
        return this.assign(node);
      case Kind.inheritScope:
        return this.inheritScope(node.children[0].value, this.resolveObject(node.children[1]));
      case Kind.attrDecl:
        return this.declareAttr(node);
      case Kind.attrSet:
        return this.setAttr(node);
      case Kind.stopRule:
        this.stop = true;
        return;
      case Kind.returnValue:
        return this.returnValue(node);
      case Kind.compoundAssign:
        return this.compoundAssign(node);
      case Kind.compoundAttrAssign:
        return this.compoundAttrAssign(node);
      case Kind.listClear:
        this.listOf(node.children[0]).length = 0;
        return;
      case Kind.listInsert:
        return this.listInsert(node);
      case Kind.listRemove:
        return this.listRemove(node);
      case Kind.methodDecl:
        this.scope(node.children[0].value).methods.set(upper(node.text ?? ""), node.value);
        return;
      case Kind.enterObject:
        this.pushThis(this.resolveObject(node.children[0]));
        return;
      case Kind.leaveObject:
        this.popThis();
        return;
      case Kind.userFunc:
        this.userFunc(node);
        return;
      case Kind.say: {
        const pieces = this.textPieces(node.children[0]);
        this.sayParts.push(...pieces);
        this.sayText = (this.sayText + pieces.join("")).slice(0, 0xfff);
        return;
      }
      case Kind.sayOption:
        // native clamps the option counter to 31: a 33rd option overwrites the last slot
        if (this.sayOptions.length > 31) {
          this.sayOptions.length = 31;
        }
        const labelParts = this.textPieces(node.children[0]);
        this.sayOptions.push({
          label: labelParts.join(""),
          labelParts,
          value: toNumber(this.calc(node.children[1])),
        });
        return;
      case Kind.clearSay:
        this.sayText = "";
        this.sayParts = [];
        return;
      case Kind.copyMethod:
        return this.copyMethod(node);
      case Kind.onTrigger:
        return this.registerTrigger(node);
      case Kind.attrGet:
      case Kind.intVar:
      case Kind.stringVar:
      case Kind.objectRef:
      case Kind.string:
      case Kind.integer:
        // a plain read used as a statement: native Execute case 0x3b logs "Error in Execute: %i found." and goes on
        // (it also runs the script error hooks DAT_005b43f8 / DAT_005b43f4, not ported); a read changes nothing, so skip it
        console.warn(`script VM: Error in Execute: ${node.type} found.`);
        return;
      default:
        return unported(`Execute kind ${node.type}`);
    }
  }

  private *execBlock(node: ScriptNode): Run {
    const kids = node.children;
    for (let i = 0; i < kids.length; i++) {
      yield* this.execG(kids[i]);
      if (this.stop || this.brk) {
        // a method call cut short by `return` still runs the LEAVE that follows it (native Execute case 0xe tail)
        if (kids[i].type === Kind.call && kids[i + 1]?.type === Kind.leaveObject) {
          this.popThis();
        }
        return;
      }
    }
  }

  /** Execute case 0x11. Plain form: [condition, step, body]. Range form (v != 0): [variable, start, condition, step, body]. */
  private *execWhile(node: ScriptNode): Run {
    let [cond, step, body] = node.children;
    if (node.value !== 0) {
      const [variable, start] = node.children;
      [, , cond, step, body] = node.children;
      this.assignTo(variable, start);
    }
    while (yield* this.truthG(cond)) {
      yield* this.execG(body);
      if (this.stop || this.brk) {
        break;
      }
      yield* this.execG(step);
    }
    if (this.loopExit) {
      this.loopExit = false;
      if (!this.done) {
        this.stop = false;
      }
    }
  }

  // ---- player conversations: the run waits for the answer ------------------------------------------------------------------
  /** Answers of the conversation menus an expression reads (`calc` takes them instead of asking again); they live for one evaluation. */
  private readonly menuAnswers = new Map<ScriptNode, number>();
  private readonly inlineResults = new Map<ScriptNode, Value>();
  private readonly menuCache = new WeakMap<ScriptNode, ScriptNode[]>();
  /** The ASKMENU operands of an expression, left to right (blocks and inline calls run their own statements). */
  private menuNodes(node: ScriptNode): ScriptNode[] {
    let found = this.menuCache.get(node);
    if (!found) {
      const list: ScriptNode[] = [];
      const walk = (n: ScriptNode) => {
        if (n.type === Kind.askMenu) {
          list.push(n);
          return;
        }
        if (n.type === Kind.inlineCall) {
          list.push(n);
          return;
        } // kept only when its method can open a conversation (see menusIn)
        if (n.type === Kind.userFunc && n.value === UserFunc.START_STRONGEST_DESIGN_BATTLE) {
          list.push(n);
          return;
        } // the duel waits for the battle screen like a menu waits for the player
        if (
          n.type === Kind.block ||
          n.type === Kind.inlineCall ||
          n.type === Kind.onTrigger ||
          n.type === Kind.methodDecl
        ) {
          return;
        } // bodies run their own statements
        for (const c of n.children) {
          walk(c);
        }
      };
      walk(node);
      this.menuCache.set(node, (found = list));
    }
    return found;
  }
  private *menusIn(node: ScriptNode): Run {
    for (const menu of this.menuNodes(node)) {
      if (this.menuAnswers.has(menu) || this.inlineResults.has(menu)) {
        continue;
      }
      if (menu.type === Kind.inlineCall) {
        // `x = Method()` where the method talks to the player: run it here, where the run can wait, and hand its result to the evaluation
        if (!this.mayConverse(menu.value)) {
          continue;
        }
        yield* this.execG(menu.children[0]);
        yield* this.runMethodG(menu.value);
        this.inlineResults.set(menu, this.ret);
      } else if (menu.type === Kind.userFunc) {
        this.menuAnswers.set(menu, yield* this.duel(menu));
      } else {
        this.menuAnswers.set(menu, yield* this.askMenu(true));
      }
    }
  }

  private readonly converseCache = new Map<number, boolean>();
  /** Can the method (phrase id) open a player conversation, directly or through the methods it calls? Calls by name count every method of that name (conservative). */
  private mayConverse(id: number): boolean {
    const known = this.converseCache.get(id);
    if (known !== undefined) {
      return known;
    }
    this.converseCache.set(id, false); // a recursive path adds nothing
    const rule = this.gen.phrases[id];
    const walk = (n: ScriptNode): boolean => {
      if (n.type === Kind.askMenu || n.type === Kind.showDialog) {
        return true;
      }
      if (n.type === Kind.inlineCall && this.mayConverse(n.value)) {
        return true;
      }
      if (n.type === Kind.call) {
        for (const scope of this.scopes.values()) {
          const m = scope.methods.get(upper(n.text ?? ""));
          if (m !== undefined && this.mayConverse(m)) {
            return true;
          }
        }
      }
      return n.children.some(walk);
    };
    const result = rule ? walk(rule) : false;
    this.converseCache.set(id, result);
    return result;
  }
  /** A method call wrapped in a block can show a dialog before returning its comparison value. */
  private *operandG(node: ScriptNode): Run<Value> {
    if (node.type === Kind.block) {
      yield* this.execG(node);
      return this.ret;
    }
    yield* this.menusIn(node);
    try {
      return this.calc(node);
    } finally {
      this.menuAnswers.clear();
    }
  }

  private *truthG(cond: ScriptNode | undefined): Run<boolean> {
    switch (cond?.type) {
      case Kind.and:
        return (yield* this.truthG(cond.children[0])) && (yield* this.truthG(cond.children[1]));
      case Kind.or:
        return (yield* this.truthG(cond.children[0])) || (yield* this.truthG(cond.children[1]));
      case Kind.not:
        return !(yield* this.truthG(cond.children[0]));
      case Kind.block:
        for (const child of cond.children) {
          if (!(yield* this.truthG(child))) {
            return false;
          }
        }
        return true;
      case Kind.equal:
      case Kind.greaterThan:
      case Kind.lessThan: {
        const x = yield* this.operandG(cond.children[0]);
        const y = yield* this.operandG(cond.children[1]);
        if (cond.type === Kind.equal) {
          return this.equalValues(x, y);
        }
        return cond.type === Kind.greaterThan ? toNumber(x) > toNumber(y) : toNumber(x) < toNumber(y);
      }
    }
    if (cond) {
      yield* this.menusIn(cond);
    }
    try {
      return this.truth(cond);
    } finally {
      this.menuAnswers.clear();
    }
  }

  /** Run to the end (or park at a conversation when `canPark`: the run is kept and `answerDialog` continues it). True when the run finished. */
  private drive(run: Run, canPark: boolean, answer = 0): boolean {
    let r = run.next(answer);
    while (!r.done) {
      const pause = r.value;
      if (this.dialog && !isDuel(pause)) {
        r = run.next(this.dialog.show(pause.text, pause.options, pause.waitForChoice));
      } else if (canPark) {
        this.parked = { run, request: r.value };
        return false;
      } else {
        throw new ScriptError(
          "a player conversation was reached where the run cannot wait for the player (inside an expression or an enumeration)",
        );
      }
    }
    return true;
  }
  private parked: { run: Run; request: DialogRequest | DuelPause } | null = null;
  /** Runs that arrived while a conversation was open: statements (events) wait their turn, queries are answered at once. */
  private readonly waiting: (() => Run)[] = [];

  /** The conversation the script is waiting on, or null. */
  get pendingDialog(): DialogRequest | null {
    const request = this.parked?.request;
    return request && !isDuel(request) ? request : null;
  }
  /** The race of the duel the script waits on (the battle screen has it), or null. */
  get pendingDuel(): number | null {
    const request = this.parked?.request;
    return request && isDuel(request) ? request.duel : null;
  }

  /** The player chose: the parked run continues (`choice` is the value of the picked option; ignored by a show-only conversation), then the waiting runs go one by one. */
  answerDialog(choice: number): void {
    const parked = this.parked;
    if (!parked) {
      return;
    }
    this.parked = null;
    let done = this.drive(parked.run, true, choice);
    while (done && this.waiting.length) {
      done = this.drive(this.waiting.shift()!(), true);
    }
  }

  // ---- this-stack (ENTER / LEAVE, 0043d9d0 / 0043d980) -----------------------------------------------------------------------
  private pushThis(obj: number): void {
    this.thisStack.push(this.objRefs.get(0) ?? 0);
    this.objRefs.set(0, obj);
  }
  private popThis(): void {
    const prev = this.thisStack.pop();
    this.objRefs.set(0, prev ?? 0);
  }
  get currentThis(): number {
    return this.objRefs.get(0) ?? 0;
  }

  // ---- variables: id >= 0 is a world cell, id < 0 a cell of the running method's frame (0043c090 / 0043c160) ---------------
  private get frame(): Frame | undefined {
    return this.frames[this.frames.length - 1];
  }
  /** The warnings the native logger (0044f060) would print: an out-of-range variable id outside a method frame. Capped, newest last. */
  readonly warnings: string[] = [];
  private warn(message: string): void {
    if (this.warnings.length < 100) {
      this.warnings.push(message);
    }
  }
  /** 0043c090 / 0043c160: a local id (< 0) outside any method frame (a trigger body run by the event loop) logs "... out of range" and answers the dummy cell,
   *  which is element 0 of the world array (`*(DAT_005b43fc + 0x448)` ints, `+ 0x438` refs): reads see world cell 0 (the current `this` for refs), writes land in it. */
  private cell<T>(
    id: number,
    world: Map<number, T>,
    local: (f: Frame) => Map<number, T>,
    what: string,
  ): { map: Map<number, T>; key: number } {
    if (id >= 0) {
      return { map: world, key: id };
    }
    const f = this.frame;
    if (!f) {
      this.warn(`Local ${what} ID is out of range.`);
      return { map: world, key: 0 };
    }
    return { map: local(f), key: -1 - id };
  }
  getInt(id: number): number {
    const c = this.cell(id, this.intVars, (f) => f.ints, "variable");
    return c.map.get(c.key) ?? 0;
  }
  setInt(id: number, v: number): void {
    const c = this.cell(id, this.intVars, (f) => f.ints, "variable");
    c.map.set(c.key, v);
  }
  getString(id: number): string {
    const c = this.cell(id, this.stringVars, (f) => f.strings, "variable");
    return c.map.get(c.key) ?? "";
  }
  setString(id: number, v: string): void {
    const c = this.cell(id, this.stringVars, (f) => f.strings, "variable");
    c.map.set(c.key, v);
  }
  getRef(id: number): number | undefined {
    if (id === 0) {
      return this.objRefs.get(0);
    }
    const c = this.cell(id, this.objRefs, (f) => f.refs, "ObjectRef");
    return c.map.get(c.key);
  }
  setRef(id: number, v: number): void {
    const c = this.cell(id, this.objRefs, (f) => f.refs, "ObjectRef");
    c.map.set(c.key, v);
  }

  // ---- class scopes: 107 inherit (0043c5e0), 26 on a scope copies (0043cae0) ------------------------------------------------
  private inheritScope(child: number, parent: number): void {
    if (child === parent) {
      return;
    }
    const c = this.scope(child);
    const p = this.scope(parent);
    c.parent = parent;
    for (const [name, attr] of p.attrs) {
      if (!c.attrs.has(name)) {
        c.attrs.set(name, { ...attr });
      }
    }
    for (const [name, id] of p.methods) {
      if (!c.methods.has(name)) {
        c.methods.set(name, id);
      }
    }
  }
  private copyScope(dst: number, src: number): void {
    if (dst === src) {
      return;
    }
    const s = this.scope(src);
    this.scopes.set(dst, {
      attrs: new Map([...s.attrs].map(([k, a]) => [k, { ...a }])),
      methods: new Map(s.methods),
      parent: null,
    });
  }

  // ---- objects -----------------------------------------------------------------------------------------------------------
  /** Resolve an operand to a class scope number (0043d6f0 with kind 0x3d). */
  resolveObject(node: ScriptNode): number {
    switch (node.type) {
      case Kind.scope:
        return node.value;
      case Kind.objectRef: {
        const v = this.getRef(node.value);
        // NATIVE BUG FIXED: 0043d6f0 logs "Uninitialized Local ObjectRef used. Assuming 'this'." but returns 0 -> assume the current this
        return v === undefined || v === -1 ? this.currentThis : v;
      }
      case Kind.attrGet: {
        const v = this.attrValue(node);
        return toNumber(v);
      }
      case Kind.listGet:
        return toNumber(this.listGet(node));
      case Kind.inlineCall: // an object returned by a phrase, e.g. the race object for a race id (0043d6f0 via 0043de10)
        this.exec(node.children[0]);
        this.runMethod(node.value);
        return toNumber(this.ret);
      default:
        return unported(`object operand kind ${node.type}`);
    }
  }

  private findAttr(obj: number, name: string): Attr | undefined {
    return this.scopes.get(obj)?.attrs.get(upper(name));
  }

  private attrValue(node: ScriptNode): Value {
    const obj = this.resolveObject(node.children[0]);
    const attr = this.findAttr(obj, node.text ?? "");
    if (!attr) {
      return ATTR_NOT_FOUND_VALUE;
    } // native logs "Attribute not found: %d.%s." and yields -20000
    return attr.value;
  }

  private declareAttr(node: ScriptNode): void {
    // ATTRDECL 0043f560
    const scope = this.scope(node.children[0].value);
    const kind = ATTR_KINDS[node.value];
    if (!kind) {
      return unported(`attribute kind ${node.value}`);
    }
    const def = node.children[1];
    let value: Value;
    let refScope: number | null = null;
    if (kind === "ref") {
      refScope = def.type === 81 && def.children[0]?.type === Kind.scope ? def.children[0].value : null;
      value = -1; // no object yet
    } else {
      value = this.calc(def);
    }
    scope.attrs.set(upper(node.text ?? ""), { kind, value, refScope });
  }

  private setAttr(node: ScriptNode): void {
    // 00440100
    const [objNode, valueNode] = node.children;
    const obj = this.resolveObject(objNode);
    const attr = this.findAttr(obj, node.text ?? "");
    if (!attr) {
      throw new ScriptError(`Object Attribute used in assignment not found ${node.text}`);
    }
    if (attr.kind === "int") {
      attr.value = toNumber(this.calc(valueNode));
    } else if (attr.kind === "string") {
      attr.value = toText(this.calc(valueNode));
    } else {
      attr.value = this.resolveObject(valueNode);
    }
  }

  private assign(node: ScriptNode): void {
    this.assignTo(node.children[0], node.children[1]);
  }

  private assignTo(target: ScriptNode, source: ScriptNode): void {
    // 0043da40
    switch (target.type) {
      case Kind.intVar:
        this.setInt(target.value, toNumber(this.calc(source)));
        return;
      case Kind.stringVar:
        this.setString(target.value, toText(this.calc(source)));
        return;
      case Kind.scope:
        this.copyScope(target.value, this.resolveObject(source));
        return;
      case Kind.objectRef: {
        const obj = this.resolveObject(source);
        if (target.value === 0) {
          this.pushThis(obj);
        } else {
          this.setRef(target.value, obj);
        }
        return;
      }
      default:
        return unported(`assign target kind ${target.type}`);
    }
  }

  // ---- return value, events, compound assignment ---------------------------------------------------------------------------
  private returnValue(node: ScriptNode): void {
    // Execute case 5
    const child = node.children[0];
    this.ret =
      child.type === Kind.objectRef || child.type === Kind.scope ? this.resolveObject(child) : this.calc(child);
    this.stop = true;
  }

  private *emitEvent(node: ScriptNode): Run {
    // 00441820; the "T<digit>" menu form is player UI and not ported
    if (node.text) {
      return unported("emit event with a menu choice");
    }
    const text = node.children[0];
    if (!text) {
      return unported("emit event without a statement");
    }
    yield* this.dispatchG(upper(text.type === Kind.eventPattern ? this.patternText(text) : toText(this.calc(text))));
  }

  private applyOp(op: number, a: number, b: number): number {
    switch (op) {
      case 0:
        return a + b;
      case 1:
        return a - b;
      case 2:
        return a * b;
      case 3:
        return b === 0 ? 1 : Math.trunc(a / b); // "Zero Divide, 1 assumed"
      default:
        return unported(`compound assignment op ${op}`);
    }
  }

  private compoundAssign(node: ScriptNode): void {
    // 0043dd30: target = target <op> value
    const [target, value] = node.children;
    const result = this.applyOp(node.value, toNumber(this.calc(target)), toNumber(this.calc(value)));
    if (target.type !== Kind.intVar) {
      return unported(`compound assignment target kind ${target.type}`);
    }
    this.setInt(target.value, result);
  }

  private compoundAttrAssign(node: ScriptNode): void {
    // 004403d0: object.attribute = object.attribute <op> value
    const [objNode, value] = node.children;
    const obj = this.resolveObject(objNode);
    const attr = this.findAttr(obj, node.text ?? "");
    if (!attr) {
      throw new ScriptError(`Object Attribute used in assignment not found ${node.text}`);
    }
    attr.value = this.applyOp(node.value, toNumber(attr.value), toNumber(this.calc(value)));
  }

  // ---- lists (79 / 80) --------------------------------------------------------------------------------------------------------
  private listOf(node: ScriptNode): ListItem[] {
    let key: string;
    if (node.type === Kind.varDecl) {
      key = `var ${node.value}`;
    } else if (node.type === Kind.attrGet) {
      key = `${this.resolveObject(node.children[0])}.${upper(node.text ?? "")}`;
    } // list-valued attribute: created on first use
    else {
      return unported(`list operand kind ${node.type}`);
    }
    let list = this.lists.get(key);
    if (!list) {
      list = [];
      this.lists.set(key, list);
    }
    return list;
  }

  private listItem(node: ScriptNode): ListItem {
    if (node.type === Kind.objectWrapper) {
      return { kind: "object", value: this.resolveObject(node.children[0]) };
    }
    if (node.type === Kind.objectRef || node.type === Kind.scope) {
      return { kind: "object", value: this.resolveObject(node) };
    }
    const v = this.calc(node);
    return typeof v === "number" ? { kind: "int", value: v } : { kind: "string", value: v };
  }

  private listIndexOf(node: ScriptNode): number {
    const list = this.listOf(node.children[0]);
    const item = this.listItem(node.children[1]);
    return list.findIndex((x) => x.kind === item.kind && x.value === item.value) + 1;
  }

  private listGet(node: ScriptNode): Value {
    const list = this.listOf(node.children[0]);
    const index = toNumber(this.calc(node.children[1]));
    const item = list[index - 1]; // 1-based
    if (!item) {
      throw new ScriptError(`list index ${index} out of range (length ${list.length})`);
    }
    return item.value;
  }

  private listInsert(node: ScriptNode): void {
    const list = this.listOf(node.children[0]);
    const item = this.listItem(node.children[1]);
    if (node.value === 0) {
      list.unshift(item);
    } else if (node.value === 1) {
      list.push(item);
    } else if (node.value === 2) {
      const at = toNumber(this.calc(node.children[2]));
      if (at >= 1) {
        list.splice(at - 1, 0, item);
      }
    } // 1-based; below 1 does nothing (00435a10)
    else {
      unported(`list insert op ${node.value}`);
    }
  }

  private listRemove(node: ScriptNode): void {
    const list = this.listOf(node.children[0]);
    switch (node.value) {
      case 0:
        list.shift();
        return;
      case 1:
        list.pop();
        return;
      case 2: {
        const i = toNumber(this.calc(node.children[1]));
        if (i >= 1 && i <= list.length) {
          list.splice(i - 1, 1);
        }
        return;
      }
      case 3:
      case 4: {
        const item = this.listItem(node.children[1]);
        const same = (x: ListItem) => x.kind === item.kind && x.value === item.value;
        if (node.value === 3) {
          const i = list.findIndex(same);
          if (i >= 0) {
            list.splice(i, 1);
          }
        } else {
          for (let i = list.length - 1; i >= 0; i--) {
            if (same(list[i])) {
              list.splice(i, 1);
            }
          }
        }
        return;
      }
      default:
        return unported(`list remove op ${node.value}`);
    }
  }

  // ---- method calls (CALL, 0043e480) ---------------------------------------------------------------------------------------
  private *callMethod(node: ScriptNode): Run {
    if (node.value !== 0) {
      unported(`CALL flags ${node.value}`);
    }
    const id = this.scopes.get(this.currentThis)?.methods.get(upper(node.text ?? ""));
    if (id === undefined) {
      this.methodNotFound = true;
      return;
    } // native sets DAT_005b43ee and carries on
    yield* this.runMethodG(id, node.children[0]?.children ?? []);
  }

  /** A method id is a phrase id (rtq.pht): its body is that phrase's rule. */
  runMethod(id: number, args: ScriptNode[] = []): void {
    this.drive(this.runMethodG(id, args), false);
  }

  private *runMethodG(id: number, args: ScriptNode[] = []): Run {
    const rule = this.gen.phrases[id];
    if (!rule) {
      throw new ScriptError(`phrase ${id} does not exist`);
    }
    // arguments are evaluated by the caller and stored in the variables the rule's parameter block declares, in order
    const params = rule.children[1]?.children ?? [];
    const values = args.map((a, i) => (params[i]?.type === Kind.objectRef ? this.resolveObject(a) : this.calc(a)));
    this.frames.push({ ints: new Map(), strings: new Map(), refs: new Map() });
    try {
      params.forEach((p, i) => {
        if (i >= values.length) {
          return;
        }
        if (p.type === Kind.intVar) {
          this.setInt(p.value, toNumber(values[i]));
        } else if (p.type === Kind.stringVar) {
          this.setString(p.value, toText(values[i]));
        } else if (p.type === Kind.objectRef) {
          this.setRef(p.value, values[i] as number);
        } else {
          unported(`parameter kind ${p.type}`);
        }
      });
      yield* this.execG(rule);
    } finally {
      this.frames.pop();
    }
  }

  /**
   * Call a method of an object from outside the script (the host side of an event). A conversation the method opens parks the run like `ask` does (answer it with `answerDialog`);
   * while another conversation is open the call waits its turn.
   */
  callByName(obj: number, name: string): void {
    const run = (): Run => this.callMethodOn(obj, name);
    if (this.parked) {
      this.waiting.push(run);
      return;
    }
    this.drive(run(), true);
  }

  private *callMethodOn(obj: number, name: string): Run {
    this.stop = this.brk = this.done = this.loopExit = false; // like a fresh trigger run: the previous conversation's `break` must not end this one at once
    this.pushThis(obj);
    try {
      yield* this.callMethod({
        type: Kind.call,
        value: 0,
        text: name,
        children: [],
      });
    } finally {
      this.popThis();
    }
  }

  // ---- host calls (49) -------------------------------------------------------------------------------------------------------
  private userFunc(node: ScriptNode): void {
    const args = (node.children[0]?.children ?? []).map((a) => this.calc(a));
    this.callUserFunc(node.value, args);
  }

  /** One native UserFunc (0044d3a0). Statement form ignores the result; value form reads this.ret. */
  callUserFunc(id: number, args: Value[]): void {
    if (this.raceFunc(id, args) || this.enumerationFunc(id, args) || this.worldFunc(id, args)) {
      return;
    }
    unported(`UserFunc ${id}`);
  }

  /** Answers, race names / activity and diplomacy state (ids 19-40, 76, 77, 80). */
  private raceFunc(id: number, args: Value[]): boolean {
    const n = (i: number) => toNumber(args[i]);
    const flag = (b: boolean) => {
      this.ret = b ? SCRIPT_TRUE : SCRIPT_FALSE;
    };
    const h = this.host;
    switch (id) {
      case UserFunc.ANSWER:
        this.reply = { answered: true, value: n(0) };
        return true; // answer the statement: DAT_005b4b28 = 0, DAT_005b4b30 = value
      case UserFunc.SET_RACE_NAME:
        h.setRaceName(n(0), toText(args[1]));
        return true;
      case UserFunc.SELECT_RACE_IN_DIPLOMACY:
        h.selectRaceInDiplomacyScreen(n(0));
        return true;
      case UserFunc.ACTIVATE_RACE:
        h.setRaceActive(n(0), true);
        return true;
      case UserFunc.DEACTIVATE_RACE:
        h.setRaceActive(n(0), false);
        return true;
      case UserFunc.CLEAR_RACE_FROM_TABLES:
        h.clearRaceFromAllTables(n(0));
        return true;
      case UserFunc.HAS_CONTACT:
        flag(h.hasContact(n(0), n(1)));
        return true;
      case UserFunc.IS_ALLIED:
        flag(h.isAllied(n(0), n(1)));
        return true;
      case UserFunc.IS_AT_WAR_WITH_ANYONE:
        flag(h.isAtWarWithAnyone(n(0)));
        return true;
      case UserFunc.IS_AT_WAR:
        flag(h.isAtWar(n(0), n(1)));
        return true;
      case UserFunc.DECLARE_WAR:
        h.declareWar(n(0), n(1));
        return true;
      case UserFunc.MAKE_PEACE:
        h.makePeace(n(0), n(1));
        return true;
      case UserFunc.BREAK_ALLIANCE:
        h.breakAlliance(n(0), n(1));
        return true;
      case UserFunc.MAKE_ALLIANCE:
        h.makeAlliance(n(0), n(1));
        return true;
      case UserFunc.MARK_CONTACT:
        h.markContact(n(0), n(1));
        return true;
      case UserFunc.SET_PARTNERSHIP_LEVEL:
        h.setPartnershipLevel(n(0), n(1), n(2));
        return true;
      case UserFunc.PARTNERSHIP_LEVEL:
        this.ret = h.partnershipLevel(n(0), n(1));
        return true;
      case UserFunc.SET_PROPOSAL_PENDING:
        h.setProposalPending(n(0), n(1));
        return true;
      case UserFunc.CLEAR_PROPOSAL_PENDING:
        h.clearProposalPending(n(0), n(1));
        return true;
      case UserFunc.HAS_PROPOSAL_PENDING:
        flag(h.hasProposalPending(n(0), n(1)));
        return true;
      case UserFunc.SET_RESEARCH_GOAL:
        h.setResearchGoal(n(0), toText(args[1]));
        return true;
      case UserFunc.HAS_TECHNOLOGY:
        flag(h.hasTechnology(n(0), toText(args[1])));
        return true;
      case UserFunc.REASSIGN_RACE:
        h.reassignRace(n(0), n(1));
        return true;
      case UserFunc.ANSWER_TEXT:
        this.reply = { answered: true, value: 0, text: toText(args[0]) };
        return true;
      case UserFunc.ABANDON_INVASION_PLAN:
        h.abandonInvasionPlan(n(0));
        return true;
      default:
        return false;
    }
    return true;
  }

  /** The list-walking functions: each calls the script back for every element (ids 41-46). */
  private enumerationFunc(id: number, args: Value[]): boolean {
    const n = (i: number) => toNumber(args[i]);
    const h = this.host;
    switch (id) {
      case UserFunc.EACH_STAR_KNOWN_TO:
        this.enumerate(h.starsKnownTo(raceFilter(n(0))));
        return true;
      case UserFunc.EACH_PLANET_SLOT_OWNED_BY:
        this.enumerate(h.planetSlotsOwnedBy(raceFilter(n(0))));
        return true;
      case UserFunc.EACH_FLEET_OF_RACE:
        this.enumerate(h.fleetsOfRace(raceFilter(n(0))));
        return true;
      case UserFunc.EACH_FLEET_AT_STAR:
        this.enumerate(h.fleetsAtStar(n(0), raceFilter(n(1))));
        return true;
      case UserFunc.EACH_GROUP_OF: // native fires the callback for the group, then for each member (member call also passes the group; its use is unknown)
        for (const { group, members } of h.groupsOf(n(0))) {
          this.enumerate([group, ...members]);
        }
        return true;
      case UserFunc.EACH_SHIP_OF_RACE:
        this.enumerate(h.shipsOfRace(raceFilter(n(0))));
        return true;
      default:
        return false;
    }
    return true;
  }

  /** Planet, fleet, design and queue queries and changes (ids 47-75). */
  private worldFunc(id: number, args: Value[]): boolean {
    const n = (i: number) => toNumber(args[i]);
    const flag = (b: boolean) => {
      this.ret = b ? SCRIPT_TRUE : SCRIPT_FALSE;
    };
    const h = this.host;
    switch (id) {
      case UserFunc.STAR_OF_PLANET:
        this.ret = h.starOfPlanet(n(0));
        return true;
      case UserFunc.PLANET_AUX_STAT:
        this.ret = h.planetAuxStat(n(0), n(1));
        return true;
      case UserFunc.PLANET_RESOURCE:
        this.ret = h.planetResource(n(0), n(1));
        return true;
      case UserFunc.PLANET_RESOURCE_TOTAL:
        this.ret = h.planetResourceTotal(n(0));
        return true;
      case UserFunc.RACE_RESOURCE_TOTAL:
        this.ret = h.raceResourceTotal(n(0), n(1));
        return true;
      case UserFunc.DISTRIBUTE_RESOURCE:
        this.ret = h.distributeResource(n(0), n(1), n(2));
        return true;
      case UserFunc.WITHDRAW_RESOURCE:
        this.ret = h.withdrawResource(n(0), n(1), n(2));
        return true;
      case UserFunc.SET_PLANET_OWNER:
        this.ret = h.setPlanetOwner(n(0), n(1), n(2), n(3) !== 0);
        return true;
      case UserFunc.QUEUED_ITEM_COUNT:
        this.ret = h.queuedItemCount(n(0), n(1));
        return true;
      case UserFunc.HAS_FLEET_AT_STAR:
        flag(h.hasFleetAtStar(n(0), raceFilter(n(1))));
        return true;
      case UserFunc.FLEET_ATTACK_PERCENT:
        this.ret = h.fleetAttackPercent(n(0));
        return true;
      case UserFunc.SHIP_GROUP_HULL_SIZE:
        this.ret = h.shipGroupHullSize(n(0));
        return true;
      case UserFunc.RACE_OF_DESIGN:
        this.ret = h.raceOfDesign(n(0));
        return true;
      case UserFunc.HAS_PRESENCE_AT:
        flag(h.hasPresenceAt(n(0), n(1)));
        return true;
      case UserFunc.NAME_OF:
        this.ret = h.nameOf(n(0));
        return true;
      case UserFunc.STAR_BY_NAME:
        this.ret = h.starByName(toText(args[0]));
        return true;
      case UserFunc.FLEET_OWNER:
        this.ret = h.fleetOwner(n(0));
        return true;
      case UserFunc.REMOVE_SHIP_GROUP:
        h.removeShipGroup(n(0), n(1), n(2) === SCRIPT_TRUE);
        this.ret = n(2);
        return true;
      case UserFunc.START_STRONGEST_DESIGN_BATTLE:
        this.ret = h.startStrongestDesignBattle(n(0)) ?? 1; // without `resume` the answer comes at once
        return true;
      case UserFunc.FORBID_HEAVY_SHIPS:
        h.setNoHeavyShips(n(0), true);
        return true;
      case UserFunc.ALLOW_HEAVY_SHIPS:
        h.setNoHeavyShips(n(0), false);
        return true;
      case UserFunc.DESIGN_OF:
        this.ret = h.designOf(n(0), n(1), n(2));
        return true;
      case UserFunc.DESIGN_BY_NAME:
        this.ret = h.designByName(toText(args[0]));
        return true;
      case UserFunc.DESIGN_NAME:
        this.ret = h.designName(n(0));
        return true;
      case UserFunc.HULL_CLASS_NAME:
        this.ret = h.hullClassName(n(0));
        return true;
      case UserFunc.STRING_TABLE_ENTRY:
        this.ret = h.stringTableEntry(n(0));
        return true;
      case UserFunc.DESIGN_STAT:
        this.ret = h.designStat(n(0), n(1));
        return true;
      case UserFunc.SHORTEST_BUILD_TIME:
        this.ret = h.shortestBuildTime(n(0), n(1));
        return true;
      case UserFunc.QUEUE_PLAN_VALUE:
        this.ret = h.queuePlanValue(n(0), n(1));
        return true;
      default:
        return false;
    }
    return true;
  }

  // ---- expressions (Calculate, 004480b0) -----------------------------------------------------------------------------------
  calc(node: ScriptNode): Value {
    switch (node.type) {
      case Kind.integer:
        return node.value;
      case Kind.string:
        return node.text ?? "";
      case Kind.add:
        return toNumber(this.calc(node.children[0])) + toNumber(this.calc(node.children[1]));
      case Kind.subtract:
        return toNumber(this.calc(node.children[0])) - toNumber(this.calc(node.children[1]));
      case Kind.multiply:
        return toNumber(this.calc(node.children[0])) * toNumber(this.calc(node.children[1]));
      case Kind.divide: {
        const a = toNumber(this.calc(node.children[0]));
        const b = toNumber(this.calc(node.children[1]));
        return b === 0 ? 1 : Math.trunc(a / b); // native: "Zero Divide, 1 assumed"
      }
      case Kind.concat:
        return toText(this.calc(node.children[0])) + toText(this.calc(node.children[1]));
      case Kind.intVar:
        return this.getInt(node.value);
      case Kind.stringVar:
        return this.getString(node.value);
      case Kind.attrGet:
        return this.attrValue(node);
      case Kind.weightedChoice:
        return this.weightedChoice(node);
      case Kind.listIndexOf:
        return this.listIndexOf(node);
      case Kind.listLength:
        return this.listOf(node.children[0]).length;
      case Kind.listGet:
        return this.listGet(node);
      case Kind.block:
        this.exec(node);
        return this.ret;
      case Kind.inlineCall: {
        // 004480b0 (0043de10, then the return cell): run the phrase and read what it returned
        const ran = this.inlineResults.get(node); // already run by menusIn when the method converses
        if (ran !== undefined) {
          this.inlineResults.delete(node);
          return ran;
        }
        this.exec(node.children[0]);
        this.runMethod(node.value);
        return this.ret;
      }
      case Kind.askMenu: {
        // the answer was asked before the evaluation started (menusIn); a menu in a place that cannot wait asks here
        const asked = this.menuAnswers.get(node);
        if (asked !== undefined) {
          this.menuAnswers.delete(node);
          return asked;
        }
        return this.askNow(this.askMenu(true));
      }
      case Kind.userFunc: {
        const asked = this.menuAnswers.get(node); // the duel's result, fought before the evaluation started (menusIn)
        if (asked !== undefined) {
          this.menuAnswers.delete(node);
          return asked;
        }
        this.userFunc(node);
        return this.ret;
      }
      case Kind.scope:
      case Kind.objectRef:
        return this.resolveObject(node);
      default:
        return unported(`Calculate kind ${node.type}`);
    }
  }

  // ---- conditions (Evaluate, 0044a260) -----------------------------------------------------------------------------------
  truth(node: ScriptNode | undefined): boolean {
    if (!node) {
      return false;
    }
    switch (node.type) {
      case Kind.and:
        return this.truth(node.children[0]) && this.truth(node.children[1]);
      case Kind.or:
        return this.truth(node.children[0]) || this.truth(node.children[1]);
      case Kind.not:
        return !this.truth(node.children[0]);
      case Kind.equal:
        return this.equal(node.children[0], node.children[1]);
      case Kind.greaterThan:
        return toNumber(this.calc(node.children[0])) > toNumber(this.calc(node.children[1]));
      case Kind.lessThan:
        return toNumber(this.calc(node.children[0])) < toNumber(this.calc(node.children[1]));
      case Kind.block:
        return node.children.every((c) => this.truth(c));
      case Kind.alwaysTrue:
        return true;
      case Kind.inSet:
        return this.inSet(node);
      default:
        return unported(`Evaluate kind ${node.type}`);
    }
  }

  private equal(a: ScriptNode, b: ScriptNode): boolean {
    // 00449b90, plain value form (object-reference forms not ported)
    return this.equalValues(this.calc(a), this.calc(b));
  }

  private equalValues(x: Value, y: Value): boolean {
    return typeof x === "string" || typeof y === "string" ? toText(x) === toText(y) : x === y;
  }

  // ---- events (ON, 004415b0; dispatch 0044b4a0) ---------------------------------------------------------------------------
  private registerTrigger(node: ScriptNode): void {
    const [pattern, body, count, , ...cancel] = node.children;
    const patterns = this.patternsOf(pattern);
    const times = count?.value ?? 0;
    const trigger: Trigger = {
      id: node.value,
      patterns,
      cancelPatterns: cancel,
      body,
      remaining: times > 0 ? times : null,
      savedThis: this.currentThis,
      savedObjRefs: new Map(this.objRefs),
      ...this.timerOf(pattern),
    };
    // a trigger with the same id replaces the earlier one when the id is not negative-only (native 0044b0xx scan)
    const same = this.triggers.findIndex((t) => t.id === trigger.id && t.savedThis === trigger.savedThis);
    if (same >= 0) {
      this.triggers.splice(same, 1);
    }
    this.triggers.push(trigger);
  }

  /** The `ADD 'T' n` part of a trigger's pattern: a timer of n time units that counts down with the script clock (advanceTime). */
  private timerOf(node: ScriptNode): { timer: number; timerStart: number } | undefined {
    if (node.type === Kind.add) {
      const n = toNumber(this.calc(node.children[1]));
      return { timer: n, timerStart: n };
    }
    if (node.type === Kind.or) {
      for (const c of node.children) {
        const t = this.timerOf(c);
        if (t) {
          return t;
        }
      }
    }
    return undefined;
  }

  /** Event patterns of an ON / weighted-choice trigger: a pattern or an OR of patterns; a timer (ADD 'T' n) never matches a statement, it fires from advanceTime. */
  private patternsOf(node: ScriptNode): ScriptNode[] {
    if (node.type === Kind.eventPattern) {
      return [node];
    }
    if (node.type === Kind.or) {
      return node.children.flatMap((c) => this.patternsOf(c));
    }
    if (node.type === Kind.add) {
      return [];
    }
    return unported(`event pattern kind ${node.type}`);
  }

  /** Calculate case 3 (00447ae0): weights are the children of the first child; the choice is sticky until the optional second child's event fires. */
  private weightedChoice(node: ScriptNode): number {
    const [weights, eventNode] = node.children;
    const key = `${this.currentThis}:${node.value}`;
    const remembered = this.decisions.get(key);
    if (remembered !== undefined) {
      return remembered;
    }
    const values = weights.children.map((w) => {
      if (w.type !== Kind.ifThenElse) {
        return toNumber(this.calc(w));
      }
      if (this.truth(w.children[0])) {
        return toNumber(this.calc(w.children[1].children[0]));
      }
      return 0;
    });
    const total = values.reduce((a, b) => a + b, 0);
    // NATIVE BUG FIXED: 00447ae0 rand() % total crashes on a zero total -> ours picks option 1
    let pick = total > 0 ? Math.floor(this.random() * total) : 0;
    let option = 0;
    do {
      pick -= values[option++];
    } while (pick >= 0 && option < values.length);
    if (eventNode) {
      this.decisions.set(key, option);
      this.triggers.push({
        id: -0xfff0,
        patterns: this.patternsOf(eventNode),
        cancelPatterns: [],
        body: null,
        forget: { list: "decision", key },
        remaining: 1,
        savedThis: this.currentThis,
        savedObjRefs: new Map(this.objRefs),
        ...this.timerOf(eventNode),
      });
    }
    return option;
  }

  /** Puts the sticky memory of a saved game back: remembered weighted choices ("<this>:<node>" -> option), run-once keys (the native lists 005b442c / 005b4430 hold
   *  this << 16 | node) and the timers that forget them again. */
  restoreMemory(
    decisions: Iterable<[string, number]>,
    onceKeys: Iterable<string>,
    timers: {
      list: "decision" | "once";
      key: string;
      remaining: number;
      start: number;
    }[],
  ): void {
    for (const [key, option] of decisions) {
      this.decisions.set(key, option);
    }
    for (const key of onceKeys) {
      this.onceKeys.add(key);
    }
    for (const t of timers) {
      this.triggers.push({
        id: -0xfff0,
        patterns: [],
        cancelPatterns: [],
        body: null,
        forget: { list: t.list, key: t.key },
        remaining: 1,
        savedThis: Number(t.key.split(":")[0]),
        savedObjRefs: new Map(),
        timer: t.remaining,
        timerStart: t.start,
      });
    }
  }

  // ---- player conversations ----------------------------------------------------------------------------------------------
  /** SAY / SAYTO collected so far go to the dialog; the buffers are emptied afterwards (0044ef60, cases 9 / 0xc). The pre / post hook trees
   *  of the native show (DAT_005b43f8 / 43f4) are the two empty top-level trees of rtq.gen, so they do nothing here. */
  private *askMenu(waitForChoice: boolean): Run<number> {
    const request: DialogRequest = {
      text: this.sayText,
      parts: this.sayParts,
      options: this.sayOptions,
      waitForChoice,
      speaker: this.currentThis,
    };
    this.sayText = "";
    this.sayParts = [];
    this.sayOptions = [];
    const choice = yield request;
    return waitForChoice ? choice : 0;
  }
  /** UserFunc 65 (0044c640) read in an expression: the host either answers at once or starts the battle screen and the run waits for the fight's result byte. */
  private *duel(node: ScriptNode): Run<number> {
    const race = toNumber(this.calc(node.children[0]?.children[0] as ScriptNode));
    const answer = this.host.startStrongestDesignBattle(race, (result) => this.answerDialog(result));
    return answer ?? (yield { duel: race });
  }
  /** A conversation read where the run cannot be parked: only the sync `dialog` can answer it. */
  private askNow(run: Run<number>): number {
    const r = run.next(0);
    if (r.done) {
      return r.value;
    }
    if (!this.dialog) {
      throw new ScriptError(
        "a player conversation was reached where the run cannot wait for the player (inside an expression or an enumeration)",
      );
    }
    const pause = r.value;
    if (isDuel(pause)) {
      throw new ScriptError("a duel was reached where the run cannot wait for the battle");
    }
    const out = run.next(this.dialog.show(pause.text, pause.options, pause.waitForChoice));
    return out.value as number;
  }

  /** Does a case group / set label list hold the value? Labels are expressions or lo..hi ranges (0044a000, either bound order). */
  private labelMatches(labels: ScriptNode[], value: number): boolean {
    return labels.some((label) => {
      if (label.type === Kind.caseRange) {
        const lo = toNumber(this.calc(label.children[0]));
        const hi = toNumber(this.calc(label.children[1]));
        return (lo <= value && value <= hi) || (hi <= value && value <= lo);
      }
      return toNumber(this.calc(label)) === value;
    });
  }

  private inSet(node: ScriptNode): boolean {
    const [value, set] = node.children;
    const text = this.calc(value);
    if (typeof text === "string") {
      if (set.children.some((l) => l.type === Kind.caseRange)) {
        throw new ScriptError("Error in set expression: Range found in a string set.");
      }
      return set.children.some((l) => toText(this.calc(l)).toUpperCase() === text.toUpperCase());
    }
    return this.labelMatches(set.children, text);
  }

  /** switch (00441240): [value, BLOCK of case groups, default body]. A group is [BLOCK labels, body]. */
  private *switchOn(node: ScriptNode): Run {
    const [valueNode, groups, defaultBody] = node.children;
    yield* this.menusIn(valueNode);
    let value: number;
    try {
      value = toNumber(this.calc(valueNode));
    } finally {
      this.menuAnswers.clear();
    }
    for (const group of groups.children) {
      const [labels, body] = group.children;
      if (this.labelMatches(labels.children, value)) {
        return yield* this.execG(body);
      }
    }
    yield* this.execG(defaultBody);
  }

  /** dest.<node text> = source.<conversation name>: copy a method entry between objects (0043fc60). */
  private copyMethod(node: ScriptNode): void {
    const [destNode, sourceNode, nameNode] = node.children;
    const dest = this.resolveObject(destNode);
    const source = this.resolveObject(sourceNode);
    const sourceName = upper(nameNode.text ?? "");
    const id = this.scopes.get(source)?.methods.get(sourceName);
    if (id === undefined) {
      this.methodNotFound = true;
      return;
    } // native logs "Method not found while copying it"
    this.scope(dest).methods.set(upper(node.text ?? ""), id);
  }

  /** Run the body once per (this, v); an event pattern (child 2) makes it runnable again when it fires (00447e00). */
  private *onceUntilEvent(node: ScriptNode): Run {
    const [body, eventNode] = node.children;
    const key = `${this.currentThis}:${node.value}`;
    if (this.onceKeys.has(key)) {
      return;
    }
    if (eventNode) {
      this.onceKeys.add(key);
      this.triggers.push({
        id: -0xfff0,
        patterns: this.patternsOf(eventNode),
        cancelPatterns: [],
        body: null,
        forget: { list: "once", key },
        remaining: 1,
        savedThis: this.currentThis,
        savedObjRefs: new Map(this.objRefs),
        ...this.timerOf(eventNode),
      });
    }
    yield* this.execG(body);
  }

  private patternText(p: ScriptNode): string {
    // text of an event pattern: literal or computed
    return p.children.length ? toText(this.calc(p.children[0])) : (p.text ?? "");
  }

  /**
   * The literal text pieces of a computed pattern (upper-cased), when the pattern only joins literals and plain reads (variables, object references,
   * attributes: nothing that runs code); null otherwise. Each piece is part of the pattern's text, so a statement can only match when it contains it.
   */
  private readonly patternPieces = new WeakMap<ScriptNode, string[] | null>();
  private piecesOf(node: ScriptNode): string[] | null {
    switch (node.type) {
      case Kind.string:
        return [upper(node.text ?? "")];
      case Kind.concat: {
        const out: string[] = [];
        for (const c of node.children) {
          const sub = this.piecesOf(c);
          if (!sub) {
            return null;
          }
          out.push(...sub);
        }
        return out;
      }
      case Kind.intVar:
      case Kind.stringVar:
      case Kind.objectRef:
        return [];
      case Kind.attrGet:
        return node.children.every((c) => c.type === Kind.objectRef) ? [] : null;
      default:
        return null;
    }
  }
  /** True when the pattern surely misses the statement, without evaluating it: a literal that differs, or a computed pattern missing one of its literal pieces
   *  (matches also accepts the text without its first and last character, so only the inside of a piece is looked for). */
  private surelyMisses(pattern: ScriptNode, statement: string): boolean {
    if (!pattern.children.length) {
      return !this.matches(pattern, statement);
    }
    const expr = pattern.children[0];
    let pieces = this.patternPieces.get(expr);
    if (pieces === undefined) {
      pieces = this.piecesOf(expr);
      this.patternPieces.set(expr, pieces);
    }
    return pieces !== null && pieces.some((piece) => piece.length > 2 && !statement.includes(piece.slice(1, -1)));
  }

  /** Upper-cased text of each literal pattern: dispatchG checks every trigger's patterns for each statement. */
  private readonly literalText = new WeakMap<ScriptNode, string>();

  private matches(pattern: ScriptNode, statement: string): boolean {
    let text = pattern.children.length ? undefined : this.literalText.get(pattern);
    if (text === undefined) {
      text = upper(this.patternText(pattern));
      if (!pattern.children.length) {
        this.literalText.set(pattern, text);
      }
    }
    // native compares the whole text, or the text without its first and last character (the ':' / '"' delimiters)
    return text === statement || (text.length > 1 && text.slice(1, -1) === statement);
  }

  /**
   * Run one statement through the registered triggers (0044bdc0 -> 0044b4a0). A rule that opens a player conversation stays parked (`pendingDialog`) until `answerDialog`; the
   * caller (the AI turn, which cannot stop halfway) gets no answer meanwhile. While a conversation is open an event statement waits its turn, a query (GET / IS ...) is answered at once.
   */
  ask(statement: string, args: { cell: number; value: number | string }[] = []): number | undefined {
    const run = (): Run => this.askRun(statement, args);
    if (this.parked && !/^(GET|IS) /.test(upper(statement))) {
      this.waiting.push(run);
      return undefined;
    }
    this.reply = { answered: false, value: 0 };
    if (!this.drive(run(), !this.parked)) {
      return undefined;
    }
    return this.reply.answered ? this.reply.value : undefined;
  }

  private *askRun(statement: string, args: { cell: number; value: number | string }[]): Run {
    this.reply = { answered: false, value: 0 };
    // each event argument names its world cell (`cell`, the first field of the 0x18-byte list node of 0044bdc0): numbers go to the int cells, text to the string cells
    for (const a of args) {
      if (typeof a.value === "string") {
        this.stringVars.set(a.cell, a.value);
      } else {
        this.intVars.set(a.cell, a.value);
      }
    }
    yield* this.dispatchG(upper(statement));
  }

  /** Fire "enumerate callback" (native string 004cd9ac) once per handle; the handle arrives in the first int cell. */
  private enumerate(handles: number[]): void {
    for (const handle of handles) {
      this.intVars.set(0, handle);
      this.drive(this.dispatchG("ENUMERATE CALLBACK"), false);
    }
  }

  /**
   * Fire an upper-cased statement at every registered trigger (0044b4a0). A trigger whose cancel pattern (the ON's patterns after the count) matches is removed
   * instead: e.g. the list collectors of an enumeration (`on "enumerate callback" ... until "finalize enumerate"`) end there, so the next enumeration fills only its own list.
   */
  private dispatchG(upperStatement: string): Run {
    const hits = (patterns: ScriptNode[]) => patterns.some((p) => this.matches(p, upperStatement));
    const misses = (patterns: ScriptNode[]) => patterns.every((p) => this.surelyMisses(p, upperStatement));
    return this.runTriggers(
      (trigger) => {
        if (hits(this.cancelPatternsOf(trigger))) {
          this.triggers.splice(this.triggers.indexOf(trigger), 1);
          return false;
        }
        return hits(trigger.patterns);
      },
      // a trigger whose patterns all surely miss is skipped without the objRefs setup (their check reads no world references)
      (trigger) => misses(trigger.patterns) && misses(this.cancelPatternsOf(trigger)),
    );
  }

  /** The event patterns of a trigger's cancel nodes (each may be an OR of patterns), cached per node. */
  private readonly cancelOf = new WeakMap<ScriptNode, ScriptNode[]>();
  private cancelPatternsOf(trigger: Trigger): ScriptNode[] {
    if (trigger.cancelPatterns.length === 0) {
      return trigger.cancelPatterns;
    }
    return trigger.cancelPatterns.flatMap((node) => {
      let list = this.cancelOf.get(node);
      if (list === undefined) {
        list = this.patternsOf(node);
        this.cancelOf.set(node, list);
      }
      return list;
    });
  }

  /** The script clock (0044b190 with one time unit): every timer counts down by `units` and its trigger fires when it reaches zero, then starts over when it repeats. */
  advanceTime(units: number): void {
    const run = (): Run =>
      this.runTriggers(
        (trigger) => {
          if (trigger.timer === undefined) {
            return false;
          }
          trigger.timer -= units;
          if (trigger.timer > 0) {
            return false;
          }
          trigger.timer = trigger.timerStart;
          return true;
        },
        (trigger) => trigger.timer === undefined,
      );
    if (this.parked) {
      this.waiting.push(run);
      return;
    }
    this.drive(run(), true);
  }

  /**
   * Leave a trigger: its own object-reference copy goes away but for the world references it assigned (ids >= 1): they stay set for the code that runs outside triggers.
   * NATIVE ORDER NOT CHECKED: the only world reference the script assigns is #1, the player's object, set by the SET PLAYER RACE rule; the economy dialogs
   * (AddResource of a loan) read it long after, in a conversation the player opens himself.
   */
  private keepWorldRefs(outer: Map<number, number>): void {
    for (const [id, obj] of this.objRefs) {
      if (id >= 1) {
        outer.set(id, obj);
      }
    }
    this.objRefs = outer;
  }

  /** `skip` is a cheap pre-check: a trigger it accepts cannot fire and needs none of the per-trigger world-reference setup. */
  private *runTriggers(fires: (trigger: Trigger) => boolean, skip: (trigger: Trigger) => boolean): Run {
    const saved = {
      stop: this.stop,
      brk: this.brk,
      done: this.done,
      loopExit: this.loopExit,
    };
    // `skip` reads only what a trigger was made with, so the triggers it accepts are left out up front; the list is copied because a body can add or remove triggers
    const candidates = this.triggers.filter((trigger) => !skip(trigger));
    if (candidates.length === 0) {
      return;
    }
    this.stop = this.brk = this.done = this.loopExit = false;
    for (const trigger of candidates) {
      if (!this.triggers.includes(trigger)) {
        continue;
      }
      const savedRefs = this.objRefs;
      this.objRefs = new Map(trigger.savedObjRefs);
      for (const [id, obj] of savedRefs) {
        if (id >= 1) {
          this.objRefs.set(id, obj); // the world references (#1, the player's object) outlive the trigger that set them: later triggers read them too
        }
      }
      try {
        if (!fires(trigger)) {
          continue;
        }
        if (trigger.forget) {
          (trigger.forget.list === "decision" ? this.decisions : this.onceKeys).delete(trigger.forget.key);
        } else {
          yield* this.execG(trigger.body!);
        }
        if (trigger.remaining !== null && --trigger.remaining <= 0) {
          this.triggers.splice(this.triggers.indexOf(trigger), 1);
        }
      } finally {
        this.keepWorldRefs(savedRefs);
      }
      this.stop = this.brk = this.done = this.loopExit = false;
    }
    Object.assign(this, saved);
  }
}
