// dipsav.11 of a native save slot: the snapshot of the AI script world (rtq.gen), written as text tokens once decrypted.
// Native: load_galaxy_data_2 004346a0 -> 00485ee0 (open) -> 00446ea0 -> 004447c0 (text mode: tokens by 00486770/00486cf0, symbols by 00487c30).
// Token syntax: an integer (int64) or a `backtick` string (00486870 reads the quoted text, `` is the empty string).
//
// File layout (004447c0 / 0043a280):
//   room count N, then per room: int64, int64, string name, string version (here one room, "MAIN" "0.0")
//   three int64 globals (DAT_004e1530, 4e1538, 4e1540)
//   the global world (0043a280, param_4 = 0), then for every further room 0043a280 (+ tree) / 0043ad70 (rooms > 1 are not written by the game)
//   pairs (int64, int64) up to -1 (list DAT_005b442c), ints up to -1 (list DAT_005b4430)
//   tick tasks: records up to the 0 / TickTasks marker (see readTickTasks)
// World (0043a280): counts nVars nStrings nLists nInts nObjects, then nVars int64, nStrings strings, nLists class tables (00437e30),
//   nInts ints, nObjects object token lists (004386c0). The counts are the rtq.gen header + 1.
// Script node trees (00438b50) are written as: type, value, hasText, [text], children..., -1.
import { decryptNative } from "../designs";

type Token = number | string;

/** Backtick text is decoded as windows-1251 (the game's Russian dialogue), integers stay numbers. */
export const tokenize = (plain: Uint8Array): Token[] => {
  const text = new TextDecoder("windows-1251").decode(plain);
  const out: Token[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === "`") {
      const j = text.indexOf("`", i + 1);
      if (j < 0) {
        throw new Error("dipsav.11: unterminated string");
      }
      out.push(text.slice(i + 1, j));
      i = j + 1;
    } else if (c === " " || c === "\r" || c === "\n" || c === "\t" || c === "\0") {
      i++;
    } else {
      let j = i;
      while (j < n && text[j] !== " " && text[j] !== "\r" && text[j] !== "\n" && text[j] !== "\t" && text[j] !== "`") {
        j++;
      }
      const word = text.slice(i, j);
      out.push(/^-?\d+$/.test(word) ? Number(word) : word); // a bare word is a symbol (Ticks, TickTasks)
      i = j;
    }
  }
  return out;
};

/** A node of a serialised script tree (the rtq.gen node, 00436680 / 00438b50). `text` is set when the node carries a string. */
export interface ScriptNode {
  type: number;
  value: number;
  text?: string;
  children: ScriptNode[];
}

/** One attribute of a class table: 00437e30 first section. `kind` 0 = int64 default, else a string default. */
export interface ClassAttr {
  name: string;
  kind: number;
  a: number;
  b: number;
  value: number | string;
}
/** One method of a class table: 00437e30 second section (name, method id, 9 = method symbol kind). */
export interface ClassMethod {
  name: string;
  id: number;
  kind: number;
}
export interface ClassTable {
  attrs: ClassAttr[];
  methods: ClassMethod[];
  /** ScriptSymTable.field_100 */
  tail: number;
}

/** An entry of an object token list (004386c0): an integer, a string, or a reference (p0, p1 = symbol kind and index; a, b = flags). */
export type ObjectEntry =
  | { kind: "int"; value: number }
  | { kind: "string"; value: string }
  | { kind: "ref"; p0: number; p1: number; a: number; b: number };
/** `head` is the first token (-111 would be a null object; the game then drops the object). */
export interface ScriptObject {
  head: number;
  entries: ObjectEntry[];
}

export interface WorldSnapshot {
  /** int64 cells (one per script variable, 8 bytes each in the world) */
  vars: number[];
  strings: string[];
  /** null where the save has no table for that class */
  classes: (ClassTable | null)[];
  ints: number[];
  objects: (ScriptObject | null)[];
}

/** A scheduled script task (TickTask, 0x84 bytes native). Field meaning follows the native record: `slot` is the bucket id,
 *  `counters` the 10 int64 + 10 token fields (-1 when unused), `trees` the four node lists (g_00438b50 x4). */
export interface TickTask {
  slot: number;
  sub: number;
  counters: number[];
  flag: number;
  trees: ScriptNode[][];
  end: number;
  /** present only in records of the second list (the one after the first TickTasks marker) */
  more?: number;
}

export interface Dipsav {
  rooms: { a: number; b: number; name: string; version: string }[];
  globals: [number, number, number];
  world: WorldSnapshot;
  pairs: [number, number][];
  ints: number[];
  /** record lists separated by the "TickTasks" markers (the first list is keyed by time bucket) */
  tickLists: TickTask[][];
}

class Reader {
  i = 0;
  constructor(readonly t: Token[]) {}
  get done(): boolean {
    return this.i >= this.t.length;
  }
  peek(): Token | undefined {
    return this.t[this.i];
  }
  int(): number {
    const v = this.t[this.i++];
    if (typeof v !== "number") {
      throw new Error(`dipsav.11: expected an integer at token ${this.i - 1}, found ${JSON.stringify(v)}`);
    }
    return v;
  }
  str(): string {
    const v = this.t[this.i++];
    if (typeof v !== "string") {
      throw new Error(`dipsav.11: expected a string at token ${this.i - 1}, found ${JSON.stringify(v)}`);
    }
    return v;
  }
}

