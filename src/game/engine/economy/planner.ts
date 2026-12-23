// Port of the idle planner g_00423800 (modules/c03_shipclass/fn_00423800.c) and its need table g_004231f0
// (modules/newgame/update_galaxy_data.c). Called by the economy tick tail for every planet of an active empire that has no ship item.
// Decides what the planet builds next, pays for it out of f50 and appends a ship item (type 0x6f + kind) with its sub-list.
// Numeric note: the exe keeps intermediate results on the x87; here intermediates are doubles, stores to the planet record are float32.
// Hooks the engine fills in (PlannerData): `aiShipToBuild` = g_004230e0 + 004234c0 (the AI takes a planned ship for a non-local empire, shiporders.ts), `selectedPlanet` = the UI selection global of g_00422ef0.
import type { EconPlanet, Item, SubNode, TickOutTables } from "./tickOutput";
import type { EconTablesJson } from "./state";
import { PER_EMPIRE, PER_LI } from "./tickOutput";
import { ACADEMY_KIND, LABORATORY_KIND, PROJECT_ORDER_TYPE } from "./itemTypes";

const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));

/** The native item tables the planner and the project window read. li = loIdx[type + empire * PER_EMPIRE]. */
export type ItemTables = {
  loIdx: Int32Array; // DAT_00509b90
  subAmt: Float64Array; // DAT_00509e50: a ship's sub-list amounts, index kind * PER_EMPIRE + li * PER_LI + type
  loVal: Float64Array; // DAT_00509fa0: the price of an item type, index li * PER_LI + type
  work: Float64Array; // DAT_00509fd0: the work (production units) an item type needs, index li * PER_LI + type
  itemAmt: Float64Array; // DAT_0050aa88: what a building yields (its single cost node), index type + li * PER_EMPIRE
};

export type PlannerJson = {
  types: string[];
  consts: string;
  difficulty: number;
};
export type PlannerData = {
  tables: ItemTables;
  types: DataView[]; // planet-type records, 0x70 bytes
  consts: number[]; // _DAT_004e1bd4.. (5 floats): deducted per ship of an empire by the need table
  difficulty: number; // DAT_004dd17f
  localEmpire: number;
  freePaymentOf?: (empire: number) => boolean; // custom difficulty: AI projects of one empire get their missing stock for free; unset = difficulty > 1
  skillOf?: (empire: number) => number; // custom difficulty (ai/tuning.ts): the difficulty of one empire; unset = `difficulty`
  payMultiplierOf?: (empire: number) => number | undefined; // custom difficulty: the stock pay multiplier of one empire; undefined = the native one of its difficulty
  provIds?: number[]; // DAT_005097d0, per-empire provision ids (all 0 after New game)
  ships?: number[]; // ships per empire (fleet list length), 0 after New game
  selectedPlanet?: () => EconPlanet | undefined; // DAT_005b43c8 (UI selection), only the no-farm branch looks at it
  aiShipToBuild?: (p: EconPlanet) => boolean; // g_004230e0 + the order item (004234c0) for non-local empires: true when the planet took a planned ship
};

export function loadPlanner(t: EconTablesJson, j: PlannerJson, localEmpire: number): PlannerData {
  const consts = new Float32Array(unhex(j.consts).buffer); // decoded from the native image; held as plain numbers below
  return {
    tables: {
      loIdx: Int32Array.from(t.loIdx),
      subAmt: Float64Array.from(t.subAmt),
      loVal: Float64Array.from(t.loVal),
      work: Float64Array.from(t.work),
      itemAmt: Float64Array.from(t.itemAmt),
    },
    types: j.types.map((h) => new DataView(unhex(h).buffer)),
    consts: Array.from(consts),
    difficulty: j.difficulty,
    localEmpire,
  };
}

/** Academies use the laboratory's construction costs and worker allocation, with no research output. */
export function configureAcademy(m: ItemTables, output: TickOutTables, planets: EconPlanet[]): void {
  for (let e = 0; e < m.loIdx.length / PER_EMPIRE; e++) {
    const li = m.loIdx[e * PER_EMPIRE + LABORATORY_KIND];
    m.loIdx[e * PER_EMPIRE + ACADEMY_KIND] = li;
    output.loIdx[e * PER_EMPIRE + ACADEMY_KIND] = li;
    const lab = li * PER_LI + LABORATORY_KIND;
    const academy = li * PER_LI + ACADEMY_KIND;
    m.loVal[academy] = m.loVal[lab];
    output.loVal[academy] = m.loVal[lab];
    m.work[academy] = m.work[lab];
    for (let resource = 0; resource < 8; resource++) {
      const offset = resource * PER_EMPIRE;
      m.subAmt[offset + academy] = m.subAmt[offset + lab];
    }
    m.itemAmt[li * PER_EMPIRE + ACADEMY_KIND] = 0;
  }
  for (const p of planets) {
    p.setKindCap(ACADEMY_KIND, 1);
    for (const item of p.items) {
      if (item.type === ACADEMY_KIND) {
        item.costs = [{ kind: -1, amt: 0 }];
      }
    }
  }
}

