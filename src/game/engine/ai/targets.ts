// Target selection of the invasion AI (c15): 00497150 (value of one star) and 004972f0 (best reachable target star).
import { INT32_MIN } from "./nativeInts";
import type { MsvcRng } from "../rng";
import type { Empire, Galaxy, Star, StarNode } from "./model";
import { NO_EMPIRE } from "./model";
import { starIsReachable } from "./reach";
import { buildSortedStarList } from "./starlists";
import { GroupState as S } from "./model";
import { firstPlanetIndex } from "./planetindex";

const f32 = Math.fround;

/** 00497150 (star, e): the best neutral slot of `star` for empire e. Value of a neutral slot = trunc(100*pop-100)/2 + trunc(100*prod-100)/2 - trunc(100 - 100*sci)
 *  (float32 modifiers of the slot's planet record, C truncation), +20 for a VeryGood slot (class 0), +10 for any class but VeryBad (4); the best slot (first on a tie) wins.
 *  A slot owned by someone else than e (and not neutral) or no neutral slot at all gives index -1 and value 0. The planets of a star are contiguous in g.planets from the first
 *  record pointing at it, in slot order. Native log "Final Value for %s(%d) :%d" dropped. */
export const evaluateStar = (
  g: Galaxy,
  star: Star,
  e: Empire,
  blocks?: (owner: Empire) => boolean,
): { index: number; value: number } => {
  const n = star.slots.length;
  if (n === 0 || !star.slots.some((s) => s.owner === NO_EMPIRE)) {
    return { index: -1, value: 0 };
  }
  let first = firstPlanetIndex(g, star);
  if (first < 0) {
    first = 0;
  }
  let best = INT32_MIN;
  let bestIdx = -1;
  let foreign = false;
  for (let k = 0; k < n; k++) {
    const slot = star.slots[k];
    if (slot.owner === NO_EMPIRE) {
      const p = g.planets[first + k];
      if (p === undefined) {
        throw new Error(`evaluateStar: no planet record ${first + k} for slot ${k} of ${star.name}`);
      }
      let v =
        ((Math.trunc(f32(p.popMod) * 100 - 100) / 2) | 0) +
        ((Math.trunc(f32(p.prodMod) * 100 - 100) / 2) | 0) -
        Math.trunc(f32(p.sciMod) * -100 + 100);
      if (slot.quality === 0) {
        v += 0x14;
      } else if (slot.quality !== 4) {
        v += 10;
      }
      if (p.relic) {
        v += 200;
      }
      if (best < v) {
        bestIdx = k;
        best = v;
      }
    } else if (slot.owner !== e && (blocks === undefined || blocks(slot.owner))) {
      foreign = true;
    }
  }
  if (foreign) {
    return { index: -1, value: 0 };
  }
  return { index: bestIdx, value: best };
};

/** 004972f0 (e, from, maxDist): pick the best target star for empire e from the sorted-star list (open nodes within maxDist), scoring evaluateStar + a nearness bonus
 *  5 + (maxOpenDist - dist) * 35 / maxOpenDist + 30 per link beyond two. Stars already targeted by e's own invasion fleets (head group state 2 carrying modules) are skipped, and a
 *  candidate that StarIsReachable from `from` rejects is excluded and the scan restarts. Returns the star (null = none) with its value and the slot class (0x6f = none). When no
 *  candidate exists the `from` star itself is evaluated.
 *  Not native: with `blocks` (the player's auto-colonization) only the races it names shut a star: their colonies rule it out and their fleets close it; other races' colonies and fleets are fine. */
export const pickTargetStar = (
  g: Galaxy,
  rng: MsvcRng,
  tick: number,
  e: Empire,
  from: Star | null,
  maxDist: number,
  blocks?: (owner: Empire) => boolean,
): { star: Star | null; value: number; cls: number } => {
  let outVal = INT32_MIN;
  let outCls = 0x6f;
  buildSortedStarList(g, e, blocks);
  let maxOpen = 0;
  for (let n: StarNode | null = g.starList; n !== null; n = n.next) {
    if (n.flags > 0 && n.dist > maxOpen) {
      maxOpen = n.dist;
    }
  }
  const excluded = new Set<Star>();
  for (const f of g.fleets) {
    if (f.owner !== e) {
      continue;
    }
    const head = f.groups[0];
    if (head === undefined || head.state !== S.Colonize) {
      continue;
    }
    let sum = 0;
    for (const grp of f.groups) {
      sum = (sum + grp.modules) & 0xff;
    }
    if (sum !== 0 && head.target !== null) {
      excluded.add(head.target);
    }
  }
  let reachCheck = from; // param_4: becomes null once a candidate was confirmed reachable
  for (;;) {
    let cand: Star | null = null; // local_c
    for (let r: StarNode | null = g.starList; r !== null; r = r.next) {
      if (r.flags > 0 && !excluded.has(r.star) && r.dist <= maxDist) {
        const ev = evaluateStar(g, r.star, e, blocks);
        let v = ev.value;
        if (ev.index > 0) {
          if (r.dist > 0 && maxOpen > 0) {
            v += 5 + Math.trunc(((maxOpen - r.dist) * 0x23) / maxOpen);
          }
          const links = r.star.links.length;
          if (links > 2) {
            v += (links - 2) * 0x1e;
          }
        }
        if (ev.index >= 0 && outVal < v) {
          cand = r.star;
          outVal = v;
          outCls = ev.index & 0xff;
        }
      }
      if (reachCheck !== null && cand !== null) {
        if (!starIsReachable(g, rng, tick, reachCheck, cand, e)) {
          excluded.add(cand);
          outVal = INT32_MIN;
          outCls = 0x6f;
        } else {
          reachCheck = null;
        }
      }
    }
    if (reachCheck === null || cand === null) {
      return { star: cand, value: outVal, cls: outCls };
    }
  }
};
