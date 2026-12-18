// Star force accumulators and the numbers the AI turn derives from them (c16_ai_orders / c15): 0049e9b0, 004975c0, 004af7e0, 0049d5e0, 00498ea0, 004966e0.
// star.force = ten float32 (see model.ts): [0,1] standing defence, [2,3] keepers, [4,5] holding attackers, [6,7] fleets heading here, [8,9] planned. Debug logs (00485670) are dropped.
import type { AiCtx } from "./aictx";
import { HANGAR_DIVISOR, type Empire, type Galaxy, type Star, NO_EMPIRE } from "./model";
import { lazyDesign } from "./invasion";
import { planetBaseValue } from "./starvalue";
import { buildSortedStarList, UNREACHED } from "./starlists";
import { starIsReachable } from "./reach";
import { fleetStrength, groupStrength, shipStrength } from "./strength";
import { GroupKind as K, GroupState as S } from "./model";
import { intersects } from "./empireSet";
import { firstPlanetIndex } from "./planetindex";

const f32 = Math.fround;

/** 004975c0(star, e): the star's value for e: over the slots, those of e or of an enemy of e count the slot value and the planet base value (each at least 0), free slots (owner 9) only the base value;
 *  the planet index starts at the first planet record of the star and advances per slot; a star with more than two links adds 30 per link beyond the first. */
export const starDefenceValue = (g: Galaxy, star: Star, e: Empire): number => {
  let idx = firstPlanetIndex(g, star);
  if (idx < 0) {
    idx = 0;
  }
  let sum = 0;
  for (const slot of star.slots) {
    const base = (): number => Math.max(0, planetBaseValue(g, slot.quality, idx));
    if (slot.owner === e || (slot.owner !== NO_EMPIRE && g.races[e].enemies.has(slot.owner))) {
      sum = (sum + Math.max(0, slot.value) + base()) | 0;
    } else if (slot.owner === NO_EMPIRE) {
      sum = (sum + base()) | 0;
    }
    idx++;
  }
  const n = star.links.length;
  return n > 2 ? (sum + (n - 1) * 0x1e) | 0 : sum;
};

/** 004af7e0(e): the planned fighters (queues q0 and q1) add their design strength to the +0x50/+0x54 pair of their target star, where e is present and no enemy fleet stands. */
export const addPlannedForces = (ctx: AiCtx, e: Empire): void => {
  const g = ctx.g;
  for (const queue of [g.ai[e].plans.q0, g.ai[e].plans.q1]) {
    for (const bucket of queue) {
      for (const node of bucket.nodes) {
        const star = node.target;
        if (star === null || !star.presence.has(e) || intersects(star.fleetOwners, g.races[e].enemies)) {
          continue;
        }
        const s = shipStrength(lazyDesign(g, e, node.kind === K.StateSeven ? K.BigAttacker : node.kind, node.sub));
        star.force[8] = star.force[8] + s.attack;
        star.force[9] = star.force[9] + s.defence;
      }
    }
  }
};

/** 0049e9b0(e): refreshes the star values and force accumulators for e. A star where e has no presence or an enemy fleet stands gets value 0 (its accumulators stay as they were); the others are zeroed and refilled from the fleets of e:
 *  kind 3 / 0 fleets: groups in state 3 -> [0],[1]; kind 8 fleets (not state 7 unless aimed here) -> [2],[3] and all their groups get state 8 / target = this star; kind 4 / 5 fleets: groups in state 8 -> [4],[5].
 *  Then every fleet of e with a target that is moving or not yet there adds its strength to the target's [6],[7]; finally 004af7e0. */
export const refreshForces = (ctx: AiCtx, e: Empire): void => {
  const g = ctx.g;
  const enemies = g.races[e].enemies;
  for (const star of g.stars) {
    if (!star.presence.has(e) || intersects(star.fleetOwners, enemies)) {
      star.defence = 0;
      continue;
    }
    star.defence = starDefenceValue(g, star, e);
    star.force.fill(0);
    for (const fleet of star.fleets) {
      if (fleet.owner !== e) {
        continue;
      }
      const head = fleet.groups[0];
      if (head.kind === K.Defender || head.kind === K.Fighter) {
        for (const grp of fleet.groups) {
          if (grp.state !== S.Guard) {
            continue;
          }
          const s = groupStrength(grp);
          star.force[0] = star.force[0] + s.attack;
          star.force[1] = s.defence + star.force[1];
        }
      } else if (head.kind === K.StateSeven && (head.state !== S.StateSevenTrip || head.target === star)) {
        const s = fleetStrength(fleet);
        star.force[2] = star.force[2] + s.attack;
        star.force[3] = s.defence + star.force[3];
        for (const grp of fleet.groups) {
          grp.state = S.HoldStar;
        }
        for (const grp of fleet.groups) {
          grp.target = star;
        }
      } else if (head.kind === K.Attacker || head.kind === K.BigAttacker) {
        for (const grp of fleet.groups) {
          if (grp.state !== S.HoldStar) {
            continue;
          }
          const s = groupStrength(grp);
          star.force[4] = star.force[4] + s.attack;
          star.force[5] = s.defence + star.force[5];
        }
      }
    }
  }
  for (const fleet of g.fleets) {
    if (fleet.owner !== e) {
      continue;
    }
    const target = fleet.groups[0].target;
    if (target === null || (fleet.route.length === 0 && fleet.star === target)) {
      continue;
    }
    const s = fleetStrength(fleet);
    target.force[6] = target.force[6] + s.attack;
    target.force[7] = target.force[7] + s.defence;
  }
  addPlannedForces(ctx, e);
};

