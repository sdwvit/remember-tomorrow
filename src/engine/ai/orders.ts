// Order release helpers of the native AI (c16_ai_orders / battle). The star accumulators are star.force (see model.ts): pairs (attack, defence)
// at +0x30 [0,1], +0x38 [2,3], +0x40 [4,5], +0x48 [6,7], +0x50 [8,9]. Debug log lines (00485670) are not reproduced.
import { groupStrength, winProbability } from "./strength";
import type { Empire, Fleet, ShipGroup, Star } from "./model";
import { GroupKind as K, GroupState as S } from "./model";

/** The group fields the native code clears when an order is released: state +2, target +4..+7 and byte +8. */
const clearOrder = (g: ShipGroup): void => {
  g.state = S.Free;
  g.target = null;
};

/** Resident fleets of `e` standing still at the star (fleet +0x38 == star, no route +0x3c) whose head group passes `headOk`. */
function* idleFleets(
  star: Star,
  e: Empire,
  headOk: (head: ShipGroup) => boolean,
): Generator<Fleet> {
  for (const f of star.fleets) {
    if (f.owner !== e) continue;
    const head = f.groups[0];
    if (head === undefined || !headOk(head)) continue;
    if (f.star !== star || f.route.length !== 0) continue;
    yield f;
  }
}

/** 0049d8e0(star, e): free every group of e's idle kind-8 fleets here and take its strength off the +0x38/+0x3c pair. */
export function releaseKeepers(star: Star, e: Empire): void {
  for (const f of idleFleets(star, e, (h) => h.kind === K.StateSeven)) {
    for (const grp of f.groups) {
      clearOrder(grp);
      const s = groupStrength(grp);
      star.force[2] = star.force[2] - s.attack;
      star.force[3] = star.force[3] - s.defence;
    }
  }
}

/** 0049dca0(star, e): e's idle kind-4/5 fleets whose head group holds (state 8): free ALL their groups (the native do-while does not re-test) and take them off +0x40/+0x44. */
export function releaseHoldingAttackers(star: Star, e: Empire): void {
  for (const f of idleFleets(
    star,
    e,
    (h) =>
      (h.kind === K.Attacker || h.kind === K.BigAttacker) &&
      h.state === S.HoldStar,
  )) {
    for (const grp of f.groups) {
      clearOrder(grp);
      const s = groupStrength(grp);
      star.force[4] = star.force[4] - s.attack;
      star.force[5] = star.force[5] - s.defence;
    }
  }
}

/** 0049db90(star, e, c, d): like 0049dca0 but a group is released only while the win probability without it stays above 500. */
export function releaseHoldingAttackersIfSafe(
  star: Star,
  e: Empire,
  c: number,
  d: number,
): void {
  const F = star.force;
  for (const f of idleFleets(
    star,
    e,
    (h) =>
      (h.kind === K.Attacker || h.kind === K.BigAttacker) &&
      h.state === S.HoldStar,
  )) {
    for (const grp of f.groups) {
      const s = groupStrength(grp);
      const p = winProbability(
        F[2] + F[0] + F[4] - s.attack,
        F[3] + F[1] + F[5] - s.defence,
        c,
        d,
      );
      if (p > 500) {
        clearOrder(grp);
        F[4] = F[4] - s.attack;
        F[5] = F[5] - s.defence;
      }
    }
  }
}

/** 0049dab0(star, e, c, d): e's idle kind-8 fleets: the groups assigned to this very star are released while the win probability without them stays above 500. */
export function releaseKeepersIfSafe(
  star: Star,
  e: Empire,
  c: number,
  d: number,
): void {
  const F = star.force;
  for (const f of idleFleets(star, e, (h) => h.kind === K.StateSeven)) {
    for (const grp of f.groups) {
      if (grp.target !== star) continue;
      const s = groupStrength(grp);
      const p = winProbability(
        F[0] + F[2] - s.attack,
        F[1] + F[3] - s.defence,
        c,
        d,
      );
      if (p > 500) {
        clearOrder(grp);
        F[2] = F[2] - s.attack;
        F[3] = F[3] - s.defence;
      }
    }
  }
}