// ---- g_004231f0: per-empire need table -------------------------------------------------------------------------------
export class NeedTables {
  rows = new Float64Array(90); // DAT_0050a908: empire * 9 + kind
  flags = new Uint8Array(90); // DAT_00509770: empire * 9 + kind, 1 = kind is short
  valid = false; // DAT_00509d9c cache bytes (cleared at the start of each tick)
}

export function computeNeed(n: NeedTables, planets: EconPlanet[], d: PlannerData): void {
  n.rows.fill(0);
  for (const p of planets) {
    const e = p.empire;
    n.rows[e * 9 + 5] = n.rows[e * 9 + 5] - p.population * 1.2;
    for (const it of p.items) {
      if (it.type >= 0x6f || !it.costs) {
        continue;
      }
      for (const c of it.costs) {
        if (c.kind >= 0) {
          n.rows[e * 9 + c.kind] = c.amt + n.rows[e * 9 + c.kind];
        }
      }
    }
  }
  (d.ships ?? []).forEach((count, e) => {
    for (let s = 0; s < count; s++) {
      for (let k = 0; k < 5; k++) {
        n.rows[e * 9 + k] = n.rows[e * 9 + k] - d.consts[k];
      }
    }
  });
  n.flags.fill(0);
  for (let e = 0; e < 10; e++) {
    for (let k = 0; k < 6; k++) {
      if (n.rows[e * 9 + k] <= 0) {
        n.flags[e * 9 + k] = 1;
      }
    }
  }
  n.valid = true;
}

// returns the kind the empire needs most (7 = food, 6 = too few planets..., -1 = none), see the priority below
export function needKind(n: NeedTables, planets: EconPlanet[], d: PlannerData, e: number): number {
  if (!n.valid) {
    computeNeed(n, planets, d);
  }
  if (n.flags[e * 9 + 5]) {
    return 7;
  }
  // DAT_005097d0 (provision ids per empire) are all 0 after New game: the "behind the player" test needs them
  if (
    (d.skillOf?.(e) ?? d.difficulty) !== 0 &&
    (d.provIds?.[e] ?? 0) < (d.provIds?.[d.localEmpire] ?? 0) &&
    planets.filter((q) => q.empire === e).length > 2
  ) {
    return 6;
  }
  if (n.flags[e * 9]) {
    return 4;
  }
  if (n.flags[e * 9 + 1]) {
    return 0;
  }
  if (n.flags[e * 9 + 2]) {
    return 2;
  }
  if (n.flags[e * 9 + 3]) {
    return 3;
  }
  if (n.flags[e * 9 + 4]) {
    return 1;
  }
  return -1;
}

// ---- g_00423800 --------------------------------------------------------------------------------------------------------
const trunc = Math.trunc;

export function newShipItem(p: EconPlanet, k: number, d: PlannerData): Item {
  const m = d.tables,
    e = p.empire;
  const li = m.loIdx[k + e * PER_EMPIRE];
  const sub: SubNode[] = [{ kind: 0, amt: m.subAmt[li * PER_LI + k] }];
  for (let kind = 1; kind < 7; kind++) {
    sub.unshift({
      kind,
      amt: m.subAmt[kind * PER_EMPIRE + li * PER_LI + k],
    });
  }
  sub.unshift({ kind: 8, amt: m.work[li * PER_LI + k] });
  return { type: k + 0x6f, costs: null, w8: li, sub, mark: 0 };
}
export const loVal = (m: ItemTables, k: number, e: number) => m.loVal[m.loIdx[k + e * PER_EMPIRE] * PER_LI + k];

const itemsOfKind = (p: EconPlanet, kind: number): number =>
  p.items.filter((it) => it.type === kind || it.type === kind + PROJECT_ORDER_TYPE).length;
/** The planet still has room for another item of the kind (planet ints[0x7c + 4k] is the cap). */
const underCap = (p: EconPlanet, kind: number): boolean => itemsOfKind(p, kind) < p.kindCap(kind);

/** Pays `cost` from the stock and queues the kind as a project order; the planner state 1 = "something was started". */
const payAndQueue = (p: EconPlanet, d: PlannerData, kind: number, cost: number): number => {
  p.freeStock = p.freeStock - cost;
  p.items.push(newShipItem(p, kind, d));
  p.plannerState = "queued";
  return 1;
};