/** The scaled strength a hangar design adds in 0049d5e0's loop (hull class 2 as is, 3 attack * 1.2, else attack / 3.2 and defence * 2: the 00499070 rule). */
const standardStrength = shipStrength;

/** 0049d5e0(e) -> { attack: *s_4, defence: *s_8 } (the decompiler swaps the names): the strength of the race's standard designs (5/2 and 5/1 weighted double, 4/0, then as many 0/2 and 0/0 hangar loads as the hangar limit of design 4/0 allows, alternating),
 *  designs missing for a non-player race are made by 00494df0 in the native order (5/2, 5/1, 4/0, 0/0, 0/2). A missing player design in a place that needs it is a null dereference natively (thrown). */
export const standardForce = (ctx: AiCtx, e: Empire): { attack: number; defence: number } => {
  const g = ctx.g;
  let a = 0;
  let d = 0;
  const d52 = lazyDesign(g, e, 5, 2);
  let s = standardStrength(d52);
  a = f32(f32(s.attack * 2) + a);
  d = f32(f32(s.defence * 2) + d);
  s = standardStrength(lazyDesign(g, e, 5, 1));
  a = f32(a + s.attack);
  d = f32(d + s.defence);
  const d40 = lazyDesign(g, e, 4, 0);
  s = standardStrength(d40);
  a = f32(a + s.attack);
  d = f32(d + s.defence);
  const hullA = lazyDesign(g, e, 0, 0);
  const hullB = lazyDesign(g, e, 0, 2);
  if (d40 === null || hullA === null || hullB === null) {
    throw new Error("0049d5e0: missing design (native null dereference)");
  }
  let lim = d40.hangarLimit!;
  const divA = HANGAR_DIVISOR[hullA.sizeIndex];
  const divB = HANGAR_DIVISOR[hullB.sizeIndex];
  let flag = true;
  for (;;) {
    if (lim < divA && lim < divB) {
      break;
    }
    if (flag) {
      if (divB <= lim) {
        lim -= divB;
        const t = standardStrength(hullB);
        a = f32(a + t.attack);
        d = f32(d + t.defence);
      }
    } else if (divA <= lim) {
      lim -= divA;
      const t = standardStrength(hullA);
      a = f32(a + t.attack);
      d = f32(d + t.defence);
    }
    flag = !flag;
  }
  return { attack: a, defence: d };
};

/** 00498ea0(e): after 00497a10, the number of nodes with flags > 0 whose star has the free-slot presence bit (0x200) and slots, all of them free or e's. */
export const countOpenStars = (ctx: AiCtx, e: Empire): number => {
  buildSortedStarList(ctx.g, e);
  let n = 0;
  for (let node = ctx.g.starList; node !== null; node = node.next) {
    const star = node.star;
    if (
      node.flags > 0 &&
      star.presence.has(NO_EMPIRE) &&
      star.slots.length > 0 &&
      star.slots.every((x) => x.owner === e || x.owner === NO_EMPIRE)
    ) {
      n++;
    }
  }
  return n;
};

/** 004966e0(e, route) -> { star, dist }: the nearest star of the sorted list with flags -4 that no fleet of e in state 1 is already heading for; with `route` (a star) the pick must be reachable from it
 *  (else it is excluded and the search repeats). dist = UNREACHED when nothing was found. */
export const nearestFreeStar = (ctx: AiCtx, e: Empire, route: Star | null): { star: Star | null; dist: number } => {
  const g = ctx.g;
  buildSortedStarList(g, e);
  const excluded: (Star | null)[] = [];
  for (const f of g.fleets) {
    if (f.owner === e && f.groups[0].state === S.FreeStarTrip) {
      excluded.push(f.groups[0].target);
    }
  }
  let dist = UNREACHED;
  for (;;) {
    let found: Star | null = null;
    for (let node = g.starList; node !== null; node = node.next) {
      if (node.flags !== -4 || excluded.includes(node.star)) {
        continue;
      }
      if (node.dist < dist) {
        dist = node.dist;
        found = node.star;
      }
    }
    if (route === null || found === null || starIsReachable(g, ctx.rng, ctx.tick, route, found, e)) {
      return { star: found, dist };
    }
    excluded.push(found);
    dist = UNREACHED;
  }
};
