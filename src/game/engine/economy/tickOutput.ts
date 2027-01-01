// Port of modules/economy/tick_output.c tick_planet_output (phase 5c-1 of 00425730, asm 00425df7..0042606d): the per-planet production pass.
// Numeric rules of the original (kept exactly):
//  - plain JS numbers everywhere (user decision 2026-12-13): the native float32 stores are NOT emulated; save/scenario floats are decoded to numbers on load
//  - int results use _ftol (truncate toward zero; out of range or NaN gives 0x80000000) -> ftol()
// Field names carry the native struct offset (planet +0x48 = f48, ...) until Stage 1 names them.
import type { Star } from "../ai/model";

export const ftol = (v: number): number => (v > -2147483649 && v < 2147483648 ? Math.trunc(v) | 0 : -2147483648);

// cost-list node: kind / float amount, singly linked in the original; an array here (first element is the list head)
import type { ShipGroup } from "../ai/model";
export type CostNode = { kind: number; amt: number };
// item +4 type, +0x10 cost list (null = no list). Ship items (type >= 0x6f) made by the planner also carry +8 value, the +0x14 sub-list
// (nodes +0 kind, +4 float amount; head first) and the low word at +0 (`mark`, set by the stock-sharing phase).
export type SubNode = { kind: number; amt: number };
export type Item = {
  type: number;
  costs: CostNode[] | null;
  w8?: number;
  sub?: SubNode[];
  mark?: number;
  ship?: ShipGroup;
  shipName?: string;
  /** Not native: a player's ship order the tick did not pay this month because an enemy fleet sits at the star (the queue shows it as paused). */
  paused?: boolean;
};

