// Loader for game/rtq.gen, the AI script world: a header, two empty trees, then top-level script trees until EOF.
// Native: load 00438e80, node reader 00436680. Port of tools/assets/decode_rtq.py (which produced the pretty dump).
import { fixLoanReserveCheck } from "./scriptfixes";
import { decryptNative } from "../../../game/designs";
import type { ScriptNode } from "../../../game/native/dipsav";

export type { ScriptNode };

/** Node types whose payload layout differs from the generic (type, value, label, children) form (00436680). */
type Layout = "ref" | "pair" | "int" | "string" | "skip4" | "strid" | "generic";

const layoutOf = (type: number): Layout => {
  if (type < 3 || type >= 0x6b) return "generic";
  switch (type) {
    case 3:
    case 5:
    case 61:
    case 74:
    case 101:
      return "ref";
    case 4:
    case 52:
      return "pair";
    case 30:
      return "int";
    case 35:
      return "string";
    case 68:
    case 69:
      return "skip4";
    case 106:
      return "strid";
    default:
      return "generic";
  }
};

class Reader {
  constructor(
    readonly bytes: Uint8Array,
    public pos = 0,
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  private view: DataView;
  get done() {
    return this.pos >= this.bytes.length;
  }
  u16() {
    const v = this.view.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }
  s16() {
    const v = this.view.getInt16(this.pos, true);
    this.pos += 2;
    return v;
  }
  s32() {
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  raw(n: number) {
    const v = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return v;
  }
}

/** Every non-empty string is enciphered with the game's stream cipher (00487910; the native reader tests the length INCLUDING the terminator, so a one-character text is deciphered too:
 *  the script's "1" is ")", "6" is ".", "8" is " ", "9" is "!"); read as windows-1251. */
const decodeText = (raw: Uint8Array): string =>
  new TextDecoder("windows-1251").decode(
    raw.length > 0 ? decryptNative(raw) : raw,
  );

/** File offsets of rule nodes (type 9), so the phrase table (rtq.pht) can name them. */
type RuleOffsets = Map<number, ScriptNode>;

const readNode = (r: Reader, rules?: RuleOffsets): ScriptNode => {
  const start = r.pos;
  const type = r.u16();
  const node: ScriptNode = { type, value: 0, children: [] };
  if (type === 9) rules?.set(start, node);
  switch (layoutOf(type)) {
    case "ref": {
      r.s16();
      node.value = r.s16();
      if (r.s16() === -1) r.s16();
      return node;
    }
    case "pair": {
      node.value = r.s16();
      let second = r.s16();
      if (second === -1) second = r.s16();
      node.children.push({ type: -1, value: second, children: [] }); // the python dump shows this as type None
      return node;
    }
    case "int":
      node.value = r.s32();
      return node;
    case "string": {
      const len = r.s16();
      node.text = decodeText(r.raw(len - 1));
      return node;
    }
    case "skip4":
      r.s32();
      return node;
    case "strid": {
      const a = r.s16();
      if (a === -1) {
        r.s16();
        r.s16();
      }
      node.text = `STRID${a}`;
      return node;
    }
    case "generic":
      break;
  }
  let label = r.s16();
  if (label === -1) {
    node.value = r.s16();
    label = r.s16();
    if (label === -1) label = r.s16();
  }
  if (label === -2) {
    node.text = decodeText(r.raw(r.s16()));
    label = r.s16();
  }
  for (let i = 0; i < label; i++) node.children.push(readNode(r, rules));
  return node;
};

export interface RtqGen {
  /** Phrase table (rtq.pht): phrase id -> rule node. Method id N is phrase N. */
  phrases: ScriptNode[];
  header: number[];
  /** Top-level trees after the two empty ones; [0] is the root block (type 47), the last two are the class block (10) and 11. */
  tops: { offset: number; node: ScriptNode }[];
}

/** `pht` = the rtq.pht file: one u32 file offset of a rule per phrase id. */
export const parseRtqGen = (file: Uint8Array, pht: Uint8Array): RtqGen => {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const header = [0, 1, 2, 3, 4].map((i) => view.getUint32(i * 4, true));
  const r = new Reader(file, 20);
  readNode(r);
  readNode(r); // two empty trees
  const tops: RtqGen["tops"] = [];
  const ruleAt: RuleOffsets = new Map();
  while (!r.done) {
    const offset = r.pos;
    tops.push({ offset, node: readNode(r, ruleAt) });
  }
  const offsets = new DataView(pht.buffer, pht.byteOffset, pht.byteLength);
  const phrases: ScriptNode[] = [];
  for (let i = 0; i < pht.byteLength / 4; i++) {
    const node = ruleAt.get(offsets.getUint32(i * 4, true));
    if (!node) throw new Error(`rtq.pht phrase ${i} points at no rule`);
    phrases.push(node);
  }
  for (const top of tops) fixLoanReserveCheck(top.node);
  return { header, tops, phrases };
};

/** The method bodies: the type-9 children of the root block, in file order. Method id N runs rules[N - 1]. */
export const rulesOf = (gen: RtqGen): ScriptNode[] =>
  gen.tops[0].node.children.filter((n) => n.type === 9);
