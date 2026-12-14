import { GroupKind } from "./model";
// 0049dd60 generate_ship_designs: queue fighter-design build plans at a star until the planned strength wins.
import type { MsvcRng } from "../rng";
import { designFor } from "./designs";
import type { Empire, Galaxy, ShipDesign, Star } from "./model";
import { addPlan } from "./plans";
import { shipStrength, winProbability } from "./strength";

const f32 = Math.fround;

/** The per-design (attack, defence) used by 0049dd60 and 0049df80: class 2 (a, d); class 3 (a*1.2, d); else (a/3.2, d+d); no design -> (0, 0). Both are float32 like the native locals. */
export const designStrength = (
  design: ShipDesign | null,
): { att: number; def: number } => {
  const s = shipStrength(design);
  return { att: s.attack, def: s.defence };
};

/** 0049dd60 (star = ESI, e = s_4, a = s_8, b = s_c, c = s_10, d = s_14, minCount = s_18): each round rolls a design sub 0..2 (rand()*3/32767, capped at 2) of type 0 of race e
 *  (a missing entry of a non-player race is created by 00494df0 = designFor; the player's is never created), adds its (attack, defence) to the running sums (class 2: a, d; class 3: a*1.2, d;
 *  else a/3.2, d*2; a missing design counts 0, 0) and to star.force[8]/[9], queues a plan (kind 0, flag 3) for it and returns winProbability(force[8]+force[0], force[9]+force[1], a, b)
 *  once (count >= minCount and winProbability(sumA, sumD, c, d) > 299) or that probability > 499. Running sums and force are float32 like the native locals. */
export function generateShipDesigns(
  g: Galaxy,
  rng: MsvcRng,
  star: Star,
  e: Empire,
  a: number,
  b: number,
  c: number,
  d: number,
  minCount: number,
): number {
  let sumA = 0;
  let sumD = 0;
  let count = 0;
  for (;;) {
    const sub = Math.min(2, Math.trunc((rng.rand() * 3.0) / 32767.0));
    const design =
      g.designs[e * 0x2a + sub] ??
      (e !== g.player ? designFor(g, e, sub, 0) : null);
    const { att, def } = designStrength(design);
    count++;
    sumA = f32(att + sumA);
    sumD = f32(def + sumD);
    addPlan(g, e, GroupKind.Fighter, sub, 3, star);
    const fa = f32(f32(att) + star.force[8]);
    star.force[8] = fa;
    const fd = f32(f32(def) + star.force[9]);
    star.force[9] = fd;
    const p = winProbability(
      f32(fa + star.force[0]),
      f32(fd + star.force[1]),
      a,
      b,
    );
    if (
      (count >= minCount && winProbability(sumA, sumD, c, d) > 299) ||
      p > 499
    )
      return p;
  }
}