/** The planner's last pick, when it could not pay (state 2, ints[0x74] = the kind it waits for): pays it as soon as the stock allows (keeping 10). */
const retryWaitingKind = (p: EconPlanet, d: PlannerData): number => {
  const kind = p.plannerKind;
  const cost = trunc(loVal(d.tables, kind, p.empire));
  if (p.freeStock - 10 < cost) {
    return 0;
  }
  if (underCap(p, kind)) {
    return payAndQueue(p, d, kind, cost);
  }
  p.plannerState = "idle";
  return 0;
};

/** Starts the picked kind: pays it when the stock covers cost + 10, otherwise remembers it (state 2) and waits. */
const startKind = (p: EconPlanet, d: PlannerData, kind: number): number => {
  if (!underCap(p, kind)) {
    p.plannerState = "idle";
    return 0;
  }
  const cost = trunc(loVal(d.tables, kind, p.empire));
  if (p.freeStock - 10 < cost) {
    p.plannerState = "waiting";
    p.plannerKind = kind;
    return 0;
  }
  return payAndQueue(p, d, kind, cost);
};

/** What the planet's finished items yield per resource (`yields`) and how many of each kind exist (`count`). */
type Holdings = { yields: Float64Array; count: Int32Array };
const holdingsOf = (p: EconPlanet): Holdings => {
  const yields = new Float64Array(9),
    count = new Int32Array(13);
  for (const it of p.items) {
    if (it.type >= PROJECT_ORDER_TYPE) {
      continue;
    }
    count[it.type]++;
    for (const c of it.costs ?? []) {
      if (c.kind >= 0) {
        yields[c.kind] = c.amt + yields[c.kind];
      }
    }
  }
  return { yields, count };
};

/** The production limit of the planet's automaton type (ints[0x68]); the types 2 and 4 also rewrite the laboratory count the later tests use. */
const automatonLimit = (p: EconPlanet, count: Int32Array): number => {
  const type = p.automatonMode;
  const limit = p.population;
  const customised = p.automatonStep - 1 + (type !== 0 ? 1 : 0) === 0 && (type - 1) >>> 0 < 4;
  if (!customised) {
    return limit;
  }
  if (type === 1) {
    return limit * 1.2;
  }
  if (type === 2) {
    count[6] = trunc(count[6] / 3);
    return limit * 0.5;
  }
  if (type === 3) {
    return limit * 4 + 2000;
  }
  count[6] = trunc(limit);
  return limit * 0.5;
};

/** LAB_00423f3b: the factory (kind 8) is picked instead of `kind` when its payback beats waiting. */
const factoryPaysBack = (p: EconPlanet, all: EconPlanet[], d: PlannerData, kind: number, q64: number): boolean => {
  const m = d.tables,
    e = p.empire;
  const factoryIndex = m.loIdx[8 + e * PER_EMPIRE];
  const work = m.work[m.loIdx[kind + e * PER_EMPIRE] * PER_LI + kind];
  const rate = p.production;
  const selected = d.selectedPlanet?.() ?? all[0];
  let wait = 0;
  if (selected) {
    const cost = trunc(m.loVal[m.loIdx[8 + selected.empire * PER_EMPIRE] * PER_LI + 8]);
    const stock = selected.freeStock - 10;
    if (!(cost <= stock)) {
      wait = (cost - stock) / (selected.population / 600);
    }
  }
  const a = m.loVal[factoryIndex * PER_LI + 20] / rate;
  const b = (work * q64) / (trunc(m.itemAmt[8 + factoryIndex * PER_EMPIRE]) + rate);
  return a + b + wait < (work * q64) / rate;
};

