// The orders the player gives a fleet from its context menu on the star map. Native: the item list is built by 004a51e0 (fleet in EAX), the clicked item is
// handled by 004a7580, and the star click that follows a route item is handled by 004a79f0 (route search 004aa200).
import { findRoute as findRouteFor } from "./reach";
import { partnersCover } from "./starlists";
import { createFleet, removeFleet, moveToTransit, setFleetRoute } from "./fleetops";
import {
  applyPartnerRange,
  colonyLoadingProblem,
  hasAcademyAt,
  loadColonyModules,
  loadDescentModules,
  recomputePresence,
  unloadColonyModule,
} from "./arrival";
import { enterOrbit } from "./orbit";
import type { AiCtx } from "./aictx";
import { clearFleetOrders, trimRoute } from "./ordercancel";
import { NO_EMPIRE, type Empire, type Fleet, type Galaxy, type ShipGroup, type Star } from "./model";
import { isSatellite, isHangarCraft, GroupState as S, hangarDivisor } from "./model";

/** The entries of the fleet menu, in the order the native builder lists them (004a51e0). "Fleet formation" (004ddafc) is not an order and is left to the UI. */
export type FleetMenuItem =
  | "cancelRoute" // 004ddbac: abort the route
  | "cancelAutoColonize" // 004ddaac
  | "cancelAutoScout" // not native
  | "route" // 004dda60 shortest and 004dda74 safe route: the native handler arms the same mode for both (see orderRoute)
  | "attack" // 004dda58
  | "landTroops" // 004dda48
  | "landColonists" // 004ddb98
  | "colonize" // 004dda88
  | "autoColonize" // 004dda98
  | "autoScout" // not native: playerscout.ts
  | "cancelAutoTroops" // not native
  | "autoTroops" // not native: playertroops.ts
  | "boardColonists" // 004ddac8
  | "boardTroops" // 004ddae4
  | "pickUpSatellites"
  | "deploySatellites"
  | "breakDownFleet";

/** Hull size indices 0–3 are fighters and shuttles; Corvette starts at 4. */
const canSeparateShip = (group: ShipGroup): boolean => group.design.sizeIndex >= 4;

export const boardingCost = (group: ShipGroup): number =>
  canSeparateShip(group) || group.children.length || group.design.hangarLimit
    ? Infinity
    : hangarDivisor(group.design);

export const availableHangar = (group: ShipGroup): number =>
  (group.design.hangarLimit ?? 0) > 0 ? group.loaded : 0;

const sum = (fleet: Fleet, of: (g: Fleet["groups"][number]) => number): number =>
  fleet.groups.reduce((n, g) => n + of(g), 0);
const colonistsAboard = (f: Fleet): number => sum(f, (g) => g.modules);
const troopsAboard = (f: Fleet): number => sum(f, (g) => g.descent ?? 0);
const colonistCapacity = (f: Fleet): number => sum(f, (g) => g.design.colonyModules ?? 0);
const troopCapacity = (f: Fleet): number => sum(f, (g) => g.design.invasionModules);

/** 004a4c20: slots of the star owned by someone who is neither the player nor nobody (troops can land there). */
const hasForeignSlot = (g: Galaxy, star: Star): boolean =>
  star.slots.some((s) => s.owner !== g.player && s.owner !== NO_EMPIRE);
/** 004a4c90: a slot nobody owns (colonists can settle there). */
const hasFreeSlot = (star: Star): boolean => star.slots.some((s) => s.owner === NO_EMPIRE);
const hasSlotOf = (star: Star, e: number): boolean => star.slots.some((s) => s.owner === e);

export function boardingProblem(g: Galaxy, fleet: Fleet): string | null {
  if (fleet.route.length) {
    return "This fleet has an active route.";
  }
  if (!fleet.star) {
    return "This fleet is between stars.";
  }
  if (colonistsAboard(fleet) >= colonistCapacity(fleet)) {
    return "No empty colony modules.";
  }
  return colonyLoadingProblem(g, fleet.star, fleet.owner);
}

const freeBays = (ship: ShipGroup) => (ship.design.satelliteBays ?? 0) - ship.children.filter(isSatellite).length;

