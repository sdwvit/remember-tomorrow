// Fleet movement, one native step at a time (004adb10, per fleet 004ada90). Every fleet that is in transit advances along its hop by 3 x the speed of its slowest group (004aad10) and
// burns that much jump range; a fleet that reaches the end of the hop enters orbit at the star (004ad290, orbit.ts) and then either goes on along the rest of its route (004ad960,
// fleetops setFleetRoute) or stops when an enemy waits at the next star (004ad880). Resting fleets get their range back near friendly empires (004aad70, arrival.ts).
// The native code treats the player's fleets and the AI's fleets alike here, so this does too.
import type { AiCtx } from "./aictx";
import { applyPartnerRange } from "./arrival";
import { removeFleet, setFleetRoute, unlinkKilledFleets } from "./fleetops";
import { enterOrbit } from "./orbit";
import { NO_EMPIRE, type Fleet, type Galaxy, type Star } from "./model";
import { intersects } from "./empireSet";

/** Speed of the slowest group, at least 3 (004aad10: min of design +0x30, raised to 3). */
export const slowestSpeed = (fleet: Pick<Fleet, "groups">): number => {
  let min = Infinity;
  // A design without an engine has no speed number (weight 0 gives NaN in the engine power / weight division): count it as 0, so it is raised to 3 like any slow ship
  // (otherwise progress became NaN and the fleet never arrived; the native int conversion of that division does not happen with real Constructor designs).
  for (const group of fleet.groups) {
    min = Math.min(min, Number.isFinite(group.design.speed) ? group.design.speed! : 0);
  }
  return Math.max(min, 3);
};

/** 004aad10: one step of travel; the range of every group drops by what was travelled. */
const advanceAlongHop = (fleet: Fleet): void => {
  const before = fleet.progress;
  fleet.progress = Math.min(fleet.progress + slowestSpeed(fleet) * 3, fleet.hopLength);
  const travelled = fleet.progress - before;
  for (const group of fleet.groups) {
    group.range = group.range! - travelled;
  }
};

/** Group kinds that never stop a route for an enemy at the next star: fighters / carriers (4, 5), keepers (8) and 0x6f. */
const KINDS_THAT_DO_NOT_STOP = new Set([4, 5, 8, 0x6f]);

/**
 * 004ad880: with another star left on the route, an enemy of the fleet's owner there cancels the rest of the route (the fleet stays where it is). Not native: a player fleet
 * goes on when another player fleet is already at that star, or when all enemies waiting there were known when the player ordered the route.
 */
const enemyWaitsAtNextStar = (
  g: Galaxy,
  fleet: Fleet,
  next: Star | undefined,
  plannedEnemyFleets: Fleet["plannedEnemyFleets"],
): boolean => {
  if (next === undefined || KINDS_THAT_DO_NOT_STOP.has(fleet.groups[0].kind)) {
    return false;
  }
  const enemies = g.races[fleet.owner].enemies;
  if (fleet.owner === g.player) {
    if (next.fleetOwners.has(g.player)) {
      return false;
    }
    const known = plannedEnemyFleets?.get(next.id);
    if (known) {
      return [...next.fleetOwners].some((owner) => enemies.has(owner) && !known.has(owner));
    }
  }
  return intersects(enemies, next.fleetOwners);
};

/** native 004ada90: one step of one fleet. */
export function moveFleet(ctx: AiCtx, fleet: Fleet): void {
  const { g } = ctx;
  if (fleet.route.length === 0) {
    applyPartnerRange(g, fleet.star!, fleet); // 004aad70 at the fleet's own star
    return;
  }
  advanceAlongHop(fleet);
  if (fleet.progress !== fleet.hopLength) {
    return;
  }
  const path = fleet.route; // [the star just reached, the stars after it ...]
  const plannedEnemyFleets = fleet.plannedEnemyFleets;
  const reached = path[0];
  applyPartnerRange(g, reached, fleet);
  enterOrbit(g, ctx.rng, ctx.tick, ctx.world, ctx.host, fleet, reached);
  if (fleet.owner === NO_EMPIRE || fleet.route.length > 0) {
    return;
  } // killed on arrival, or the arrival handler gave it a new route
  if (enemyWaitsAtNextStar(g, fleet, path[1], plannedEnemyFleets)) {
    return;
  }
  setFleetRoute(g, fleet, path, plannedEnemyFleets);
}

/**
 * native 004adb10: fleets without groups are deleted, then every fleet moves once. The fleets killed during the sweep (owner 9, no groups) are unlinked from the global list at its end;
 * the native does it right after the kill, which nothing in between can observe.
 */
export function stepFleets(ctx: AiCtx): void {
  const { g } = ctx;
  for (const fleet of g.fleets) {
    if (fleet.groups.length === 0 && fleet.owner !== NO_EMPIRE) {
      removeFleet(g, fleet);
    }
  }
  for (const fleet of [...g.fleets]) {
    if (fleet.owner !== NO_EMPIRE) {
      moveFleet(ctx, fleet);
    }
  }
  unlinkKilledFleets(g);
}
