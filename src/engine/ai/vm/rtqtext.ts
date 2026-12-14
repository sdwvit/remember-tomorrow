// Text form of the AI script world (public/script/rtq.rtq): a C-like pseudo-code that replaces rtq.gen AND rtq.pht. It is in its own .rtq extension; it is
// never executed. `printRtqText` writes it from a parsed tree, `parseRtqText` reads it back into the same ScriptNode tree (lossless: `tools/rtq-pseudo.mts`
// checks parse(print(tree)) deep-equals the tree, and every printed statement is verified while printing, falling back to the generic `@kind` form when a readable form would not
// read back identically).
//
// Syntax (sugar for the common node kinds, `@kind#value "text" (exprs)` / `@kind#value "text" { statements }` for any other):
//   header 86 8 11 39 31;                 file header words
//   #12 rule Name[flags](i3, o4) { ... }  a rule (type 9); `#12` is its phrase id (the rtq.pht entry), Name its method name, `[flags]` its value when not 0
//   iN / sN / oN / listN / ClassN         int / string / object-reference / list variables and class scopes; iT, oT are the -1 scratch slots; `this` = object 0
//   (a + b) (a ++ b) (a && b) ...         binary nodes are always parenthesised; `++` is string concatenation; TRUE = -11111, FALSE = -11110
//   Name(i3 = x), Name#12(...), phrase12(...)   run a phrase (inline call); `call Name(x)` calls a method of `this` by name; hostFunc(x) is a UserFunc (host call)
//   if / else, while / for#1, switch / case, return, stop, emit, on#id (...) {...}, onceUntil#id (...) {...}, with (obj) stmt, method NAME in ClassN = Name;, attr ClassN.NAME: int = 0;
import { Kind } from "./kinds";
import { fixLoanReserveCheck } from "./scriptfixes";
import type { RtqGen, ScriptNode } from "./rtqgen";

/** The ids of the native UserFunc switch (0044d3a0, runs on id - 1), as the script statements they implement. */
export const USERFUNC_NAMES: Record<number, string> = {
  19: "answer",
  20: "setRaceName",
  21: "selectRaceInDiplomacy",
  22: "activateRace",
  23: "deactivateRace",
  24: "clearRaceFromTables",
  25: "hasContact",
  26: "isAllied",
  27: "isAtWarWithAnyone",
  28: "isAtWar",
  29: "declareWar",
  30: "makePeace",
  31: "breakAlliance",
  32: "makeAlliance",
  33: "markContact",
  34: "setPartnershipLevel",
  35: "partnershipLevel",
  36: "setProposalPending",
  37: "clearProposalPending",
  38: "hasProposalPending",
  39: "setResearchGoal",
  40: "hasTechnology",
  41: "eachStarKnownTo",
  42: "eachPlanetSlotOwnedBy",
  43: "eachFleetOfRace",
  44: "eachFleetAtStar",
  45: "eachGroupOf",
  46: "eachShipOfRace",
  47: "starOfPlanet",
  48: "planetAuxStat",
  49: "planetResource",
  50: "planetResourceTotal",
  51: "raceResourceTotal",
  52: "distributeResource",
  53: "withdrawResource",
  54: "setPlanetOwner",
  55: "queuedItemCount",
  56: "hasFleetAtStar",
  57: "fleetAttackPercent",
  58: "raceOfShipGroup",
  59: "raceOfDesign",
  60: "hasPresenceAt",
  61: "nameOf",
  62: "starByName",
  63: "fleetOwner",
  64: "removeShipGroup",
  65: "startStrongestDesignBattle",
  66: "forbidHeavyShips",
  67: "allowHeavyShips",
  68: "designOf",
  69: "designByName",
  70: "designName",
  71: "hullClassName",
  72: "stringTableEntry",
  73: "designStat",
  74: "shortestBuildTime",
  75: "queuePlanValue",
  76: "reassignRace",
  77: "answerText",
  80: "abandonInvasionPlan",
};
const USERFUNC_ID = new Map(
  Object.entries(USERFUNC_NAMES).map(([id, name]) => [name, Number(id)]),
);

/** Plain-name function forms of node kinds (`say(x)`); every other kind is written `@kindName`. */
const FUNC_NAMES: Record<number, string> = {
  22: "say",
  23: "sayOption",
  24: "askMenu",
  28: "showDialog",
  60: "clearSay",
  95: "length",
  84: "get",
  85: "indexOf",
  96: "clear",
  81: "obj",
  103: "pushThis",
  104: "popThis",
  79: "insert",
  80: "remove",
  45: "inSet",
  46: "range",
  47: "block",
  71: "pattern",
  25: "weightedChoice",
};
const FUNC_TYPE = new Map(
  Object.entries(FUNC_NAMES).map(([t, name]) => [name, Number(t)]),
);

