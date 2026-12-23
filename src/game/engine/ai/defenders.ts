// Helpers of the defender / peacekeeper dispatch (0049ef70): 0049ebd0 (urgency of a star) and 00498e30 (nearest free peacekeeper fleet).
import type { Empire, Fleet, Galaxy, ShipGroup, Star, StarNode } from "./model";
import { buildDistList, UNREACHED } from "./starlists";
import { GroupKind as K } from "./model";

const f32 = Math.fround;

/** 0049ebd0 (node, a, b, c): defence urgency of the star of a value-list node, as float32. `node.dist` is the node's value, the star's +0x58 `defence` its present defence.
 *  base = dist * defence / a when defence > 0 and a > 0; when the node value is under 1 and c <= defence a floor applies: 5 + 5*(defence-c)/(a-c) when b < defence,
 *  else 2 + 3*(defence-c)/(b-c) when b > c; the result is the larger of base and floor. */
export const starUrgency = (node: StarNode, a: number, b: number, c: number): number => {
  const def = node.star.defence | 0;
  let base = 0;
  if (def > 0 && 0 < a) {
    base = f32((node.dist * def) / a);
  }
  const fdef = f32(def);
  if (c <= fdef && node.dist < 1) {
    let floor: number;
    if (b < fdef) {
      floor = f32(((fdef - c) * 5) / (a - c) + 5);
    } else if (b <= c) {
      return base;
    } else {
      floor = f32(((fdef - c) * 3) / (b - c) + 2);
    }
    return base < floor ? floor : base;
  }
  return base;
};

/** 00498e30 (e, star): walk the distance list from `star` (00498110) and return the first fleet of empire e standing at a listed star (not moving) that holds an unassigned
 *  group of kind 8 (+0 == 8, target +4 == 0), with that group; stops at the first unreachable node (dist >= UNREACHED). */
export const nearestFreeKeeper = (g: Galaxy, e: Empire, star: Star): { fleet: Fleet; group: ShipGroup } | null => {
  for (let n: StarNode | null = buildDistList(g, star, e); n !== null && n.dist < UNREACHED; n = n.next) {
    for (const f of n.star.fleets) {
      if (f.owner !== e || f.dest !== null) {
        continue;
      }
      for (const grp of f.groups) {
        if (grp.kind === K.StateSeven && grp.target === null) {
          return { fleet: f, group: grp };
        }
      }
    }
  }
  return null;
};