function* satellitesAt(star: Star, owner: Empire) {
  for (const source of [...star.fleets]) {
    if (source.owner !== owner || source.route.length || star.transit.includes(source)) {
      continue;
    }
    for (const ship of [...source.groups]) {
      if (isSatellite(ship) && (ship.owner ?? source.owner) === owner) {
        yield { source, ship };
      }
    }
  }
}

export function pickUpSatellites(g: Galaxy, fleet: Fleet) {
  const available = satellitesAt(fleet.star!, fleet.owner);
  for (const carrier of [...fleet.groups]) {
    for (let slots = freeBays(carrier); slots > 0; slots--) {
      const next = available.next();
      if (next.done) {
        return;
      }
      const { source, ship } = next.value;
      source.groups.splice(source.groups.indexOf(ship), 1);
      carrier.children.push(ship);
      source.owners = new Set(source.groups.map((group) => group.owner ?? source.owner));
      if (!source.groups.length) {
        removeFleet(g, source);
        g.fleets.splice(g.fleets.indexOf(source), 1);
      }
    }
  }
}

export function deploySatellites(g: Galaxy, fleet: Fleet) {
  const satellites = fleet.groups.flatMap((ship) => ship.children.filter(isSatellite));
  for (const ship of fleet.groups) {
    ship.children = ship.children.filter(isHangarCraft);
  }
  createFleet(g, satellites, fleet.star!);
}

/** 004a51e0: what the menu of a fleet offers. A fleet with a route only offers to abort it (and the auto colonization); the order of the items is the native order. */
export function fleetMenuItems(g: Galaxy, fleet: Fleet): FleetMenuItem[] {
  const items: FleetMenuItem[] = [];
  const star = fleet.star!;
  const autoColonizing = fleet.groups.length === 1 && colonistCapacity(fleet) > 0 && fleet.groups[0].state !== S.Free;
  if (fleet.route.length > 0) {
    items.push("cancelRoute");
    if (autoColonizing) {
      items.push("cancelAutoColonize");
    }
    if (fleet.autoScout) {
      items.push("cancelAutoScout");
    }
    if (fleet.autoTroops) {
      items.push("cancelAutoTroops");
    }
    return items;
  }
  items.push("route");
  if (star.fleets.some((f) => f.owner !== fleet.owner)) {
    items.push("attack");
  }
  if (troopsAboard(fleet) > 0 && hasForeignSlot(g, star)) {
    items.push("landTroops");
  }
  if (colonistsAboard(fleet) > 0 && hasSlotOf(star, g.player)) {
    items.push("landColonists");
  }
  if (colonistsAboard(fleet) > 0 && hasFreeSlot(star)) {
    items.push("colonize");
  }
  if (autoColonizing) {
    items.push("cancelAutoColonize");
  } else if (fleet.groups.length === 1 && colonistCapacity(fleet) > 0 && !fleet.autoScout && !fleet.autoTroops) {
    items.push("autoColonize");
  }
  if (fleet.autoScout) {
    items.push("cancelAutoScout");
  } else if (!autoColonizing && !fleet.autoTroops && canScout(fleet)) {
    items.push("autoScout");
  }
  if (fleet.autoTroops) {
    items.push("cancelAutoTroops");
  } else if (!autoColonizing && !fleet.autoScout && troopCapacity(fleet) > 0 && canScout(fleet)) {
    items.push("autoTroops");
  }
  if (!boardingProblem(g, fleet)) {
    items.push("boardColonists");
  }
  if (troopsAboard(fleet) < troopCapacity(fleet) && hasAcademyAt(g, star, fleet.owner)) {
    items.push("boardTroops");
  }
  if (!star.transit.includes(fleet) && fleet.groups.some((ship) => ship.design.satelliteBays)) {
    if (fleet.groups.some((ship) => freeBays(ship) > 0) && !satellitesAt(star, fleet.owner).next().done) {
      items.push("pickUpSatellites");
    }
    if (fleet.groups.some((ship) => ship.children.some(isSatellite))) {
      items.push("deploySatellites");
    }
  }
  if (fleet.groups.length > 1 && !star.transit.includes(fleet) && fleet.groups.some(canSeparateShip)) {
    items.push("breakDownFleet");
  }
  return items;
}