const KIND_NAME = new Map<number, string>([[-1, "pair"]]);
const KIND_TYPE = new Map<string, number>([["pair", -1]]);
for (const [name, type] of Object.entries(Kind)) {
  if (!KIND_NAME.has(type)) KIND_NAME.set(type, name);
  KIND_TYPE.set(name, type);
}
const kindName = (type: number) => KIND_NAME.get(type) ?? `k${type}`;
const kindType = (name: string) =>
  KIND_TYPE.get(name) ??
  (/^k-?\d+$/.test(name) ? Number(name.slice(1)) : undefined);

const BINARY: Record<number, string> = {
  31: "*",
  32: "/",
  33: "+",
  34: "-",
  36: "++",
  39: "&&",
  40: "||",
  42: "==",
  43: ">",
  44: "<",
};
const BINARY_TYPE = new Map(
  Object.entries(BINARY).map(([t, op]) => [op, Number(t)]),
);
const COMPOUND = ["+", "-", "*", "/"];
const ATTR_KIND = ["int", "string", "ref"];
const IDENT = /^[A-Za-z_]\w*$/;

// ---- lexer -------------------------------------------------------------------------------------------------------------------
type Tok = { k: "id" | "num" | "str" | "p" | "eof"; v: string };
const PUNCT2 = ["==", "&&", "||", "++", "..", "+=", "-=", "*=", "/="];