/** 00438b50: siblings until a -1 type; each node is type, value, hasText, [text], children. */
const readNodes = (r: Reader): ScriptNode[] => {
  const out: ScriptNode[] = [];
  for (;;) {
    const type = r.int();
    if (type === -1) {
      return out;
    }
    const value = r.int();
    const has = r.int();
    const node: ScriptNode = { type, value, children: [] };
    if (has !== 0) {
      node.text = r.str();
    }
    node.children = readNodes(r);
    out.push(node);
  }
};

/** 00437e30. A leading count of -1 means "no table": nothing else is written for it (the native loader returns null). */
const readClass = (r: Reader): ClassTable | null => {
  const attrCount = r.int();
  if (attrCount === -1) {
    return null;
  }
  const attrs: ClassAttr[] = [];
  for (let n = attrCount; n > 0; n--) {
    const name = r.str();
    const kind = r.int();
    const a = r.int();
    const b = r.int();
    attrs.push({ name, kind, a, b, value: kind === 0 ? r.int() : r.str() });
  }
  const methods: ClassMethod[] = [];
  for (let n = r.int(); n > 0; n--) {
    methods.push({ name: r.str(), id: r.int(), kind: r.int() });
  }
  return { attrs, methods, tail: r.int() };
};

/** 004386c0 */
const readObject = (r: Reader): ScriptObject | null => {
  const head = r.int();
  if (head === -111) {
    return null;
  }
  const entries: ObjectEntry[] = [];
  for (let n = r.int(); n > 0; n--) {
    const p0 = r.int();
    const p1 = r.int();
    const a = r.int();
    const b = r.int();
    if (p0 !== 0) {
      entries.push({ kind: "ref", p0, p1, a, b });
    } else if (p1 === 0) {
      entries.push({ kind: "int", value: r.int() });
    } else {
      entries.push({ kind: "string", value: r.str() });
    }
  }
  return { head, entries };
};

/** 0043a280 (global world, no tree) */
const readWorld = (r: Reader): WorldSnapshot => {
  const nVars = r.int(),
    nStrings = r.int(),
    nLists = r.int(),
    nInts = r.int(),
    nObjects = r.int();
  const vars = Array.from({ length: nVars }, () => r.int());
  const strings = Array.from({ length: nStrings }, () => r.str());
  const classes = Array.from({ length: nLists }, () => readClass(r));
  const ints = Array.from({ length: nInts }, () => r.int());
  const objects = Array.from({ length: nObjects }, () => readObject(r));
  return { vars, strings, classes, ints, objects };
};

/** Tail of 004447c0. A record is: slot, sub, "Ticks", 10 + 10 counters, flag, four node lists, end (second list: one more int);
 *  a record whose first int is 0 followed by "TickTasks" closes the list, a lone 0 closes the file. */
const readTickTasks = (r: Reader): TickTask[][] => {
  const lists: TickTask[][] = [[]];
  while (!r.done) {
    const slot = r.int();
    if (slot === 0) {
      if (r.peek() === "TickTasks") {
        r.str();
        lists.push([]);
        continue;
      }
      break;
    }
    const sub = r.int();
    const label = r.str();
    if (label.toLowerCase() !== "ticks") {
      throw new Error(`dipsav.11: expected Ticks, found ${label}`);
    }
    const counters = Array.from({ length: 20 }, () => r.int());
    const flag = r.int();
    const trees = [readNodes(r), readNodes(r), readNodes(r), readNodes(r)];
    const end = r.int();
    const task: TickTask = { slot, sub, counters, flag, trees, end };
    if (lists.length > 1) {
      task.more = r.int();
    }
    lists[lists.length - 1].push(task);
  }
  return lists;
};

/** `plain` is the decrypted file (decryptNative of dipsav.11). */
export const parseDipsavPlain = (plain: Uint8Array): Dipsav => {
  const r = new Reader(tokenize(plain));
  const rooms = Array.from({ length: r.int() }, () => ({
    a: r.int(),
    b: r.int(),
    name: r.str(),
    version: r.str(),
  }));
  if (rooms.length !== 1) {
    throw new Error(`dipsav.11: ${rooms.length} rooms (the game writes one)`);
  }
  const globals: [number, number, number] = [r.int(), r.int(), r.int()];
  const world = readWorld(r);
  const pairs: [number, number][] = [];
  for (let a = r.int(); a !== -1; a = r.int()) {
    pairs.push([a, r.int()]);
  }
  const ints: number[] = [];
  for (let a = r.int(); a !== -1; a = r.int()) {
    ints.push(a);
  }
  const tickLists = readTickTasks(r);
  if (!r.done) {
    throw new Error(`dipsav.11: ${r.t.length - r.i} trailing tokens`);
  }
  return { rooms, globals, world, pairs, ints, tickLists };
};

export const parseDipsav = (bytes: Uint8Array): Dipsav => parseDipsavPlain(decryptNative(bytes));
