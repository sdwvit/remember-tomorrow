// Automatic orders for the PLAYER's idle colony ships: every step the AI driver gives them a colony target, the way it does for the AI races (native 0049ba50 -> 0049b850).
// Debug logs are dropped.
import type { AiCtx } from "./aictx";
import type { Fleet } from "./model";
import {
  arriveHere,
  findPayingStar,
  resetOrders,
  routeTo,
  setOrders,
} from "./orderhandlers";
import { setFleetRoute } from "./fleetops";
import { pickTargetStar } from "./targets";

const NO_RANGE_LIMIT = 0xffffffff;

/** The shortest jump range among the groups of a fleet (native 004aa7b0). */
const shortestRange = (fleet: Fleet): number =>
  fleet.groups.reduce(
    (least, group) => Math.min(least, group.range ?? group.design.range ?? 0),
    NO_RANGE_LIMIT,
  );

const sum8 = (values: Iterable<number>): number => {
  let total = 0;
  for (const v of values) total = (total + v) & 0xff;
  return total;
};

/** Fleet order state of the colony ship automation. */
const WANTS_TARGET = 5,
  GOING_TO_COLONY_TARGET = 2,
  GOING_TO_BUILD_TARGET = 6;

/** Gives one idle player colony fleet its next order. native 0049b850 */
export function orderColonyFleet(ctx: AiCtx, fleet: Fleet): void {
  const { g } = ctx;
  const head = fleet.groups[0];
  const star = fleet.star!;
  const owner = fleet.owner;
  const state = head.state;
  if (state !== GOING_TO_COLONY_TARGET && state !== GOING_TO_BUILD_TARGET) {
    if (state !== WANTS_TARGET) return;
    if (sum8(fleet.groups.map((group) => group.modules)) !== 0) {
      const pick = pickTargetStar(
        g,
        ctx.rng,
        ctx.tick,
        owner,
        star,
        shortestRange(fleet),
      );
      if (pick.star === null) return;
      setOrders(fleet, GOING_TO_COLONY_TARGET, pick.star);
      head.dpn = pick.cls & 0xff;
      return;
    }
    // no modules loaded: go where a module can be built
    const buildStar = findPayingStar(
      ctx,
      star,
      0,
      owner,
      shortestRange(fleet) + 1,
    );
    if (buildStar !== null) setOrders(fleet, GOING_TO_BUILD_TARGET, buildStar);
    return;
  }
  const target = head.target;
  if (target !== null) {
    if (target === star) arriveHere(ctx, fleet, star);
    else {
      const route = routeTo(ctx, star, target, owner);
      if (route !== null) {
        setFleetRoute(g, fleet, route);
        return;
      }
    }
  }
  // route not found (or arrived): ask for a new target next step
  for (const group of fleet.groups) {
    group.state = WANTS_TARGET;
    group.target = null;
  }
}

/**
 * Every step: the stationary fleets of the player that carry colony modules in their design get orders (single-group fleets), or have their orders cleared (several groups). native 0049ba50
 */
export function orderPlayerColonyFleets(ctx: AiCtx): void {
  const { g } = ctx;
  for (const fleet of g.fleets) {
    if (
      fleet.route.length !== 0 ||
      fleet.owner !== g.player ||
      fleet.groups.length === 0
    )
      continue;
    if (
      sum8(fleet.groups.map((group) => group.design.colonyModules ?? 0)) === 0
    )
      continue;
    if (fleet.groups.length === 1) orderColonyFleet(ctx, fleet);
    else resetOrders(fleet);
  }
}
