// Order cancelling for a star (c16_ai_orders): 0049b290 and its children, 0049b450, 004af650, 004aab20, 004ada60. Debug logs (00485670) are dropped.
import { cleanInvasions } from "./invasionlist";
import type { MsvcRng } from "../rng";
import type { Empire, Fleet, Galaxy, PlanBucket, Star } from "./model";
import { GroupState as S } from "./model";

/** 004aab20 (fleet): free every group of the fleet: state +2, target +4 and byte +8 (not modelled) cleared. */
export const clearFleetOrders = (fleet: Fleet): void => {
  for (const grp of fleet.groups) {
    grp.state = S.Free;
    grp.target = null;
  }
};

/** 004ada60 (fleet): free every route node after the first (the first node stays, its next cleared). Same as `trimRoute` below; dest stays route[0]. */
export const trimRoute = (fleet: Fleet): void => {
  if (fleet.route.length > 1) {
    fleet.route.length = 1;
  }
  fleet.plannedEnemyFleets = undefined;
};

/** The test every child of 0049b290 shares: `star` is on the fleet's route list, or is the head group's target. */
const aimedAt = (fleet: Fleet, star: Star): boolean => fleet.route.includes(star) || fleet.groups[0].target === star;

/** 0049afa0 (star, fleet): head state 2 or 6 aimed at the star: route trimmed; a player fleet's groups go to state 5 with the target cleared, any other fleet's are freed. */
export const cancelStateTwoSix = (g: Galaxy, star: Star, fleet: Fleet): void => {
  const st = fleet.groups[0].state;
  if ((st !== 2 && st !== 6) || !aimedAt(fleet, star)) {
    return;
  }
  trimRoute(fleet);
  if (fleet.owner === g.player) {
    for (const grp of fleet.groups) {
      grp.state = S.GoToStar;
    }
    for (const grp of fleet.groups) {
      grp.target = null;
    }
  } else {
    clearFleetOrders(fleet);
  }
};

/** 0049b050, 0049b190, 0049b210: head state `a` (or `b`) aimed at the star: route trimmed, groups freed. (0049b050: 1 or 5; 0049b190: 7; 0049b210: 5.) */
export const cancelState = (star: Star, fleet: Fleet, ...states: number[]): void => {
  if (!states.includes(fleet.groups[0].state) || !aimedAt(fleet, star)) {
    return;
  }
  trimRoute(fleet);
  clearFleetOrders(fleet);
};

/** 0049b0d0 (star, fleet): head state 4..6 aimed at the star: a state-4 order first releases the executing flag of the empire's records on that target; then route trimmed, groups freed. */
export const cancelInvader = (g: Galaxy, star: Star, fleet: Fleet): void => {
  const head = fleet.groups[0];
  if (head.state < S.Attack || head.state > S.Supply || !aimedAt(fleet, star)) {
    return;
  }
  if (head.state === S.Attack) {
    const target = head.target;
    for (const rec of g.ai[fleet.owner].invasions) {
      if (rec.target === target && rec.executing) {
        rec.executing = false;
      }
    }
  }
  trimRoute(fleet);
  clearFleetOrders(fleet);
};

/** 0049b140 (fleet, star): like 0049b0d0 for state 4..6 without touching the records. */
export const cancelInvaderOrder = (star: Star, fleet: Fleet): void => {
  const head = fleet.groups[0];
  if (head.state < S.Attack || head.state > S.Supply || !aimedAt(fleet, star)) {
    return;
  }
  trimRoute(fleet);
  clearFleetOrders(fleet);
};

/** 004af650 (star, queue): in the first bucket keyed by the star, drop the nodes without a build star; the others lose their target and flag. The bucket stays. */
export const clearQueueBucket = (queue: PlanBucket[], star: Star): void => {
  const b = queue.find((x) => x.key === star);
  if (b === undefined) {
    return;
  }
  b.nodes = b.nodes.filter((n) => {
    if (n.buildStar == null) {
      return false;
    }
    n.target = null;
    n.flag = 0;
    return true;
  });
};

/** 0049b290 (star, except): cancel every order of every fleet (owner not `except`) that aims at the star, clear the queued plans on the star of every other living non-player empire, then the invasion cleanup 0049abf0.
 *  A player fleet is only touched when its designs carry colony modules: a single-group fleet via 0049afa0, a larger one freed whole. Any other fleet goes by its head group kind: 1 -> 0049afa0, 2 -> 0049b050,
 *  4 and 5 -> 0049b0d0, 6 -> 0049b140, 8 -> 0049b190, 111 -> 0049b210 (the byte table at 0x49b3dc), the rest nothing. */
export const cancelOrdersToStar = (g: Galaxy, rng: MsvcRng, tick: number, star: Star, except: Empire): void => {
  for (const fleet of g.fleets) {
    if (fleet.groups.length === 0 || fleet.owner === except) {
      continue;
    }
    if (fleet.owner === g.player) {
      let mods = 0;
      for (const grp of fleet.groups) {
        mods = (mods + grp.design.colonyModules!) & 0xff;
      }
      if (mods === 0) {
        continue;
      }
      if (fleet.groups.length === 1) {
        cancelStateTwoSix(g, star, fleet);
      } else {
        clearFleetOrders(fleet);
      }
      continue;
    }
    switch (fleet.groups[0].kind) {
      case 1:
        cancelStateTwoSix(g, star, fleet);
        break;
      case 2:
        cancelState(star, fleet, 1, 5);
        break;
      case 4:
      case 5:
        cancelInvader(g, star, fleet);
        break;
      case 6:
        cancelInvaderOrder(star, fleet);
        break;
      case 8:
        cancelState(star, fleet, 7);
        break;
      case 111:
        cancelState(star, fleet, 5);
        break;
    }
  }
  for (let e = 0; e < 9; e++) {
    if (e === g.player || e === except || !g.races[e].present) {
      continue;
    }
    const q = g.ai[e].plans;
    clearQueueBucket(q.q0, star);
    clearQueueBucket(q.q1, star);
    clearQueueBucket(q.q2, star);
    clearQueueBucket(q.q3, star);
  }
  cleanInvasions(g, rng, tick);
};

/** 0049b450 (star, e): e's resting fleets here (no route) whose head group is kind 4 or 5: every group gets state 8 and this star as target. */
export const orderAttackersToHoldStar = (star: Star, e: Empire): void => {
  for (const f of star.fleets) {
    if (f.route.length !== 0 || f.owner !== e) {
      continue;
    }
    const k = f.groups[0].kind;
    if (k !== 4 && k !== 5) {
      continue;
    }
    for (const grp of f.groups) {
      grp.state = S.HoldStar;
    }
    for (const grp of f.groups) {
      grp.target = star;
    }
  }
};
