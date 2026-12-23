// 0049e380: take planned / waiting fighters off a star that is defended well beyond need.
import type { EconPlanet } from "../economy/tickOutput";
import type { DesignWorld } from "./bodies";
import { highestSmallBody } from "./bodies";
import { designTraits } from "./designFlags";
import { createDesignDirect, designFor } from "./designs";
import { designStrength } from "./designgen";
import { availableFightersToLoad } from "./fighters";
import { releaseGroupRefs, removeFleet } from "./fleetops";
import { hangarDivisor, type Empire, type Galaxy, type Star } from "./model";
import { removePlan } from "./plans";
import { refundGroupCost } from "./refund";
import { winProbability } from "./strength";
import { GroupKind as K, GroupState as S } from "./model";

const f32 = Math.fround;

/** What the native code reads from globals: the economy planet array (004976f0) and the body table (00494b90). */
export type DefenseEnv = { planets: readonly EconPlanet[]; world: DesignWorld };

/** 0049e380 (star, e, a, b): while the star's defence win chance (force[8]+force[0], force[9]+force[1] against a, b) is above 600:
 *  phase A: the first plan of e's flag-3 queue for this star (its +0x14 field is never set, so always the first node) is dropped when the chance stays above 500 without its design's strength,
 *  and its strength leaves force[8]/[9]; repeated while something was dropped and the chance stays above 600.
 *  (The native phase B, which would free already assigned state-3 groups, is only reachable from inside itself: dead code, not ported.)
 *  phase C "Removing Extra Fighters": the waiting free fighter groups (head group kind 0, state 0) of e's fleets here are deleted, refunded (004976f0) and released (004aff60) while
 *  the fighter units available to load exceed trunc(min(design(type 4, sub 0).hangarLimit, 300) / hangar divisor of design(type 0, sub 2)). The missing (type 0, sub 2) design of a non-player race is made by 00406240.
 *  The debug logs (00485670) and the host flag DAT_005230ff are not reproduced. */
export function removeExtraDefenders(g: Galaxy, env: DefenseEnv, star: Star, e: Empire, a: number, b: number): void {
  const F = star.force;
  let p = winProbability(f32(F[8] + F[0]), f32(F[9] + F[1]), a, b);
  if (p <= 600) {
    return;
  }
  // phase A
  for (;;) {
    let removed = false;
    const node = g.ai[e].plans.q0.find((x) => x.key === star)?.nodes[0];
    if (node !== undefined) {
      const kind = node.kind === K.StateSeven ? K.BigAttacker : node.kind;
      const have = g.designs[(e * 7 + kind) * 6 + node.sub];
      const { att, def } = designStrength(have ?? (e !== g.player ? designFor(g, e, node.sub, kind) : null));
      const p2 = winProbability(f32(F[8] + F[0] - att), f32(F[9] + F[1] - def), a, b);
      if (p2 > 500) {
        F[8] = F[8] - att;
        F[9] = F[9] - def;
        removed = true;
        p = p2;
        removePlan(g, e, node);
      }
    }
    if (p <= 600) {
      return;
    }
    if (!removed) {
      break;
    }
  }
  // phase C
  const base = e * 0x2a;
  if (!g.designs[base + 24] && e !== g.player) {
    designFor(g, e, 0, 4);
  }
  const interceptor = g.designs[base + 24];
  if (!g.designs[base + 2] && e !== g.player) {
    const body = highestSmallBody(env.world, e);
    g.designs[base + 2] = createDesignDirect(g, {
      type: 0,
      traits: designTraits("bigBudget", "damage2", "shield"),
      body,
      race: e,
      sum: g.linkStats.min + g.linkStats.max,
    });
  }
  const carrier = g.designs[base + 2];
  if (!interceptor || !carrier) {
    throw new Error(
      `0049e380: race ${e} has no design (type 4 sub 0 / type 0 sub 2); the native code would dereference null`,
    );
  }
  const cap = Math.min(interceptor.hangarLimit!, 300);
  let available = availableFightersToLoad(g, e, star, null, carrier).available;
  const waiting = Math.trunc(cap / hangarDivisor(carrier));
  for (const fleet of [...star.fleets]) {
    if (waiting >= available) {
      break;
    }
    const head = fleet.groups[0];
    if (fleet.owner !== e || head === undefined || head.kind !== K.Fighter || head.state !== S.Free) {
      continue;
    }
    for (const grp of [...fleet.groups]) {
      if (waiting >= available) {
        break;
      }
      fleet.groups.splice(fleet.groups.indexOf(grp), 1);
      fleet.owners = new Set(fleet.groups.map((s) => s.owner!));
      if (fleet.groups.length === 0) {
        removeFleet(g, fleet);
      }
      refundGroupCost(env.planets, grp);
      releaseGroupRefs(grp);
      available--;
    }
  }
}