/** Separate the eligible ships at the current star, keeping small craft (or the first ship) in the original fleet. */
export function breakDownFleet(g: Galaxy, fleet: Fleet): void {
  const singles = fleet.groups.filter(canSeparateShip);
  const remaining = fleet.groups.filter((group) => !canSeparateShip(group));
  if (remaining.length === 0) {
    remaining.push(singles.shift()!);
  }
  fleet.groups = remaining;
  fleet.owners = new Set(remaining.map((group) => group.owner ?? fleet.owner));
  for (const group of singles) {
    group.owner ??= fleet.owner;
    createFleet(g, [group], fleet.star!);
  }
}

/** Auto scouting (not native) needs every ship to have a fuel tank and an engine. */
export const canScout = (fleet: Fleet): boolean =>
  fleet.groups.length > 0 &&
  fleet.groups.every(
    (grp) => (grp.design.range ?? 0) > 0 && Number.isFinite(grp.design.speed) && grp.design.speed! > 0,
  );

/** 004aadd0: every group has a partner (level 2 or more) of its race present at the star, so the fleet gets its range back there. */
export const refuelsAt = (g: Galaxy, star: Star, fleet: Fleet): boolean =>
  fleet.groups.every((grp) => {
    const levels = g.races[grp.owner!].partners;
    return levels.length < 0x20 && levels.some((level, i) => level >= 2 && star.presence.has(i));
  });

/**
 * 004aa200: the route of the fleet to `target` or null: the search of 004aeb80 / 004aed80 / 004aecc0, then the range check: the smallest range of the groups is spent
 * hop by hop and reset to the design range at every star where the fleet is refuelled (004aadd0, 004aa7e0); the route is refused when the range runs out before the end.
 */
export function planRoute(g: Galaxy, fleet: Fleet, target: Star): Star[] | null {
  const route = findRoute(g, fleet, target);
  return route && !routeShortfall(g, fleet, route) ? route : null;
}

/** The search part of planRoute (004aeb80 / 004aed80 / 004aecc0) without the range check: the star path to `target`, or null when there is none. */
export function findRoute(g: Galaxy, fleet: Fleet, target: Star): Star[] | null {
  const from = fleet.star!;
  return findRouteFor(g, from, target, fleet.owner);
}

/**
 * The range check of planRoute: the stretch between refuelling stars that the fleet's range misses by the most, as the fuel it needs (the stretch's length up to the next
 * refuelling star or the end) and the fuel it has at its start (the groups' smallest range, the design range after a refuel); null when the range covers the route.
 */
export function routeShortfall(g: Galaxy, fleet: Fleet, route: Star[]): { need: number; have: number } | null {
  let have = fuelNow(fleet),
    need = 0,
    worst: { need: number; have: number } | null = null;
  const close = () => {
    if (need > have && (!worst || need - have > worst.need - worst.have)) {
      worst = { need, have };
    }
  };
  for (let i = 0; i + 1 < route.length; i++) {
    if (refuelsAt(g, route[i], fleet)) {
      close();
      have = fuelFull(fleet);
      need = 0;
    }
    need += route[i].links.find((l) => l.star === route[i + 1])!.dist;
  }
  close();
  return worst;
}

/**
 * The fuel a trip along `route` burns (map units: a group's range is the fuel its tanks hold): every group flies the route hop by hop, burning the hop's length and getting
 * its design range back at a refuelling star (as planRoute counts it). used: the fuel at the start minus the fuel left at the end (0 when refuelling leaves more), the most
 * over the groups. short: the first hop that needs more fuel than the group has at its start (the one short by the most over the groups), null when every hop is covered.
 */
export function tripFuel(
  g: Galaxy,
  fleet: Fleet,
  route: readonly Star[],
): { used: number; short: { need: number; have: number } | null } {
  const refuels = route.map((s) => refuelsAt(g, s, fleet));
  let used = 0,
    short: { need: number; have: number } | null = null;
  for (const grp of fleet.groups) {
    const full = grp.design.range ?? 0,
      start = Math.min(full, Math.max(0, grp.range ?? full));
    let fuel = start;
    for (let i = 0; i + 1 < route.length; i++) {
      if (refuels[i]) {
        fuel = full;
      }
      const d = route[i].links.find((l) => l.star === route[i + 1])!.dist;
      if (d > fuel) {
        if (!short || d - fuel > short.need - short.have) {
          short = { need: d, have: fuel };
        }
        break;
      }
      fuel -= d;
    }
    used = Math.max(used, start - fuel);
  }
  return { used, short };
}

