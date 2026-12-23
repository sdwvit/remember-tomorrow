// Planet constructor, rand-driven part: port of g_00424250 (modules/c03_shipclass/fn_00424250.c) up to the three modifiers and the 12 kind caps.
// Draw order per planet type (0 rich, 1 poor, 2.. normal):
//   normal: five draws for kindCaps[0..4] (draw % 100 < 30 keeps the table value, else 0; cap 4 is only kept when cap 0 is 0)
//   rich / poor: three draws, each % 100 < 50 sets its modifier to 1.3 / 1.2 / 1.2 (poor: 0.7 / 0.8 / 0.8)
//   normal: per modifier: draw % 100 < 30 -> 1.05 else a second draw % 100 < 50 -> 0.95 else stays 1.0
import type { MsvcRng } from "../rng";
import { EconPlanet, PER_EMPIRE, PER_LI, type Item } from "./tickOutput";

export type PlanetRand = {
  kindCaps: number[];
  prodMod: number;
  sciMod: number;
  popMod: number;
};

// static rows from Remember.exe .data: DAT_004e1c80 (rows for planet types 0 and 1, 12 ints each) and DAT_004e1ce0 (the row normal planets draw from)
export type PlanetGenRows = { fixed: number[][]; drawn: number[] };

export function genRand(rng: MsvcRng, type: number, rows: PlanetGenRows): PlanetRand {
  const chance = (percent: number) => rng.rand() % 100 < percent;
  if (type < 2) {
    const bonuses = type === 0 ? [1.3, 1.2, 1.2] : [0.7, 0.8, 0.8];
    const [prodMod, sciMod, popMod] = bonuses.map((bonus) => (chance(50) ? bonus : 1));
    return { kindCaps: [...rows.fixed[type]], prodMod, sciMod, popMod };
  }
  const kindCaps = [...rows.drawn];
  for (let kind = 0; kind < 5; kind++) {
    // every kind draws; cap 4 is only kept when cap 0 is 0
    if (!chance(30) || (kind === 4 && kindCaps[0] !== 0)) {
      kindCaps[kind] = 0;
    }
  }
  const [prodMod, sciMod, popMod] = [0, 1, 2].map(() => {
    if (chance(30)) {
      return 1.05;
    }
    return chance(50) ? 0.95 : 1;
  });
  return { kindCaps, prodMod, sciMod, popMod };
}

// ---- the whole constructor (g_00424250 + the item queue of g_00424db0) --------------------------------------------------------------------------
export type PlanetGenData = {
  rows: PlanetGenRows;
  template: number[]; // DAT_0050abac, 9 floats (init.dat globals): the starting stock +0x34..+0x54
  typeRec: Record<number, number[]>; // per planet type: the 9 floats copied to +0x10..+0x30 (type table DAT_00509e1c entry +0x4c..+0x6c)
  loVal: Float64Array; // DAT_00509fa0 (price of each item type, subtracted from f50)
  loIdx: Int32Array; // DAT_00509b90
  itemAmt: Float64Array; // DAT_0050aa88 (cost amount of the item's single node, index type + k * 12)
};
const NEUTRAL = 9;
const OWNED_QUEUE = [7, 7, 8, 9, 5, 1, 2, 3, 4];
// cost node kind of an item type (g_00424db0)
/** FUN_00424db0 init_item_cost_node: the cost kind of the single node a building item of this type gets. */
export const KIND: Record<number, number> = {
  0: 1,
  1: 4,
  2: 2,
  3: 3,
  4: 0,
  6: -1,
  7: 5,
  8: 8,
  9: 8,
  10: -1, // reserves workers like a laboratory, with zero research output
  11: 8,
};

export function genPlanet(rng: MsvcRng, type: number, empire: number, d: PlanetGenData): EconPlanet {
  const e = new EconPlanet();
  const r = genRand(rng, type, d.rows);
  e.type = type;
  e.empire = empire;
  d.typeRec[type].forEach((v, k) => e.setTypeStat(k, v));
  d.template.forEach((v, k) => e.setStock(k, v));
  e.automatonMode = 1;
  r.kindCaps.forEach((v, k) => e.setKindCap(k, v));
  e.prodMod = r.prodMod;
  e.sciMod = r.sciMod;
  e.popMod = r.popMod;
  const queue: [number, number][] = []; // [item type, amount of its node]
  if (empire !== NEUTRAL) {
    e.freeStock = 4000; // 0x457a0000
    e.population = e.freeStock;
    for (const t of OWNED_QUEUE) {
      queue.push([t, d.itemAmt[t]]);
      e.freeStock = e.freeStock - d.loVal[t];
    }
  } else {
    e.population = e.freeStock;
    const k = d.loIdx[11 + empire * PER_EMPIRE]; // *(DAT_00509bbc + empire * 0x30)
    queue.push([11, d.itemAmt[11 + k * PER_EMPIRE]]);
    e.freeStock = e.freeStock - d.loVal[11 + k * PER_LI];
  }
  e.items = queue.map(([t, amt]): Item => ({
    type: t,
    costs: t in KIND ? [{ kind: KIND[t], amt: amt }] : null,
  }));
  return e;
}
