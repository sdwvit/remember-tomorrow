// 004976f0: a ship group is removed, its build cost goes back to the economy.
import { EconPlanet } from "../economy/tickOutput";
import type { ShipGroup } from "./model";

/** 004976f0(group): the group's design cost (costs +0xc0..+0xe0 as kinds 0..4, capacity/2 as kind 8, float32) is first taken off the unpaid sub-lists of the ship items (type > 0x6e) of the owner's planets,
 *  walking the planet array from the LAST planet to the first (a node it cannot cover completely keeps the remainder, one it covers is zeroed); what is left over is added to the stock
 *  (+0x34 + 4 * kind) of the FIRST-FOUND planet of the owner (the highest index), unless every cost kind was used up on the way.
 *  `planets` is the economy planet array in NATIVE order (index = native planet index).
 *  Deviation: the native code indexes its 9-float local array with the node's kind even when that is 0x6f (the 5-turns marker), which reads stack garbage; such nodes are skipped here. */
export function refundGroupCost(planets: readonly EconPlanet[], group: ShipGroup): void {
  const d = group.design;
  const owner = group.owner!;
  const R = new Float32Array(9);
  for (let k = 0; k < 5; k++) {
    R[k] = d.costs[k];
  }
  R[8] = Math.trunc(d.capacity / 2);
  let left = 0;
  for (let k = 0; k < 9; k++) {
    if (R[k] > 0) {
      left++;
    }
  }
  let first = -1;
  for (let i = planets.length - 1; i >= 0; i--) {
    const p = planets[i];
    if (p.empire !== owner) {
      continue;
    }
    if (first === -1) {
      first = i;
    }
    for (const item of p.items) {
      if (item.type <= 0x6e) {
        continue;
      }
      for (const n of item.sub ?? []) {
        if (n.kind >= 9 || !(R[n.kind] > 0)) {
          continue;
        }
        if (R[n.kind] > n.amt) {
          R[n.kind] = R[n.kind] - n.amt;
          n.amt = 0;
        } else {
          left--;
          n.amt = Math.fround(n.amt - R[n.kind]);
          R[n.kind] = 0;
          if (left === 0) {
            return;
          }
        }
      }
    }
  }
  if (left > 0 && first !== -1) {
    const p = planets[first];
    for (let k = 0; k < 9; k++) {
      p.setF(0x34 + 4 * k, p.getF(0x34 + 4 * k) + R[k]);
    }
  }
}
