// Auto troops (not native): a player's fleet with troop (descent) modules takes troops aboard at one of the player's stars, flies a safe route (no star on the way where a race
// at war with the player or hostile to it has a colony or a fleet, hostileStar) to a star where a race at war with the player (atWarWith) owns a planet and another player
// fleet waits, and lands its troops there, best planet first. The trip is broken off (the hop in progress is finished) when the target stops being one: the waiting fleet
// flew away or was destroyed, or the enemy planets there are gone.
import type { AiCtx } from "./aictx";
import type { Empire, Fleet, Galaxy, Star } from "./model";
import { NO_EMPIRE } from "./model";
import { setFleetRoute } from "./fleetops";
import { trimRoute } from "./ordercancel";
import { boardTroops, canScout, hostileStar, landOnSlot, playerRoute } from "./playerorders";
import { atWarWith, hostileTo } from "./playercolony";
import { canPayDescent } from "./arrival";
import { shortest } from "./playerscout";

const troopsAboard = (f: Fleet): number => f.groups.reduce((n, grp) => n + (grp.descent ?? 0), 0);
export const troopCapacity = (f: Fleet): number => f.groups.reduce((n, grp) => n + grp.design.invasionModules, 0);

/** Auto troops is offered to a fleet that has troop modules and can fly. */
export const canAutoTroops = (fleet: Fleet): boolean => troopCapacity(fleet) > 0 && canScout(fleet);

/** Another player fleet resting at the star, one that is not itself an auto-troops fleet. */
const escorted = (g: Galaxy, star: Star, fleet: Fleet): boolean =>
  star.fleets.some(
    (f) => f !== fleet && f.owner === g.player && f.route.length === 0 && !f.autoTroops && f.groups.length > 0,
  );

/** The slot indices at the star owned by a race `atWar` names. */
const enemySlots = (star: Star, atWar: (owner: Empire) => boolean): number[] =>
  star.slots.flatMap((s, i) => (s.owner !== NO_EMPIRE && atWar(s.owner) ? [i] : []));

/** A star the fleet may land troops at: a planet of a race at war with the player and another player fleet resting there. */
export const troopTargetOk = (g: Galaxy, star: Star, fleet: Fleet, atWar: (owner: Empire) => boolean): boolean =>
  enemySlots(star, atWar).length > 0 && escorted(g, star, fleet);

/** The first of `stars` (nearest first, over the stars `pass` allows on the way) the fleet has a safe route to that its range covers, with that route. */
const nearestRoute = (
  g: Galaxy,
  fleet: Fleet,
  stars: (s: Star) => boolean,
  avoid: (s: Star) => boolean,
): Star[] | null => {
  const from = fleet.star!;
  const { dist } = shortest(g, [from], (s) => !avoid(s));
  const byDistance = [...dist].filter(([s]) => s !== from && stars(s)).sort((a, b) => a[1] - b[1]);
  for (const [t] of byDistance) {
    const route = playerRoute(g, fleet, t, avoid);
    if (route) {
      return route;
    }
  }
  return null;
};

/** Lands the fleet's troops on the enemy planets of its star, best planet (highest slot value) first; true when one was landed. */
const landTroops = (ctx: AiCtx, fleet: Fleet, atWar: (owner: Empire) => boolean): boolean => {
  const star = fleet.star!;
  let landed = false;
  while (troopsAboard(fleet) > 0) {
    const slots = enemySlots(star, atWar).sort((a, b) => star.slots[b].value - star.slots[a].value);
    if (slots.length === 0 || !landOnSlot(ctx, fleet, "landTroops", slots[0])) {
      break;
    }
    landed = true;
  }
  return landed;
};

/** A fleet that found nothing to do: where it stood, its troops, and the step it looks again at anyway. */
const idle = new WeakMap<Fleet, { star: Star; troops: number; retry: number }>();
const IDLE_RETRY_STEPS = 10;

/** One step of a resting auto-troops fleet. */
function orderTroopFleet(
  ctx: AiCtx,
  fleet: Fleet,
  atWar: (owner: Empire) => boolean,
  avoid: (s: Star) => boolean,
): void {
  const { g } = ctx;
  const star = fleet.star!;
  fleet.troopTarget = undefined;
  if (troopsAboard(fleet) > 0 && troopTargetOk(g, star, fleet, atWar)) {
    if ([...star.fleetOwners].some(atWar)) {
      fleet.idle = { reason: "enemyFleetAt", star };
      return;
    }
    landTroops(ctx, fleet, atWar);
    fleet.idle = undefined;
    if (troopsAboard(fleet) > 0 || fleet.route.length > 0 || fleet.star !== star) {
      return;
    }
  }
  const was = idle.get(fleet);
  if (was && was.star === star && was.troops === troopsAboard(fleet) && ctx.tick < was.retry) {
    return;
  }
  const sleep = (reason: NonNullable<Fleet["idle"]>): void => {
    fleet.idle = reason;
    idle.set(fleet, { star, troops: troopsAboard(fleet), retry: ctx.tick + IDLE_RETRY_STEPS });
  };
  const go = (route: Star[] | null, target?: Star): boolean => {
    if (!route) {
      return false;
    }
    idle.delete(fleet);
    fleet.idle = undefined;
    fleet.troopTarget = target;
    setFleetRoute(g, fleet, route);
    return true;
  };
  if (troopsAboard(fleet) === 0) {
    const own = (s: Star): boolean => s.slots.some((sl) => sl.owner === g.player);
    if (own(star) && canPayDescent(g, star, g.player)) {
      boardTroops(g, fleet);
      idle.delete(fleet);
      fleet.idle = undefined;
      return; // goes for a target next step
    }
    if (go(nearestRoute(g, fleet, (s) => own(s) && canPayDescent(g, s, g.player), avoid))) {
      return;
    }
    if (own(star)) {
      sleep({ reason: "waitTroops", star });
    } else if (!go(nearestRoute(g, fleet, own, avoid))) {
      sleep({ reason: "noTroopStar" });
    }
    return;
  }
  const route = nearestRoute(g, fleet, (s) => troopTargetOk(g, s, fleet, atWar), avoid);
  if (!go(route, route?.[route.length - 1])) {
    sleep({ reason: "noTroopTarget" });
  }
}

/** Every step: the player's auto-troops fleets on the way break off a trip whose target is no longer one, the resting ones get their next order. */
export function orderPlayerTroopFleets(ctx: AiCtx): void {
  const { g } = ctx;
  let atWar: ((owner: Empire) => boolean) | undefined;
  let avoid: ((s: Star) => boolean) | undefined;
  for (const fleet of g.fleets) {
    if (!fleet.autoTroops || fleet.owner !== g.player || !fleet.star || fleet.groups.length === 0) {
      continue;
    }
    atWar ??= atWarWith(ctx, g.player);
    avoid ??= hostileStar(hostileTo(ctx, g.player));
    if (fleet.route.length !== 0) {
      const target = fleet.troopTarget;
      if (target && !troopTargetOk(g, target, fleet, atWar)) {
        trimRoute(fleet); // the escort flew away or was destroyed, or the planets are taken: finish the hop and look again
        fleet.troopTarget = undefined;
      }
      continue;
    }
    if (!canAutoTroops(fleet)) {
      fleet.autoTroops = false; // the ships with troop modules left the fleet
      fleet.troopTarget = undefined;
      continue;
    }
    orderTroopFleet(ctx, fleet, atWar, avoid);
  }
}