// The planet is the native 0x100-byte record, kept as one plain number per 4-byte slot and addressed by the native offset (planet +0x48 = food ...):
// the stock floats at +0x34 + 4 * kind overlap the named fields (kind 5 is the food at +0x48, kind 6 is +0x4c, kind 7 is +0x50, kind 8 is +0x54, kind 10..12 are +0x5c/+0x60/+0x64).
// No int/float aliasing of the same bytes and no float32 rounding (user decision 2026-12-13): getI / getF read the same slot, setI truncates to int32.
const INT_SLOTS = new Set([
  0x00,
  0x04,
  0x08,
  0x0c,
  0x64,
  0x68,
  0x6c,
  0x70,
  0x74,
  0x78,
  ...Array.from({ length: 12 }, (_, k) => 0x7c + 4 * k),
]);
/** Whether the native record holds an int32 (else a float32) at this offset: used only to decode native record bytes. */
export const isIntSlot = (off: number): boolean => INT_SLOTS.has(off);
const HOUSING_KIND = 7;
/** What the idle planner did last on a planet: nothing, queued an item (the next idle pass clears it), or waits for stock to pay for the kind in plannerKind. */
export type PlannerState = "idle" | "queued" | "waiting";
const PLANNER_STATES: readonly PlannerState[] = ["idle", "queued", "waiting"];
export class EconPlanet {
  readonly slots = new Float64Array(0x40);
  incomeHistory: number[][] = []; // planetRate at the start of each of the last ticks, oldest first, at most INCOME_WINDOW_MONTHS (not in the native record, not saved)
  items: Item[] = []; // +0x58 list head (kept out of the byte record)
  getF = (off: number) => this.slots[off >> 2];
  setF = (off: number, v: number) => {
    this.slots[off >> 2] = v;
  };
  getI = (off: number) => this.slots[off >> 2];
  setI = (off: number, v: number) => {
    this.slots[off >> 2] = v | 0;
  };
  constructor(
    init: {
      empire?: number;
      floats?: Record<number, number>;
      ints?: Record<number, number>;
      items?: Item[];
    } = {},
  ) {
    if (init.empire !== undefined) {
      this.empire = init.empire;
    }
    for (const [o, v] of Object.entries(init.floats ?? {})) {
      this.setF(Number(o), v);
    } // keyed by native offset: the test fixtures are
    for (const [o, v] of Object.entries(init.ints ?? {})) {
      this.setI(Number(o), v);
    }
    this.items = init.items ?? [];
  }
  // Named fields of the native record (the offset is in the comment; getF / getI stay for the code that still addresses slots by offset).
  get type(): number {
    return this.slots[0x08 >> 2];
  } // +0x08 planet type (index into the type-record table)
  set type(v: number) {
    this.slots[0x08 >> 2] = v | 0;
  }
  get empire(): number {
    return this.slots[0x0c >> 2];
  } // +0x0c owner empire (9 = none)
  set empire(v: number) {
    this.slots[0x0c >> 2] = v | 0;
  }
  /** +0x10 + 4 * kind: the type's per-kind growth floats (grow toward the type's caps each month). */
  typeStat = (kind: number): number => this.slots[(0x10 >> 2) + kind];
  setTypeStat = (kind: number, v: number): void => {
    this.slots[(0x10 >> 2) + kind] = v;
  };
  /** +0x34 + 4 * kind: the stock of a resource kind (kind 5 overlaps `food`, 6 `reserve`, 7 `freeStock`, 8 `production`, 10..12 `population` / `research` / `deficit`). */
  stock = (kind: number): number => this.slots[(0x34 >> 2) + kind];
  setStock = (kind: number, v: number): void => {
    this.slots[(0x34 >> 2) + kind] = v;
  };
  get food(): number {
    return this.slots[0x48 >> 2];
  } // +0x48 food stock (kind 5)
  set food(v: number) {
    this.slots[0x48 >> 2] = v;
  }
  get reserve(): number {
    return this.slots[0x4c >> 2];
  } // +0x4c
  set reserve(v: number) {
    this.slots[0x4c >> 2] = v;
  }
  get freeStock(): number {
    return this.slots[0x50 >> 2];
  } // +0x50 stock the planet spends on buildings and ships (kind 7)
  set freeStock(v: number) {
    this.slots[0x50 >> 2] = v;
  }
  get production(): number {
    return this.slots[0x54 >> 2];
  } // +0x54 factory work of the month
  set production(v: number) {
    this.slots[0x54 >> 2] = v;
  }
  get population(): number {
    return this.slots[0x5c >> 2];
  } // +0x5c
  set population(v: number) {
    this.slots[0x5c >> 2] = v;
  }
  get research(): number {
    return this.slots[0x60 >> 2];
  } // +0x60 laboratory work (specialists)
  set research(v: number) {
    this.slots[0x60 >> 2] = v;
  }
  get deficit(): number {
    return this.slots[0x64 >> 2];
  } // +0x64 int food deficit
  set deficit(v: number) {
    this.slots[0x64 >> 2] = v | 0;
  }
  get automatonMode(): number {
    return this.slots[0x68 >> 2];
  } // +0x68 int: the automaton's project mode (0 = none)
  set automatonMode(v: number) {
    this.slots[0x68 >> 2] = v | 0;
  }
  get automatonStep(): number {
    return this.slots[0x6c >> 2];
  } // +0x6c int
  set automatonStep(v: number) {
    this.slots[0x6c >> 2] = v | 0;
  }
  get plannerState(): PlannerState {
    return PLANNER_STATES[this.slots[0x70 >> 2]];
  } // +0x70 int, stored as the index in PLANNER_STATES
  set plannerState(v: PlannerState) {
    this.slots[0x70 >> 2] = PLANNER_STATES.indexOf(v);
  }
  get plannerKind(): number {
    return this.slots[0x74 >> 2];
  } // +0x74 int: the kind the planner waits for
  set plannerKind(v: number) {
    this.slots[0x74 >> 2] = v | 0;
  }
  /** +0x7c + 4 * kind: how many items of the kind the planet may have queued. */
  kindCap = (kind: number): number => this.slots[(0x7c >> 2) + kind];
  setKindCap = (kind: number, v: number): void => {
    this.slots[(0x7c >> 2) + kind] = v | 0;
  };
  get housing(): number {
    return this.kindCap(HOUSING_KIND);
  } // +0x98 int: the cap of kind 7, which the housing sum of a foreign planet reads
  set housing(v: number) {
    this.setKindCap(HOUSING_KIND, v);
  }
  get owner(): number {
    return this.empire;
  }
  set owner(v: number) {
    this.empire = v;
  }
  // The AI reads the planet through the galaxy model (ai/model.ts PlanetMods): this object IS that planet record, no copy to keep in sync.
  star!: Star; // the star the planet orbits; set by the engine when it builds the galaxy
  integration?: { owner: number; until: number; autonomy: boolean };
  declare relic?: boolean;
  planetId = -1; // the id of the planet in the UI and command lists (scenario file order, extra planets after it)
  nativeIndex = 0; // position in the native planet array (reverse star order); the economy and the AI scan planets in this order
  get prodMod(): number {
    return this.slots[0xac >> 2];
  } // +0xac
  set prodMod(v: number) {
    this.slots[0xac >> 2] = v;
  }
  get sciMod(): number {
    return this.slots[0xb0 >> 2];
  } // +0xb0
  set sciMod(v: number) {
    this.slots[0xb0 >> 2] = v;
  }
  get popMod(): number {
    return this.slots[0xb4 >> 2];
  } // +0xb4
  set popMod(v: number) {
    this.slots[0xb4 >> 2] = v;
  }
  get stock48(): number {
    return this.food;
  }
  set stock48(v: number) {
    this.food = v;
  }
  get stock50(): number {
    return this.freeStock;
  }
  set stock50(v: number) {
    this.freeStock = v;
  }
  get stock5c(): number {
    return this.population;
  }
  set stock5c(v: number) {
    this.population = v;
  }
  get queue(): number[] {
    return this.items.map((it) => it.type);
  }
  /** Decode the native record bytes (ints and float32 as the exe stores them) into plain numbers. */
  static decode(rec: Uint8Array, items: Item[] = []): EconPlanet {
    const e = new EconPlanet({ items });
    const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    for (let off = 0; off + 4 <= Math.min(rec.length, 0x100); off += 4) {
      e.slots[off >> 2] = isIntSlot(off) ? dv.getInt32(off, true) : dv.getFloat32(off, true);
    }
    return e;
  }
  /** The native record bytes (0xb8 of them) in the snapshot format: ints as int32, the rest rounded to float32 at this boundary only. */
  encode(): Uint8Array {
    const out = new Uint8Array(0xb8);
    const dv = new DataView(out.buffer);
    for (let off = 0; off < 0xb8; off += 4) {
      if (isIntSlot(off)) {
        dv.setInt32(off, this.slots[off >> 2], true);
      } else {
        dv.setFloat32(off, this.slots[off >> 2], true);
      }
    }
    return out;
  }
}