function lex(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (src.startsWith("//", i)) {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (ch === '"') {
      // JSON string
      let j = i + 1;
      while (src[j] !== '"') {
        if (j >= src.length) throw new Error("unterminated string");
        j += src[j] === "\\" ? 2 : 1;
      }
      toks.push({ k: "str", v: JSON.parse(src.slice(i, j + 1)) });
      i = j + 1;
      continue;
    }
    if (ch === "'") {
      const j = src.indexOf("'", i + 1);
      if (j < 0) throw new Error("unterminated string");
      toks.push({ k: "str", v: src.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    const num = /^-?\d+/.exec(src.slice(i, i + 24));
    if (num && (ch !== "-" || /\d/.test(src[i + 1] ?? ""))) {
      toks.push({ k: "num", v: num[0] });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 80));
    if (id) {
      toks.push({ k: "id", v: id[0] });
      i += id[0].length;
      continue;
    }
    const two = PUNCT2.find((p) => src.startsWith(p, i));
    if (two) {
      toks.push({ k: "p", v: two });
      i += 2;
      continue;
    }
    toks.push({ k: "p", v: ch });
    i++;
  }
  toks.push({ k: "eof", v: "" });
  return toks;
}

// ---- parser ------------------------------------------------------------------------------------------------------------------
class Parser {
  private i = 0;
  private toks: Tok[];
  /** phrase id -> rule node, filled by `#id` prefixes. */
  readonly phrases = new Map<number, ScriptNode>();
  constructor(
    src: string,
    private names: Map<string, number>,
  ) {
    this.toks = lex(src);
  }

  get atEof() {
    return this.peek().k === "eof";
  }
  private peek(o = 0) {
    return this.toks[Math.min(this.i + o, this.toks.length - 1)];
  }
  private next() {
    return this.toks[this.i++];
  }
  private is(v: string, o = 0) {
    const t = this.peek(o);
    return (t.k === "p" || t.k === "id") && t.v === v;
  }
  private eat(v: string) {
    if (this.is(v)) {
      this.i++;
      return true;
    }
    return false;
  }
  private expect(v: string) {
    if (!this.eat(v))
      throw new Error(
        `expected '${v}' but found '${this.peek().v}' (token ${this.i})`,
      );
  }
  private ident(): string {
    const t = this.next();
    if (t.k !== "id" && t.k !== "str")
      throw new Error(`expected a name, found '${t.v}'`);
    return t.v;
  }
  private int(): number {
    const t = this.next();
    if (t.k !== "num") throw new Error(`expected a number, found '${t.v}'`);
    return Number(t.v);
  }
  private node(
    type: number,
    value = 0,
    children: ScriptNode[] = [],
    text?: string,
  ): ScriptNode {
    const n: ScriptNode = { type, value, children };
    if (text !== undefined) n.text = text;
    return n;
  }

  parseFile(): { header: number[]; tops: ScriptNode[] } {
    let header: number[] = [];
    const tops: ScriptNode[] = [];
    while (!this.atEof) {
      if (this.is("header")) {
        this.next();
        header = [];
        while (this.peek().k === "num") header.push(this.int());
        this.expect(";");
      } else tops.push(this.stmt());
    }
    return { header, tops };
  }

  /** One statement; the whole source must be consumed by callers that check `atEof`. */
  stmt(): ScriptNode {
    const t = this.peek();
    if (t.k === "p" && t.v === "#" && this.peek(1).k === "num") {
      this.next();
      const id = this.int();
      const n = this.stmt();
      this.phrases.set(id, n);
      return n;
    }
    if (this.is("{")) return this.node(Kind.block, 0, this.braced());
    if (t.k === "id") {
      switch (t.v) {
        case "if":
          if (this.is("(", 1)) return this.ifStmt();
          break;
        case "while":
          if (this.is("(", 1)) return this.whileStmt();
          break;
        case "for":
          return this.forStmt();
        case "switch":
          if (this.is("(", 1)) return this.switchStmt();
          break;
        case "return":
          this.next();
          if (this.eat(";")) return this.node(Kind.returnStatement);
          {
            const e = this.expr();
            this.expect(";");
            return this.node(Kind.returnValue, 0, [e]);
          }
        case "stop":
          if (this.is(";", 1)) {
            this.next();
            this.next();
            return this.node(Kind.stopRule);
          }
          break;
        case "emit":
          if (
            this.peek(1).k !== "p" ||
            this.is("(", 1) ||
            this.is("@", 1) ||
            this.is("!", 1)
          ) {
            this.next();
            const e = this.expr();
            this.expect(";");
            return this.node(Kind.emitEvent, 0, [e]);
          }
          break;
        case "on":
          if (this.is("#", 1) || this.is("(", 1)) return this.onStmt();
          break;
        case "onceUntil":
          return this.onceStmt();
        case "with":
          if (this.is("(", 1)) {
            this.next();
            this.expect("(");
            const o = this.expr();
            this.expect(")");
            const s = this.stmt();
            return this.node(Kind.block, 0, [
              this.node(Kind.enterObject, 0, [o]),
              s,
              this.node(Kind.leaveObject),
            ]);
          }
          break;
        case "method":
          return this.methodStmt();
        case "attr":
          return this.attrStmt();
        case "rule":
          if (this.looksLikeRule()) return this.ruleStmt();
          break;
      }
    }
    if (t.k === "p" && t.v === "@") {
      const { node, braced } = this.canonical();
      if (!braced) this.expect(";");
      return node;
    }
    const lhs = this.expr();
    if (this.eat("=")) {
      const rhs = this.expr();
      this.expect(";");
      return lhs.type === Kind.attrGet
        ? this.node(Kind.attrSet, 0, [lhs.children[0], rhs], lhs.text)
        : this.node(Kind.assign, 0, [lhs, rhs]);
    }
    const op = COMPOUND.findIndex((o) => this.is(`${o}=`));
    if (op >= 0) {
      this.next();
      const rhs = this.expr();
      this.expect(";");
      return lhs.type === Kind.attrGet
        ? this.node(
            Kind.compoundAttrAssign,
            op,
            [lhs.children[0], rhs],
            lhs.text,
          )
        : this.node(Kind.compoundAssign, op, [lhs, rhs]);
    }
    if (this.is("inherits")) {
      this.next();
      const parent = this.expr();
      this.expect(";");
      return this.node(Kind.inheritScope, 0, [lhs, parent]);
    }
    this.expect(";");
    return lhs;
  }

  private braced(): ScriptNode[] {
    this.expect("{");
    const out: ScriptNode[] = [];
    while (!this.is("}")) {
      if (this.atEof) throw new Error("missing '}'");
      out.push(this.stmt());
    }
    this.expect("}");
    return out;
  }

  private ifStmt(): ScriptNode {
    this.next();
    this.expect("(");
    const cond = this.cond();
    this.expect(")");
    const kids = [cond, this.stmt()];
    if (this.eat("else")) kids.push(this.stmt());
    return this.node(Kind.ifThenElse, 0, kids);
  }

  private whileStmt(): ScriptNode {
    this.next();
    this.expect("(");
    const cond = this.cond();
    this.expect(")");
    const body = this.stmt();
    const step = this.eat("step") ? this.stmt() : this.node(Kind.block);
    return this.node(Kind.whileLoop, 0, [cond, step, body]);
  }

  private forStmt(): ScriptNode {
    this.next();
    const value = this.eat("#") ? this.int() : 0;
    this.expect("(");
    const v = this.expr();
    this.expect("=");
    const start = this.expr();
    this.expect(";");
    const cond = this.cond();
    this.expect(";");
    const step = this.stmt();
    this.expect(")");
    return this.node(Kind.whileLoop, value, [
      v,
      start,
      cond,
      step,
      this.stmt(),
    ]);
  }

  private switchStmt(): ScriptNode {
    this.next();
    this.expect("(");
    const value = this.expr();
    this.expect(")");
    this.expect("{");
    const groups: ScriptNode[] = [];
    let dflt: ScriptNode | undefined;
    while (!this.is("}")) {
      if (this.eat("default")) {
        this.expect(":");
        dflt = this.stmt();
        continue;
      }
      this.expect("case");
      const labels: ScriptNode[] = [this.expr()];
      while (this.eat(",")) labels.push(this.expr());
      this.expect(":");
      groups.push(
        this.node(Kind.caseGroup, 0, [
          this.node(Kind.block, 0, labels),
          this.stmt(),
        ]),
      );
    }
    this.expect("}");
    return this.node(Kind.switchOn, 0, [
      value,
      this.node(Kind.block, 0, groups),
      ...(dflt ? [dflt] : []),
    ]);
  }

  private onStmt(): ScriptNode {
    this.next();
    const value = this.eat("#") ? this.int() : 0;
    this.expect("(");
    const args: ScriptNode[] = [this.expr()];
    while (this.eat(",")) args.push(this.expr());
    this.expect(")");
    const body = this.stmt();
    return this.node(Kind.onTrigger, value, [args[0], body, ...args.slice(1)]);
  }

  private onceStmt(): ScriptNode {
    this.next();
    const value = this.eat("#") ? this.int() : 0;
    this.expect("(");
    const event = this.is(")") ? undefined : this.expr();
    this.expect(")");
    return this.node(Kind.onceUntilEvent, value, [
      this.stmt(),
      ...(event ? [event] : []),
    ]);
  }

  private methodStmt(): ScriptNode {
    this.next();
    const name = this.ident();
    this.expect("in");
    const scope = this.expr();
    this.expect("=");
    const id = this.phraseRef();
    this.expect(";");
    return this.node(Kind.methodDecl, id, [scope, this.node(Kind.rule)], name); // the class block keeps an empty rule node next to the scope
  }

  private attrStmt(): ScriptNode {
    this.next();
    const target = this.expr(); // ClassN.NAME
    this.expect(":");
    const kind = ATTR_KIND.indexOf(this.ident());
    if (kind < 0 || target.type !== Kind.attrGet)
      throw new Error("bad attribute declaration");
    this.expect("=");
    const def = this.expr();
    this.expect(";");
    return this.node(
      Kind.attrDecl,
      kind,
      [target.children[0], def],
      target.text,
    );
  }

  private looksLikeRule(): boolean {
    // `rule [Name][[flags]](` ... `) {`
    let o = 1;
    if (this.peek(o).k === "id") o++;
    if (this.is("[", o)) o += 3;
    return this.is("(", o);
  }

  private ruleStmt(): ScriptNode {
    this.next();
    if (this.peek().k === "id") this.next();
    let value = 0;
    if (this.eat("[")) {
      value = this.int();
      this.expect("]");
    }
    this.expect("(");
    const params: ScriptNode[] = [];
    while (!this.is(")")) {
      params.push(this.expr());
      if (!this.eat(",")) break;
    }
    this.expect(")");
    const body = this.braced();
    return this.node(Kind.rule, value, [
      this.node(Kind.block, 0, body),
      this.node(Kind.block, 0, params),
    ]);
  }

  private phraseRef(): number {
    // Name, Name#12 or phrase12
    const name = this.ident();
    if (this.eat("#")) return this.int();
    const m = /^phrase(\d+)$/.exec(name);
    if (m) return Number(m[1]);
    const id = this.names.get(name);
    if (id === undefined) throw new Error(`unknown phrase name ${name}`);
    return id;
  }

  // ---- expressions ----
  expr(): ScriptNode {
    const first = this.primary();
    return first;
  }

  /** A condition: a binary node may stand without its parentheses (`if (a < b)`). */
  private cond(): ScriptNode {
    const a = this.expr();
    const op = this.binaryOp();
    if (!op) return a;
    this.next();
    return this.node(BINARY_TYPE.get(op)!, 0, [a, this.expr()]);
  }

  private args(): ScriptNode[] {
    this.expect("(");
    const out: ScriptNode[] = [];
    while (!this.is(")")) {
      out.push(this.expr());
      if (!this.eat(",")) break;
    }
    this.expect(")");
    return out;
  }

  private canonical(): { node: ScriptNode; braced: boolean } {
    this.expect("@");
    const name = this.ident();
    const type = kindType(name);
    if (type === undefined) throw new Error(`unknown node kind @${name}`);
    return this.generic(type);
  }

  /** The tail of a generic form: `#value`, `"text"`, then `(exprs)` or `{statements}`. */
  private generic(type: number): { node: ScriptNode; braced: boolean } {
    const value = this.eat("#") ? this.int() : 0;
    const text = this.peek().k === "str" ? this.next().v : undefined;
    if (this.is("{"))
      return {
        node: this.node(type, value, this.braced(), text),
        braced: true,
      };
    const children = this.is("(") ? this.args() : [];
    return { node: this.node(type, value, children, text), braced: false };
  }

  private binaryOp(): string | undefined {
    const t = this.peek();
    return t.k === "p" && BINARY_TYPE.has(t.v) ? t.v : undefined;
  }

  private primary(): ScriptNode {
    let n = this.atom();
    while (this.is(".") && !this.is(".", 1)) {
      // member access; `..` is not one (and the lexer joins it)
      this.next();
      n = this.node(Kind.attrGet, 0, [n], this.ident());
    }
    return n;
  }

  private atom(): ScriptNode {
    const t = this.peek();
    if (t.k === "p") {
      switch (t.v) {
        case "#": {
          this.next();
          const id = this.int();
          const n = this.atom();
          this.phrases.set(id, n);
          return n;
        }
        case "(": {
          this.next();
          const a = this.expr();
          const op = this.binaryOp();
          if (op) {
            this.next();
            const b = this.expr();
            this.expect(")");
            return this.node(BINARY_TYPE.get(op)!, 0, [a, b]);
          }
          this.expect(")");
          return a;
        }
        case "!":
          this.next();
          return this.node(Kind.not, 0, [this.primary()]);
        case "@":
          return this.canonical().node;
        default:
          throw new Error(`unexpected '${t.v}' (token ${this.i})`);
      }
    }
    if (t.k === "num") {
      this.next();
      return this.node(Kind.integer, Number(t.v));
    }
    if (t.k === "str") {
      this.next();
      return this.node(Kind.string, 0, [], t.v);
    }
    if (t.k === "eof") throw new Error("unexpected end of text");
    this.next();
    return this.identExpr(t.v);
  }

  private identExpr(name: string): ScriptNode {
    const call = this.is("(") || this.is("#") || this.peek().k === "str";
    if (!call || name === "this") {
      switch (name) {
        case "this":
          return this.node(Kind.objectRef);
        case "true":
          return this.node(Kind.alwaysTrue);
        case "TRUE":
          return this.node(Kind.integer, -11111);
        case "FALSE":
          return this.node(Kind.integer, -11110);
        case "iT":
          return this.node(Kind.intVar, -1);
        case "oT":
          return this.node(Kind.objectRef, -1);
      }
      const m = /^(i|s|o|list|Class)(_?)(\d+)$/.exec(name);
      if (m)
        return this.node(
          {
            i: Kind.intVar,
            s: Kind.stringVar,
            o: Kind.objectRef,
            list: Kind.varDecl,
            Class: Kind.scope,
          }[m[1]]!,
          (m[2] ? -1 : 1) * Number(m[3]),
        );
    }
    if (name === "call" && this.peek().k === "id" && this.is("(", 1)) {
      const method = this.ident();
      return this.node(
        Kind.call,
        0,
        [this.node(Kind.block, 0, this.args())],
        method,
      );
    }
    const func = FUNC_TYPE.get(name);
    if (func !== undefined && call) return this.generic(func).node;
    const host =
      USERFUNC_ID.get(name) ??
      (/^userFunc(\d+)$/.test(name) ? Number(name.slice(8)) : undefined);
    if (host !== undefined && this.is("("))
      return this.node(Kind.userFunc, host, [
        this.node(Kind.block, 0, this.args()),
      ]);
    if (call) {
      // inline phrase call: Name(i3 = x), Name#12(...), phrase12(...)
      let id: number | undefined;
      if (this.is("#")) {
        this.next();
        id = this.int();
      } else
        id = /^phrase(\d+)$/.test(name)
          ? Number(name.slice(6))
          : this.names.get(name);
      if (id === undefined) throw new Error(`unknown name ${name}`);
      this.expect("(");
      const assigns: ScriptNode[] = [];
      while (!this.is(")")) {
        const target = this.primary();
        this.expect("=");
        assigns.push(this.node(Kind.assign, 0, [target, this.expr()]));
        if (!this.eat(",")) break;
      }
      this.expect(")");
      return this.node(Kind.inlineCall, id, [
        this.node(Kind.block, 0, assigns),
      ]);
    }
    throw new Error(`unknown name ${name} (token ${this.i})`);
  }
}

// ---- reading -------------------------------------------------------------------------------------------------------------------
/** Unique method names -> phrase id, from the `#12 rule Name` headers of a text (a name used by two phrases is only written `Name#id`). */
const namesOf = (text: string): Map<string, number> => {
  const seen = new Map<string, number | null>();
  for (const m of text.matchAll(/#(\d+)\s+rule\s+([A-Za-z_]\w*)\s*[\[(]/g))
    seen.set(m[2], seen.has(m[2]) ? null : Number(m[1]));
  return new Map([...seen].filter((e): e is [string, number] => e[1] !== null));
};

/** Reads the text form back into what `parseRtqGen` returns. Tops carry no file offsets (the text has none). */
export const parseRtqText = (text: string): RtqGen => {
  const parser = new Parser(text, namesOf(text));
  const { header, tops } = parser.parseFile();
  const count = Math.max(-1, ...parser.phrases.keys()) + 1;
  const phrases: ScriptNode[] = [];
  for (let id = 0; id < count; id++) {
    const rule = parser.phrases.get(id);
    if (!rule) throw new Error(`script text has no phrase ${id}`);
    phrases.push(rule);
  }
  const gen: RtqGen = {
    header,
    tops: tops.map((node) => ({ offset: 0, node })),
    phrases,
  };
  for (const top of gen.tops) fixLoanReserveCheck(top.node);
  return gen;
};

// ---- writing -------------------------------------------------------------------------------------------------------------------
export const sameNode = (a: ScriptNode, b: ScriptNode): boolean =>
  a.type === b.type &&
  a.value === b.value &&
  a.text === b.text &&
  a.children.length === b.children.length &&
  a.children.every((c, i) => sameNode(c, b.children[i]));

const str = (s: string): string =>
  s.includes('"') && !s.includes("'") && !/[\n\r\\]/.test(s)
    ? `'${s}'`
    : JSON.stringify(s);
const pad = (d: number) => "  ".repeat(d);
const plain = (n: ScriptNode) => n.value === 0 && n.text === undefined;

export const printRtqText = (gen: RtqGen): string => {
  const methodName = new Map<number, string>();
  const scan = (n: ScriptNode): void => {
    if (n.type === Kind.methodDecl && n.text && IDENT.test(n.text))
      methodName.set(n.value, n.text);
    n.children.forEach(scan);
  };
  gen.tops.forEach((t) => scan(t.node));
  const idsOf = new Map<ScriptNode, number[]>(); // phrase ids of a rule (two phrases can share one rule)
  gen.phrases.forEach((n, id) => idsOf.set(n, [...(idsOf.get(n) ?? []), id]));
  /** The name a rule is written under: the method name of its last phrase id (the parser reads the name next to the last `#id`). */
  const headerName = (n: ScriptNode): string | undefined => {
    const ids = idsOf.get(n);
    return ids ? methodName.get(ids[ids.length - 1]) : undefined;
  };
  const nameCount = new Map<string, number>();
  idsOf.forEach((_, n) => {
    const nm = headerName(n);
    if (nm) nameCount.set(nm, (nameCount.get(nm) ?? 0) + 1);
  });
  const names = new Map<string, number>(); // what the parser will resolve a bare name to
  idsOf.forEach((ids, n) => {
    const nm = headerName(n);
    if (nm && nameCount.get(nm) === 1) names.set(nm, ids[ids.length - 1]);
  });
  const RESERVED =
    /^(i|s|o|list|Class|phrase|userFunc)\d+$|^(this|true|TRUE|FALSE|iT|oT|call|header|if|else|while|for|switch|case|default|return|stop|emit|on|onceUntil|with|method|attr|rule|step|in|inherits)$/;
  const callName = (id: number): string => {
    const nm = methodName.get(id);
    if (!nm || FUNC_TYPE.has(nm) || USERFUNC_ID.has(nm) || RESERVED.test(nm))
      return `phrase${id}`;
    return names.get(nm) === id ? nm : `${nm}#${id}`;
  };

  const verify = (src: string, n: ScriptNode): boolean => {
    try {
      const p = new Parser(src, names);
      const back = p.stmt();
      return p.atEof && sameNode(back, n);
    } catch {
      return false;
    }
  };

  const canon = (n: ScriptNode): string =>
    `@${kindName(n.type)}${n.value ? `#${n.value}` : ""}${n.text !== undefined ? ` ${str(n.text)}` : ""}`;

  const id = (v: number) => (v < 0 ? `_${-v}` : String(v)); // negative ids: i_2
  const ref = (n: ScriptNode): string | null => {
    if (n.children.length || n.text !== undefined) return null;
    switch (n.type) {
      case Kind.intVar:
        return n.value === -1 ? "iT" : `i${id(n.value)}`;
      case Kind.stringVar:
        return `s${id(n.value)}`;
      case Kind.objectRef:
        return n.value === 0
          ? "this"
          : n.value === -1
            ? "oT"
            : `o${id(n.value)}`;
      case Kind.scope:
        return `Class${id(n.value)}`;
      case Kind.varDecl:
        return `list${id(n.value)}`;
      default:
        return null;
    }
  };

  const expr = (n: ScriptNode): string =>
    sugarExpr(n) ??
    `${canon(n)}${n.children.length ? `(${n.children.map(expr).join(", ")})` : ""}`;

  const sugarExpr = (n: ScriptNode): string | null => {
    const c = n.children;
    const r = ref(n);
    if (r) return r;
    switch (n.type) {
      case Kind.integer:
        return c.length || n.text !== undefined
          ? null
          : n.value === -11111
            ? "TRUE"
            : n.value === -11110
              ? "FALSE"
              : String(n.value);
      case Kind.string:
        return c.length || n.value ? null : str(n.text ?? "");
      case Kind.alwaysTrue:
        return plain(n) && !c.length ? "true" : null;
      case Kind.not:
        return plain(n) && c.length === 1 ? `!${expr(c[0])}` : null;
      case Kind.attrGet:
        return n.value === 0 && c.length === 1 && n.text && IDENT.test(n.text)
          ? `${expr(c[0])}.${n.text}`
          : null;
      case Kind.userFunc:
        return USERFUNC_NAMES[n.value] &&
          n.text === undefined &&
          c.length === 1 &&
          c[0].type === Kind.block &&
          plain(c[0])
          ? `${USERFUNC_NAMES[n.value]}(${c[0].children.map(expr).join(", ")})`
          : null;
      case Kind.call:
        return n.value === 0 &&
          n.text &&
          IDENT.test(n.text) &&
          c.length === 1 &&
          c[0].type === Kind.block &&
          plain(c[0])
          ? `call ${n.text}(${c[0].children.map(expr).join(", ")})`
          : null;
      case Kind.inlineCall: {
        const blk = c[0];
        if (
          n.text !== undefined ||
          c.length !== 1 ||
          blk.type !== Kind.block ||
          !plain(blk) ||
          !blk.children.every(
            (a) =>
              a.type === Kind.assign && plain(a) && a.children.length === 2,
          )
        )
          return null;
        return `${callName(n.value)}(${blk.children.map((a) => `${expr(a.children[0])} = ${expr(a.children[1])}`).join(", ")})`;
      }
      default:
    }
    if (BINARY[n.type] && plain(n) && c.length === 2)
      return `(${expr(c[0])} ${BINARY[n.type]} ${expr(c[1])})`;
    const fn = FUNC_NAMES[n.type];
    if (fn)
      return `${fn}${n.value ? `#${n.value}` : ""}${n.text !== undefined ? ` ${str(n.text)}` : ""}(${c.map(expr).join(", ")})`;
    return null;
  };

  const cond = (n: ScriptNode): string =>
    BINARY[n.type] && plain(n) && n.children.length === 2
      ? `${expr(n.children[0])} ${BINARY[n.type]} ${expr(n.children[1])}`
      : expr(n);

  const lines = (n: ScriptNode, d: number): string[] => {
    const attempts = [() => sugar(n, d), () => canonStmt(n, d)];
    for (const attempt of attempts) {
      let out: string[] | null;
      try {
        out = attempt();
      } catch {
        continue;
      }
      if (out && verify(out.join("\n"), n)) return out;
    }
    throw new Error(`cannot print node kind ${n.type}`);
  };
  const body = (n: ScriptNode | undefined, d: number): string[] =>
    n ? lines(n, d) : [];
  const inline = (n: ScriptNode): string =>
    lines(n, 0)
      .map((l) => l.trim())
      .join(" ");
  const head = (d: number, text: string, tail: ScriptNode): string[] => {
    const b = lines(tail, d);
    return [`${pad(d)}${text} ${b[0].trimStart()}`, ...b.slice(1)];
  };

  const canonStmt = (n: ScriptNode, d: number): string[] => {
    const prefix = `${pad(d)}${n.type === Kind.rule ? (idsOf.get(n) ?? []).map((id) => `#${id} `).join("") : ""}`;
    return n.children.length
      ? [
          `${prefix}${canon(n)} {`,
          ...n.children.flatMap((c) => lines(c, d + 1)),
          `${pad(d)}}`,
        ]
      : [`${prefix}${canon(n)};`];
  };

  const sugar = (n: ScriptNode, d: number): string[] | null => {
    const c = n.children;
    const p = pad(d);
    const textless = n.text === undefined;
    switch (n.type) {
      case Kind.block:
        if (!plain(n)) return null;
        if (
          c.length === 3 &&
          c[0].type === Kind.enterObject &&
          c[2].type === Kind.leaveObject &&
          c[0].children.length === 1 &&
          plain(c[0]) &&
          plain(c[2]) &&
          !c[2].children.length
        ) {
          return head(d, `with (${expr(c[0].children[0])})`, c[1]);
        }
        return c.length
          ? [`${p}{`, ...c.flatMap((k) => lines(k, d + 1)), `${p}}`]
          : [`${p}{ }`];
      case Kind.ifThenElse: {
        if (!plain(n) || c.length < 2 || c.length > 3) return null;
        const then = lines(c[1], d);
        const out = [
          `${p}if (${cond(c[0])}) ${then[0].trimStart()}`,
          ...then.slice(1),
        ];
        if (c[2]) {
          const rest = lines(c[2], d);
          out[out.length - 1] += ` else ${rest[0].trimStart()}`;
          out.push(...rest.slice(1));
        }
        return out;
      }
      case Kind.whileLoop:
        if (!textless) return null;
        if (n.value === 0) {
          if (c.length !== 3) return null;
          const step =
            c[1].type === Kind.block && plain(c[1]) && !c[1].children.length
              ? null
              : c[1];
          const b = lines(c[2], d);
          const out = [
            `${p}while (${cond(c[0])}) ${b[0].trimStart()}`,
            ...b.slice(1),
          ];
          if (step) {
            const s = lines(step, d);
            out[out.length - 1] += ` step ${s[0].trimStart()}`;
            out.push(...s.slice(1));
          }
          return out;
        }
        if (c.length !== 5) return null;
        return head(
          d,
          `for#${n.value} (${expr(c[0])} = ${expr(c[1])}; ${cond(c[2])}; ${inline(c[3])})`,
          c[4],
        );
      case Kind.switchOn: {
        if (
          !plain(n) ||
          c.length < 2 ||
          c.length > 3 ||
          c[1].type !== Kind.block ||
          !plain(c[1])
        )
          return null;
        const out = [`${p}switch (${expr(c[0])}) {`];
        for (const g of c[1].children) {
          if (
            g.type !== Kind.caseGroup ||
            !plain(g) ||
            g.children.length !== 2 ||
            g.children[0].type !== Kind.block ||
            !plain(g.children[0])
          )
            return null;
          out.push(
            ...head(
              d + 1,
              `case ${g.children[0].children.map(expr).join(", ")}:`,
              g.children[1],
            ),
          );
        }
        if (c[2]) out.push(...head(d + 1, "default:", c[2]));
        return [...out, `${p}}`];
      }
      case Kind.returnStatement:
        return plain(n) && !c.length ? [`${p}return;`] : null;
      case Kind.stopRule:
        return plain(n) && !c.length ? [`${p}stop;`] : null;
      case Kind.returnValue:
        return plain(n) && c.length === 1
          ? [`${p}return ${expr(c[0])};`]
          : null;
      case Kind.emitEvent:
        return plain(n) && c.length === 1 ? [`${p}emit ${expr(c[0])};`] : null;
      case Kind.assign:
        return plain(n) && c.length === 2 && ref(c[0])
          ? [`${p}${expr(c[0])} = ${expr(c[1])};`]
          : null;
      case Kind.compoundAssign:
        return textless && c.length === 2 && ref(c[0]) && COMPOUND[n.value]
          ? [`${p}${expr(c[0])} ${COMPOUND[n.value]}= ${expr(c[1])};`]
          : null;
      case Kind.attrSet:
        return n.value === 0 && c.length === 2 && n.text && IDENT.test(n.text)
          ? [`${p}${expr(c[0])}.${n.text} = ${expr(c[1])};`]
          : null;
      case Kind.compoundAttrAssign:
        return c.length === 2 &&
          n.text &&
          IDENT.test(n.text) &&
          COMPOUND[n.value]
          ? [`${p}${expr(c[0])}.${n.text} ${COMPOUND[n.value]}= ${expr(c[1])};`]
          : null;
      case Kind.attrDecl:
        return c.length === 2 &&
          n.text &&
          IDENT.test(n.text) &&
          ATTR_KIND[n.value]
          ? [
              `${p}attr ${expr(c[0])}.${n.text}: ${ATTR_KIND[n.value]} = ${expr(c[1])};`,
            ]
          : null;
      case Kind.inheritScope:
        return plain(n) && c.length === 2
          ? [`${p}${expr(c[0])} inherits ${expr(c[1])};`]
          : null;
      case Kind.methodDecl:
        return c.length === 2 &&
          c[1].type === Kind.rule &&
          plain(c[1]) &&
          !c[1].children.length &&
          n.text &&
          IDENT.test(n.text)
          ? [`${p}method ${n.text} in ${expr(c[0])} = ${callName(n.value)};`]
          : null;
      case Kind.onTrigger: {
        if (!textless || c.length < 3) return null;
        return head(
          d,
          `on${n.value ? `#${n.value}` : ""} (${[c[0], ...c.slice(2)].map(expr).join(", ")})`,
          c[1],
        );
      }
      case Kind.onceUntilEvent:
        return textless && c.length >= 1 && c.length <= 2
          ? head(
              d,
              `onceUntil${n.value ? `#${n.value}` : ""} (${c[1] ? expr(c[1]) : ""})`,
              c[0],
            )
          : null;
      case Kind.rule: {
        if (
          !textless ||
          c.length !== 2 ||
          c[0].type !== Kind.block ||
          c[1].type !== Kind.block ||
          !plain(c[0]) ||
          !plain(c[1])
        )
          return null;
        const nm = headerName(n);
        const out = [
          `${p}${(idsOf.get(n) ?? []).map((id) => `#${id} `).join("")}rule${nm && !RESERVED.test(nm) ? ` ${nm}` : ""}${n.value ? `[${n.value}]` : ""}(${c[1].children.map(expr).join(", ")}) {`,
        ];
        for (const s of c[0].children) out.push(...lines(s, d + 1));
        return [...out, `${p}}`, ""];
      }
      default: {
        const e = sugarExpr(n);
        return e ? [`${p}${e};`] : null;
      }
    }
  };

  const out = [
    "// AI script of Remember Tomorrow (replaces rtq.gen and rtq.pht). C-like pseudo-code in a plain-text .rtq file (associate it with C or Rust highlighting in your IDE); it is read by engine/ai/vm/rtqtext.ts, never run as JS.",
    "// Syntax overview: see the header of src/engine/ai/vm/rtqtext.ts. `#12 rule Name(...)` = phrase 12 (rtq.pht), `@kind` = a node kind without a readable form.",
    `header ${gen.header.join(" ")};`,
    "",
  ];
  gen.tops.forEach((t, i) => {
    out.push(`// ---- top-level tree ${i} ----`);
    // the root block holds the rules: written as a block, one rule per statement
    out.push(...lines(t.node, 0), "");
  });
  return out.join("\n");
};
