// Slot / planet value helpers of the invasion AI (c15): 00496860 and 004965f0.
import type { Galaxy } from "./model";

const f32 = Math.fround;

/** 00496860 (kind, planetIndex): value of the planet record g.planets[planetIndex] from its float32 modifiers (C truncation), +0x14 for kind 0, +0 for kind 4, +10 otherwise.
 *  base = trunc(100*pop-100)/2 + trunc(100*prod-100)/2 - trunc(100 - 100*sci)  (pop +0xb4, prod +0xac, sci +0xb0). */
export const planetBaseValue = (g: Galaxy, kind: number, planetIndex: number): number => {
  const p = g.planets[planetIndex];
  const base = (p.relic ? 200 : 0) +
    ((Math.trunc(f32(p.popMod) * 100 - 100) / 2) | 0) +
    ((Math.trunc(f32(p.prodMod) * 100 - 100) / 2) | 0) -
    Math.trunc(f32(p.sciMod) * -100 + 100);
  if (kind === 0) {
    return base + 0x14;
  }
  if (kind === 4) {
    return base;
  }
  return base + 10;
};

/** Score of one queued item type (switch of 004965f0): types 0 and 4 +5, 5 +1, 6 +10, 7 and 8 +3, 9 +15, other types below 10 +2, 10 and above +1. */
export const queuedItemScore = (type: number): number => {
  switch (type >>> 0) {
    case 0:
    case 4:
      return 5;
    case 6:
      return 10;
    case 7:
    case 8:
      return 3;
    case 9:
      return 15;
    case 5:
      return 1;
    default:
      return type >>> 0 < 10 ? 2 : 1;
  }
};

/** 004965f0 (tick): when the tick differs from DAT_004ddc30 (g.valueTick), recompute star.slots[k].value (+0xa8+8k) for every star slot: the planet record of the k-th slot is the
 *  k-th record of g.planets that points at the star; the value is the sum of queuedItemScore over its queue (0 when no such planet or an empty queue). */
export const refreshSlotValues = (g: Galaxy, tick: number): void => {
  if (g.valueTick === tick) {
    return;
  }
  g.valueTick = tick;
  // One pass over the planets: the n-th record pointing at a star fills that star's n-th slot.
  for (const star of g.stars) {
    for (const slot of star.slots) {
      slot.value = 0;
    }
  }
  const seen = new Map<unknown, number>();
  for (const p of g.planets) {
    const k = seen.get(p.star) ?? 0;
    seen.set(p.star, k + 1);
    const slot = p.star.slots[k];
    if (slot !== undefined) {
      let sum = 0;
      for (const t of p.queue) {
        sum += queuedItemScore(t);
      }
      slot.value = sum;
    }
  }
};