const fuelNow = (fleet: Fleet): number => Math.min(...fleet.groups.map((grp) => grp.range!));
const fuelFull = (fleet: Fleet): number => Math.min(...fleet.groups.map((grp) => grp.design.range!));

/**
 * Not native: whether the player knows a star the way the star map shows it: stars it knows itself and those a race with a military agreement (partnership level 1 or
 * more) knows, which shares its deep-space early-warning data (views/snapshot.ts knownStarsOf). The player's route orders walk these.
 */
export const playerKnows = (g: Galaxy): ((star: Star) => boolean) => {
  const levels = g.races[g.player]?.partners ?? [];
  const sharing = levels.flatMap((level, e) => (e !== g.player && level >= 1 ? [e] : []));
  return (star) => star.knownBy.has(g.player) || sharing.some((e) => star.knownBy.has(e));
};

/**
 * Not native: the shortest route to `target` that the fleet's range covers, refuelling on the way (a stretch between refuelling stars is at most the design range, the first one
 * at most the fuel left), with `extra` fuel added to both; the links are walked as 004aed80 walks them. Null when there is none. With `pass` (the player's route orders)
 * the route goes through the stars `pass` allows in place of 004aed80's rule (no fleets or only partner fleets); the target is always allowed. It also walks the links
 * the star map shows (playerKnows: a link with a known end), so a star known only through a partner's shared data can lead on to an unknown one.
 */
export function fuelRoute(
  g: Galaxy,
  fleet: Fleet,
  target: Star,
  extra = 0,
  pass?: (star: Star) => boolean,
): Star[] | null {
  type Label = { star: Star; dist: number; leg: number; refuelled: boolean; prev: Label | null };
  const e = fleet.owner,
    now = fuelNow(fleet) + extra,
    full = fuelFull(fleet) + extra;
  const knows = pass ? playerKnows(g) : (star: Star) => star.knownBy.has(e);
  const labels = new Map<Star, Label[]>();
  const open: Label[] = [{ star: fleet.star!, dist: 0, leg: 0, refuelled: false, prev: null }];
  // a label is useless when another at its star came no farther, burnt no more since the last refuel and has a tank at least as big
  const dominated = (l: Label) =>
    (labels.get(l.star) ?? []).some(
      (o) => o !== l && o.dist <= l.dist && o.leg <= l.leg && (o.refuelled || !l.refuelled),
    );
  while (open.length > 0) {
    let k = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].dist < open[k].dist) {
        k = i;
      }
    }
    const cur = open.splice(k, 1)[0];
    if (dominated(cur)) {
      continue;
    }
    if (cur.star === target) {
      const path: Star[] = [];
      for (let l: Label | null = cur; l; l = l.prev) {
        path.unshift(l.star);
      }
      return path;
    }
    const refuel = refuelsAt(g, cur.star, fleet),
      refuelled = refuel || cur.refuelled,
      limit = refuelled ? full : now;
    for (const link of cur.star.links) {
      const to = link.star;
      if (!knows(cur.star) && !knows(to)) {
        continue;
      }
      if (to !== target && (pass ? !pass(to) : to.fleetOwners.size > 0 && !partnersCover(g.races[e], to.fleetOwners))) {
        continue;
      }
      const next: Label = {
        star: to,
        dist: cur.dist + link.dist,
        leg: (refuel ? 0 : cur.leg) + link.dist,
        refuelled,
        prev: cur,
      };
      if (next.leg > limit || dominated(next)) {
        continue;
      }
      labels.set(to, [
        ...(labels.get(to) ?? []).filter(
          (o) => !(next.dist <= o.dist && next.leg <= o.leg && (next.refuelled || !o.refuelled)),
        ),
        next,
      ]);
      open.push(next);
    }
  }
  return null;
}

