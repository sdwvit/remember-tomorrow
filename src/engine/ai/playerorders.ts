// The orders the player gives a fleet from its context menu on the star map. Native: the item list is built by 004a51e0 (fleet in EAX), the clicked item is
// handled by 004a7580, and the star click that follows a route item is handled by 004a79f0 (route search 004aa200).
import { initRoute, relaxRoutes, routeResult } from "./reach";
import { moveToTransit, setFleetRoute } from "./fleetops";
import {
  applyPartnerRange,
  loadColonyModules,
  loadDescentModules,
  recomputePresence,
  unloadColonyModule,
} from "./arrival";
import { enterOrbit } from "./orbit";
import type { AiCtx } from "./aictx";
import { clearFleetOrders, trimRoute } from "./ordercancel";
import { NO_EMPIRE, type Fleet, type Galaxy, type Star } from "./model";
import { GroupState as S } from "./model";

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
  | "boardColonists" // 004ddac8
  | "boardTroops"; // 004ddae4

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
  } else if (fleet.groups.length === 1 && colonistCapacity(fleet) > 0 && !fleet.autoScout) {
    items.push("autoColonize");
  }
  if (fleet.autoScout) {
    items.push("cancelAutoScout");
  } else if (!autoColonizing && canScout(fleet)) {
    items.push("autoScout");
  }
  if (colonistsAboard(fleet) < colonistCapacity(fleet) && hasSlotOf(star, fleet.owner)) {
    items.push("boardColonists");
  }
  if (troopsAboard(fleet) < troopCapacity(fleet) && hasSlotOf(star, fleet.owner)) {
    items.push("boardTroops");
  }
  return items;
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
  const from = fleet.star!;
  initRoute(g, from, target, fleet.owner, fleet.owner !== g.player ? 0x80000000 : 0xffffffff);
  relaxRoutes(g, fleet.owner, from);
  const route = routeResult(g);
  if (!route) {
    return null;
  }
  let range = Math.min(...fleet.groups.map((grp) => grp.range!));
  for (let i = 0; i + 1 < route.length; i++) {
    if (refuelsAt(g, route[i], fleet)) {
      range = Math.min(...fleet.groups.map((grp) => grp.design.range!));
    }
    range -= route[i].links.find((l) => l.star === route[i + 1])!.dist;
    if (range < 0) {
      return null;
    }
  }
  return route;
}

/**
 * The route items (shortest 004dda60 / safe 004dda74): the next star click gives the fleet its route. Natively both items arm the same mode (004a7580 sets DAT_005b451a = 1
 * for both) and the pathfinder only ever walks through free or partner stars, so there is one command. True when the fleet got a route.
 */
export function orderRoute(g: Galaxy, fleet: Fleet, target: Star): boolean {
  if (target === fleet.star || fleet.route.length > 0) {
    return false;
  }
  const route = planRoute(g, fleet, target);
  if (!route) {
    return false;
  }
  setFleetRoute(g, fleet, route); // 004ad960
  return true;
}

/** "Прервать маршрут" (004ddbac): 004ada60; the hop in progress is finished. */
export const cancelRoute = (fleet: Fleet): void => trimRoute(fleet);

/** "Авто-колонизация" (004dda98): every group goes to state 5, the colonize order the AI uses as well. */
export const startAutoColonize = (fleet: Fleet): void => {
  for (const grp of fleet.groups) {
    grp.state = S.GoToStar;
  }
};
/** "Прервать авто-колонизацию" (004ddaac): 004aab20 + 004ada60. */
export const cancelAutoColonize = (fleet: Fleet): void => {
  clearFleetOrders(fleet);
  trimRoute(fleet);
};

/** Auto scouting (not native, playerscout.ts): the fleet explores unknown stars from the next step on; cancelling keeps the hop in progress, like cancelRoute. */
export const startAutoScout = (fleet: Fleet): void => {
  fleet.autoScout = true;
};
export const cancelAutoScout = (fleet: Fleet): void => {
  fleet.autoScout = false;
  trimRoute(fleet);
};

/** "Взять колонистов на борт" (004ddac8, 004aa520) and "Взять десант на борт" (004ddae4, 004aa380) at the fleet's star; true when a module was loaded. */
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

/** "Напасть" (004dda58, the click handler 004a79f0): the enemy fleet must wait at the same star without a route and belong to another empire. */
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
