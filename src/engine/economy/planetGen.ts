// Planet constructor, rand-driven part: port of g_00424250 (modules/c03_shipclass/fn_00424250.c) up to the three multipliers and the 12-int row.
// Draw order per planet of type s_8 (planet type index: 0 rich, 1 poor, 2.. normal):
//   s_8 >= 2: five draws for ints[0..4] (draw % 100 < 30 keeps the table value, else 0; slot 4 is only kept when slot 0 is 0)
//   s_8 == 0: three draws, each % 100 < 50 sets multiplier i to 1.3 / 1.2 / 1.2 (poor: 0.7 / 0.8 / 0.8)
//   s_8 >= 2: per multiplier: draw % 100 < 30 -> 1.05 else a second draw % 100 < 50 -> 0.95 else stays 1.0
import type { MsvcRng } from "../rng";
import { EconPlanet, PER_EMPIRE, PER_LI, type Item } from "./tickOutput";

export type PlanetRand = {
  ints: number[];
  fac: number;
  fb0: number;
  fb4: number;
};

// static rows from Remember.exe .data: DAT_004e1c80 (rows for planet types 0 and 1, 12 ints each) and DAT_004e1ce0 (the row normal planets draw from)
export type PlanetGenRows = { fixed: number[][]; drawn: number[] };

export function genRand(rng: MsvcRng, type: number, rows: PlanetGenRows): PlanetRand {
  const ints = new Array<number>(12).fill(0);
  if (type < 2) {
    for (let i = 0; i < 12; i++) {
      ints[i] = rows.fixed[type][i];
    }
  } else {
    for (let i = 0; i < 12; i++) {
      if (i < 5) {
        if (rng.rand() % 100 < 30) {
          if (i !== 4 || ints[0] === 0) {
            ints[i] = rows.drawn[i];
          } else {
            ints[4] = 0;
          } // r_ESI[0x23] = 0
        } else {
          ints[i] = 0;
        }
      } else {
        ints[i] = rows.drawn[i];
      }
    }
  }
  const m = [1, 1, 1];
  const hi = (a: number, b: number, c: number): void => {
    // rich: 50% each; poor: 50% each; values as float32 bit patterns of the exe
    const set = (k: number, v: number) => {
      m[k] = v;
    };
    for (const [k, v] of [
      [0, a],
      [1, b],
      [2, c],
    ] as const) {
      if (rng.rand() % 100 < 50) {
        set(k, v);
      }
    }
  };
  if (type === 0) {
    hi(1.3, 1.2, 1.2);
  } else if (type === 1) {
    hi(0.7, 0.8, 0.8);
  } else {
    for (let k = 0; k < 3; k++) {
      if (rng.rand() % 100 < 30) {
        m[k] = 1.05;
      } else if (rng.rand() % 100 < 50) {
        m[k] = 0.95;
      }
    }
  }
  return { ints, fac: m[0], fb0: m[1], fb4: m[2] };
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
/** FUN_00424db0 init_item_cost_node: the cost kind of the single node a building item of this type gets (types 5 and 10 get none). */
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
  r.ints.forEach((v, k) => e.setKindCap(k, v));
  e.prodMod = r.fac;
  e.sciMod = r.fb0;
  e.popMod = r.fb4;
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