/** Not native: a star where a race `hostile` names (hostileTo: at war with the player or hostile to it) has a colony or a fleet. */
export const hostileStar =
  (hostile: (owner: Empire) => boolean) =>
  (star: Star): boolean =>
    star.slots.some((sl) => hostile(sl.owner)) || [...star.fleetOwners].some(hostile);

/** Not native: the stars the player's "Safe route" avoids: hostile stars (hostileStar) where no player fleet is. */
export const unsafeStar =
  (g: Galaxy, hostile: (owner: Empire) => boolean) =>
  (star: Star): boolean =>
    !star.fleetOwners.has(g.player) && hostileStar(hostile)(star);

/**
 * Not native: the route a player's route order gives the fleet, the shortest one its range covers, refuelling on the way. Natively (004aed80) the search never walks
 * through a star with a fleet of a race that is not a partner, the rule of the AI's moves; the player picks the route, so "Shortest route" goes through any star and
 * "Safe route" (`avoid` given) through any star `avoid` does not name (unsafeStar). The target is always allowed.
 */
export function playerRoute(g: Galaxy, fleet: Fleet, target: Star, avoid?: (star: Star) => boolean): Star[] | null {
  return fuelRoute(g, fleet, target, 0, playerPass(avoid));
}

/** The stars a player's route may go through: all of them, or those `avoid` does not name. */
export const playerPass =
  (avoid?: (star: Star) => boolean) =>
  (star: Star): boolean =>
    !avoid?.(star);

/**
 * The route items (shortest 004dda60 / safe 004dda74): the next star click gives the fleet its route. Natively both items arm the same mode (004a7580 sets DAT_005b451a = 1
 * for both) and the pathfinder only ever walks through free or partner stars; here "Safe route" passes `avoid` (unsafeStar) and "Shortest route" goes anywhere
 * (playerRoute). True when the fleet got a route.
 */
export function orderRoute(
  g: Galaxy,
  fleet: Fleet,
  target: Star,
  avoid?: (star: Star) => boolean,
  atWar = (owner: Empire) => g.races[fleet.owner].enemies.has(owner),
): boolean {
  if (target === fleet.star || fleet.route.length > 0) {
    return false;
  }
  const route = playerRoute(g, fleet, target, avoid);
  if (!route) {
    return false;
  }
  // The player chose this route with its current risks. Remember the enemies already waiting at its stops.
  const plannedEnemyFleets = new Map<number, Set<Empire>>();
  for (const star of route.slice(1)) {
    const owners = [...star.fleetOwners].filter(atWar);
    if (owners.length > 0) {
      plannedEnemyFleets.set(star.id, new Set(owners));
    }
  }
  setFleetRoute(g, fleet, route, plannedEnemyFleets); // 004ad960
  return true;
}

/** "Abort route" (004ddbac): 004ada60; the hop in progress is finished. */
export const cancelRoute = (fleet: Fleet): void => trimRoute(fleet);

/** "Auto-colonization" (004dda98): every group goes to state 5, the colonize order the AI uses as well. */
export const startAutoColonize = (fleet: Fleet): void => {
  for (const grp of fleet.groups) {
    grp.state = S.GoToStar;
  }
};
/** "Abort auto-colonization" (004ddaac): 004aab20 + 004ada60. */
export const cancelAutoColonize = (fleet: Fleet): void => {
  fleet.idle = undefined;
  clearFleetOrders(fleet);
  trimRoute(fleet);
};

/** Auto scouting (not native, playerscout.ts): the fleet explores unknown stars from the next step on; cancelling keeps the hop in progress, like cancelRoute. */
export const startAutoScout = (fleet: Fleet): void => {
  fleet.autoScout = true;
};
export const cancelAutoScout = (fleet: Fleet): void => {
  fleet.autoScout = false;
  fleet.idle = undefined;
  trimRoute(fleet);
};

/** Auto troops (not native, playertroops.ts): from the next step on the fleet boards troops and lands them where a race at war with the player has a planet and another
 *  player fleet waits; cancelling keeps the hop in progress, like cancelRoute. */
export const startAutoTroops = (fleet: Fleet): void => {
  fleet.autoTroops = true;
};
export const cancelAutoTroops = (fleet: Fleet): void => {
  fleet.autoTroops = false;
  fleet.troopTarget = undefined;
  fleet.idle = undefined;
  trimRoute(fleet);
};