/** Item types per empire row of loIdx / hiIdx (and per li row of itemAmt). */
// Factory work and the five non-food resources are separate output streams.
export const integrationRate = (p: EconPlanet, kind: number) => {
  if (!p.integration) {
    return 1;
  }
  if (kind === 8) {
    return 0.75;
  }
  return kind >= 0 && kind < 5 ? 0.85 : 1;
};

const outputRate = (p: EconPlanet, kind: number) =>
  integrationRate(p, kind) * (p.relic && kind >= 0 && kind < 6 ? 2 : 1);

export const PER_EMPIRE = 12;
/** Values per li row of loVal / hiVal / work / subAmt. */
export const PER_LI = 0x6c;

export type TickOutTables = {
  loIdx: Int32Array; // DAT_00509b90: index type + empire * PER_EMPIRE, for item types below 0x6f
  loVal: Float64Array; // DAT_00509fa0: index loIdx[..] * PER_LI + type
  hiIdx: Int32Array; // DAT_005099d4: types 0x6f and up
  hiVal: Float64Array; // DAT_00509de4
  prodB: Float64Array; // DAT_0050abd0: index empire * 9 + kind
  prov: { total: number }[]; // DAT_005e1340: one int total per empire below 9
  scale: number; // DAT_0050aaa4 (float)
};

/** Adds up what the finished items of the planet make this tick, while the item cost stays within the planet's capacity f5c (items beyond it count nothing):
 *  stock and per-empire production (prodB) by kind, the laboratory research (+0x60), factory work (+0x54) and the food-kind total that sizes the growth limit. Returns that total (sum5). */
const collectItemOutput = (t: TickOutTables, p: EconPlanet): number => {
  const F = p.getF,
    S = p.setF;
  const emp0 = p.empire;
  let q = ftol(F(0x5c));
  let sum5 = 0;
  S(0x60, 0);
  for (const item of p.items) {
    const nodes = item.costs;
    const has = nodes !== null && nodes.length > 0;
    if (has) {
      const type = item.type;
      const f =
        type < 0x6f
          ? t.loVal[t.loIdx[type + emp0 * PER_EMPIRE] * PER_LI + type]
          : t.hiVal[t.hiIdx[type + emp0 * PER_EMPIRE] * PER_LI + type];
      q = ftol(q - f);
    }
    if (q < 0 || !has) {
      continue;
    }
    for (const { kind, amt: base } of nodes!) {
      const amt = base * outputRate(p, kind);
      const st = 0x34 + kind * 4; // stock slot of this kind (overlaps the named fields)
      if (kind === 5) {
        sum5 = ftol(sum5 + amt);
      }
      if (kind === -1) {
        S(0x60, amt + F(0x60));
      } else if (kind === 6) {
        if (amt <= F(0x50)) {
          S(0x50, F(0x50) - amt);
          S(st, amt + F(st));
        } else {
          S(0x4c, F(0x4c) + F(0x50));
          S(0x50, 0);
        }
      } else if (kind < 6) {
        const i = emp0 * 9 + kind;
        S(st, amt + F(st));
        t.prodB[i] = t.prodB[i] + amt;
      } else if (kind === 8) {
        S(0x54, amt * F(0xac) + F(0x54));
      } else {
        S(st, amt + F(st));
      }
    }
  }
  return sum5;
};