/** The resource kind (0..4, then 9) the planet builds next when nothing is needed, or null: kinds with the fewest items first, then the cheapest; the kind's type table gates it by what the planet already yields. */
const pickResourceKind = (p: EconPlanet, d: PlannerData, { yields, count }: Holdings, labs: number): number | null => {
  const I = p.getI;
  const m = d.tables,
    e = p.empire;
  const T = d.types[I(8)];
  const tf = (off: number) => T.getFloat32(off, true);
  const cost = (kind: number) => trunc(loVal(m, kind, e));
  const countOf = (kind: number) => (kind < 0 ? 0 : count[kind]);
  let best = -1,
    bestCost = -1;
  const take = (kind: number) => {
    best = kind;
    bestCost = cost(kind);
  };
  // kinds 1..3: take when the need is not met, the type allows it and it beats the current best
  const consider = (kind: number, capOff: number, tOff: number, yieldIdx: number) => {
    if (!(count[kind] < I(capOff))) {
      return;
    }
    if (tf(tOff) < yields[yieldIdx]) {
      return;
    }
    if (best !== -1) {
      const v = count[best];
      if (v <= count[kind] && !(v === count[kind] && cost(kind) < bestCost)) {
        return;
      }
    }
    take(kind);
  };
  if (count[0] < I(0x7c) && !(tf(0x2c) < yields[1])) {
    take(0);
  }
  consider(1, 0x80, 0x38, 4);
  consider(2, 0x84, 0x30, 2);
  consider(3, 0x88, 0x34, 3);
  let skipKind4 = true;
  if (count[4] < I(0x8c)) {
    const typeBlocks = tf(0x28) < yields[0];
    const skip =
      (typeBlocks && (countOf(best) !== count[4] || bestCost <= cost(4))) || (best !== -1 && countOf(best) <= count[4]);
    if (!skip) {
      best = 4;
      skipKind4 = false;
    }
  }
  const settled = () => best !== -1 && count[best] <= labs * 4;
  const orbitalWanted = I(0xa0) > count[9]; // LAB_00423efe: kind 9 when the orbital cap is not met
  let chosen: boolean;
  if (!skipKind4 || best !== -1) {
    if (!(2 < count[best]) || !orbitalWanted) {
      chosen = settled();
    } else {
      best = 9;
      chosen = settled();
    }
  } else if (!orbitalWanted) {
    chosen = false;
  } else {
    best = 9;
    chosen = settled();
  }
  return chosen ? best : null;
};

/** The automaton's per-tick decision for a planet (g_00423800): returns 1 when something was started (or an AI ship was taken), else 0. */
export function planetIdle(p: EconPlanet, n: NeedTables, all: EconPlanet[], d: PlannerData): number {
  const m = d.tables,
    e = p.empire;
  const I = p.getI,
    F = p.getF;
  if (I(0x68) === 0 && I(0x6c) === 0) {
    return 0;
  }
  const mode = I(0x70);
  if (mode === 1) {
    return 1;
  }
  if (e === 9) {
    return mode;
  }
  if (mode === 2) {
    return retryWaitingKind(p, d);
  }

  const holdings = holdingsOf(p);
  const { yields, count } = holdings;
  const limit = automatonLimit(p, count);
  const labs = count[6];
  let kind = 6; // local_60
  let q64 = 2;
  let needed = -2;
  if (count[5] === 0) {
    kind = 5;
  } else {
    needed = needKind(n, all, d, e);
    if (
      p.type !== 1 &&
      (needed !== 7 || count[7] >= p.kindCap(7)) &&
      underCap(p, ACADEMY_KIND) &&
      p.freeStock - 10 >= trunc(loVal(m, ACADEMY_KIND, e))
    ) {
      // Poor planets skip academies; rich and normal planets build up industry first (5 and 2 factories, respectively).
      const factoryCap = p.kindCap(8);
      const factoryTarget = Math.min(factoryCap, Math.max(1, factoryCap - 1));
      return startKind(p, d, count[8] < factoryTarget ? 8 : ACADEMY_KIND);
    } else if (needed === -1 || I(0x7c + needed * 4) <= count[needed]) {
      if (I(0x98) <= count[7] || limit <= yields[5]) {
        if (0 < count[8] && e !== d.localEmpire && d.aiShipToBuild?.(p)) {
          return 1;
        } // g_004230e0: the AI planet takes a planned ship (native also requires star.fleetOwners & enemies == 0: tested inside aiShipToBuild)
        if (I(0) !== 0) {
          return 0;
        }
        const picked = I(0x94) <= labs || F(0x5c) / 400 <= labs ? pickResourceKind(p, d, holdings, labs) : null;
        kind = picked ?? 6;
      } else {
        if (
          trunc(m.itemAmt[7 + m.loIdx[7 + e * PER_EMPIRE] * PER_EMPIRE]) + yields[5] <=
          d.types[I(8)].getFloat32(0x3c, true)
        ) {
          kind = 7;
        }
        const li = m.loIdx[kind + e * PER_EMPIRE];
        q64 = Math.max(2, trunc((limit - yields[5]) / trunc(m.itemAmt[kind + li * PER_EMPIRE])));
      }
    } else {
      n.flags[needed + e * 9] = 0;
      kind = needed;
    }
  }
  if (needed !== 7 && count[8] < I(0x9c) && factoryPaysBack(p, all, d, kind, q64)) {
    kind = 8;
  }
  return startKind(p, d, kind);
}