/** "Take colonists aboard" (004ddac8, 004aa520) and "Take troops aboard" (004ddae4, 004aa380) at the fleet's star; true when a module was loaded. */
export const boardColonists = (g: Galaxy, fleet: Fleet): boolean => loadColonyModules(g, fleet, g.player);
export const boardTroops = (g: Galaxy, fleet: Fleet): boolean => loadDescentModules(g, fleet, g.player);

/** The kinds of planet slot a fleet can act on: free ones to colonize (004a4c60 counts the empty slots), the player's own to land colonists on, foreign ones to land troops on (004a4c20). */
export type SlotOrder = "colonize" | "landColonists" | "landTroops";
const slotMatches = (g: Galaxy, order: SlotOrder, owner: number): boolean => {
  if (order === "colonize") {
    return owner === NO_EMPIRE;
  }
  if (order === "landColonists") {
    return owner === g.player;
  }
  return owner !== g.player && owner !== NO_EMPIRE;
};
/** The slot indices the slot dialog (004a4cd0) offers for the order, in slot order. */
export const slotChoices = (g: Galaxy, fleet: Fleet, order: SlotOrder): number[] =>
  fleet.star!.slots.flatMap((s, i) => (slotMatches(g, order, s.owner) ? [i] : []));

/** "Attack" (004dda58, the click handler 004a79f0): the enemy fleet must wait at the same star without a route and belong to another empire. */
export const canAttack = (g: Galaxy, fleet: Fleet, enemy: Fleet): boolean =>
  enemy.star === fleet.star && enemy.route.length === 0 && enemy.owner !== g.player && enemy.owner !== NO_EMPIRE;

/** 004a79f0: war with the owner of the target (0044f210) when it is not already the fleet's own, then the fleet leaves and re-enters the orbit (004ad8e0, 004ad290), which starts the battle. */
export function attackFleet(ctx: AiCtx, fleet: Fleet, enemy: Fleet): boolean {
  if (!canAttack(ctx.g, fleet, enemy)) {
    return false;
  }
  if (fleet.owner !== enemy.owner) {
    ctx.host.startWar(ctx.g, fleet.owner, enemy.owner);
  }
  const star = fleet.star!;
  moveToTransit(fleet);
  enterOrbit(ctx.g, ctx.rng, ctx.tick, ctx.world, ctx.host, fleet, star);
  return true;
}

/**
 * The planet chosen in the slot dialog (004a4fc0): colonize takes a free slot, landColonists settles on an own planet, landTroops invades a foreign one. One colonist / trooper is used up
 * (004aa340 / 004aa320) and the planet changes hands through the economy (0042f850). True when the order was carried out.
 */
export function landOnSlot(ctx: AiCtx, fleet: Fleet, order: SlotOrder, slotIndex: number): boolean {
  const { g, host } = ctx;
  const star = fleet.star!;
  const slot = star.slots[slotIndex];
  if (!slot || !slotMatches(g, order, slot.owner) || !fleetMenuItems(g, fleet).includes(order)) {
    return false;
  }
  if (order === "landTroops") {
    if (fleet.owner !== slot.owner) {
      host.startWar(g, fleet.owner, slot.owner);
    } // 0044f210
    moveToTransit(fleet);
    enterOrbit(g, ctx.rng, ctx.tick, ctx.world, host, fleet, star);
    if (fleet.owner !== g.player) {
      return true;
    }
    for (const grp of fleet.groups) {
      if ((grp.descent ?? 0) > 0) {
        grp.descent = grp.descent! - 1;
        break;
      }
    } // 004aa320
    slot.owner = g.player;
    recomputePresence(star);
    host.colonize(g, slotIndex, star, g.player, true);
  } else {
    if (order === "colonize") {
      slot.owner = g.player;
      recomputePresence(star);
    }
    host.colonize(g, slotIndex, star, g.player, false);
    unloadColonyModule(fleet);
  }
  for (const f of star.fleets) {
    if (f.owner === g.player) {
      applyPartnerRange(g, star, f);
    }
  } // 004aad70
  return true;
}