/** How many months the income-rate change on the economy screen looks back. */
export const INCOME_WINDOW_MONTHS = 12;

/** What the planet's finished items add to each resource kind 0..5 per tick (the same capacity rule as collectItemOutput, nothing is changed): the income rate the economy screen shows. */
export const itemIncome = (t: TickOutTables, p: EconPlanet): number[] => {
  const out = [0, 0, 0, 0, 0, 0];
  let q = ftol(p.getF(0x5c));
  for (const item of p.items) {
    const nodes = item.costs;
    if (nodes === null || nodes.length === 0) {
      continue;
    }
    const type = item.type;
    const f =
      type < 0x6f
        ? t.loVal[t.loIdx[type + p.empire * PER_EMPIRE] * PER_LI + type]
        : t.hiVal[t.hiIdx[type + p.empire * PER_EMPIRE] * PER_LI + type];
    q = ftol(q - f);
    if (q < 0) {
      continue;
    }
    for (const { kind, amt } of nodes) {
      if (kind >= 0 && kind < 6) {
        out[kind] += amt * outputRate(p, kind);
      }
    }
  }
  return out;
};

/** The planet's net rate of each kind 0..5 per tick: what its finished items add (itemIncome) less what it spends every month by itself,
 *  the provisions (kind 5) its population eats (settleFood: ftol of the capacity +0x5c). Fleet upkeep is paid by the empire, not the planet. */
export const planetRate = (t: TickOutTables, p: EconPlanet): number[] => {
  const out = itemIncome(t, p);
  out[5] -= ftol(p.population);
  return out;
};

/** How much the net rate of each kind 0..5 changed per month over the remembered window (up to a year): (rate now - rate at the oldest remembered tick start) / months between them. */
export const incomeChangePerMonth = (t: TickOutTables, p: EconPlanet): number[] => {
  const now = planetRate(t, p);
  const old = p.incomeHistory[0];
  return old ? now.map((v, k) => (v - (old[k] ?? 0)) / p.incomeHistory.length) : now.map(() => 0);
};

/** The planet grows (stock f50 and capacity f5c by r) while the food total `sum5` is below its capacity; an AI planet's total comes from its +0x98 count, at least 2000. */
const growPlanet = (p: EconPlanet, t: TickOutTables, localEmpire: number, sum5In: number): void => {
  const F = p.getF,
    S = p.setF;
  let r = (F(0x5c) / 600.0) * F(0xb4);
  if (r <= 0) {
    r = 1;
  } // kept when above 0 or unordered (NaN)
  let sum5 = sum5In;
  if (p.empire !== localEmpire) {
    sum5 = ftol(p.housing * t.scale + 500.0);
  }
  if (sum5 < 2000) {
    sum5 = 2000;
  }
  if (sum5 > F(0x5c) && 20000 > F(0x5c)) {
    S(0x50, r + F(0x50));
    S(0x5c, r + F(0x5c));
  }
};

/** The planet's food store pays `need` (the capacity f5c from before this tick's growth); what it cannot cover becomes the deficit (+0x64). */
const settleFood = (p: EconPlanet, need: number): void => {
  const F = p.getF,
    S = p.setF;
  if (!(need <= F(0x48))) {
    p.deficit = ftol(need - F(0x48));
    S(0x48, 0);
  } else {
    S(0x48, F(0x48) - need);
    p.deficit = 0;
  }
};

export function tickPlanetOutput(t: TickOutTables, planets: EconPlanet[], localEmpire: number): void {
  for (const p of planets) {
    const sum5 = collectItemOutput(t, p);
    const emp = p.empire;
    if (emp >= 9) {
      continue;
    }
    const research = ftol(p.sciMod * p.research);
    p.research = research;
    t.prov[emp].total = ftol(research + t.prov[emp].total);
    const need = ftol(p.population);
    growPlanet(p, t, localEmpire, sum5);
    settleFood(p, need);
  }
}
