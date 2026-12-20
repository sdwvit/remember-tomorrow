// The per-fleet order handlers of the AI turn (c16_ai_orders): 0049b610 (colony ships), 0049b4c0 (kind 1), 0049bb40 (invaders), 0049bfc0 (attackers), 0049c580 (state 7), 0049c630 (gift to the player)
// and the star-search helpers they use (00498630, 00498ba0, 00498d10, 00498d70, 00498f30, 00498de0, 00498980, 0049be80, 00499030, 0049ade0, 00498ca0, 00498f70, 0049aa00, 0049bad0, 0049ae80, 0049ab20, 004aa780).
// Debug logs (00485670) are dropped. Group byte +8 is `dpn`; resetting it to 0 is part of every "reset orders" below (native: state +2, target +4, byte +8 cleared).
import { INT32_MIN, UINT32_MAX } from "./nativeInts";
import type { AiCtx } from "./aictx";
import { canPayColony, canPayDescent, descentLoaded, killFleet, stocks } from "./arrival";
import { availableFightersToLoad } from "./fighters";
import { moveToTransit, setFleetRoute } from "./fleetops";
import { nearestFreeStar } from "./forces";
import { hangarIsFull, invasionModulesTotal, lazyDesign, prepareInvasion } from "./invasion";
import { addInvasion, isInvasionStart, targetStartingFrom } from "./invasionlist";
import {
  GroupKind,
  GroupState as S,
  hangarDivisor,
  type Empire,
  type Fleet,
  type InvasionRecord,
  type PlanBucket,
  type Star,
  type StarNode,
} from "./model";
import { enterOrbit } from "./orbit";
import { addPlan } from "./plans";
import { fuelRoute, routeShortfall } from "./playerorders";
import { initRoute, routeLimit, relaxRoutes, routeResult } from "./reach";
import { buildDistList, nearestOwnStar, UNREACHED } from "./starlists";
import { pickTargetStar } from "./targets";
import { secondaryAttackOf } from "./tuning";
import { intersects, othersOf } from "./empireSet";
import { firstPlanetIndex } from "./planetindex";

/** The largest distance a reachable list node can have: the native loops stop at `0x7ffffffe < dist`. */
const LAST_REACHABLE = UNREACHED - 1;

/** 004aab20 (fleet) and the inlined "reset" loops: state 0, target null and byte +8 (dpn) 0 on every group. */
export const resetOrders = (fleet: Fleet): void => {
  for (const group of fleet.groups) {
    group.state = S.Free;
    group.target = null;
    group.dpn = 0;
  }
};

export const setOrders = (fleet: Fleet, state: number, target: Star | null): void => {
  for (const group of fleet.groups) {
    group.state = state;
  }
  for (const group of fleet.groups) {
    group.target = target;
  }
};

/**
 * 004aef10 (to, e, from) = 004aeb80 + 004aed80 + 004aecc0: the route from -> to for empire e (origin first), or null. The maximum length is 0x80000000 for the AI races and
 * 0xffffffff for the player. Not native: with the fleet given (it stands at `from`), a route its fuel does not cover is swapped for the shortest one it does cover, refuelling
 * on the way (fuelRoute), when there is one; the range comes from the fuel tanks, so the native shortest route would leave the fleet stranded short of fuel.
 */
export const routeTo = (ctx: AiCtx, from: Star, to: Star, e: Empire, fleet?: Fleet): Star[] | null => {
  initRoute(ctx.g, from, to, e, routeLimit(ctx.g, e));
  relaxRoutes(ctx.g, e, from);
  const route = routeResult(ctx.g);
  if (route === null || fleet === undefined || fleet.star !== from || !routeShortfall(ctx.g, fleet, route)) {
    return route;
  }
  return fuelRoute(ctx.g, fleet, to) ?? route;
};

/** moveToTransit (004ad8e0) + enterOrbit (004ad290) at the fleet's own star: the order handlers' "arrive here" step. */
export const arriveHere = (ctx: AiCtx, fleet: Fleet, star: Star): void => {
  moveToTransit(fleet);
  enterOrbit(ctx.g, ctx.rng, ctx.tick, ctx.world, ctx.host, fleet, star);
};

/** 0049ae80 (e): for every empire a whose route was blocked in the last search (g.reach.blocked), that is not an enemy of e, is not a partner yet and knows e: ask for a partnership
 *  (the player through a script event, others through the script VM). */
export const requestPartnership = (ctx: AiCtx, e: Empire): void => {
  const { g } = ctx;
  const row = g.races[e];
  for (let other = 0; other < 9; other++) {
    if (!g.reach.blocked.has(other)) {
      continue;
    }
    if (row.enemies.has(other)) {
      continue;
    }
    if (!(row.partners.length <= other || row.partners[other] === 0)) {
      continue;
    }
    if (!row.knownBy.has(other)) {
      continue;
    }
    const statement = `REQUEST PARTNERSHIP ${e}`;
    if (other === g.player) {
      ctx.host.scriptEvent(g, statement, [{ kind: 0, value: other }]);
    } else {
      ctx.script.ask(statement, [{ kind: 0, value: other }]);
    }
  }
};

/** 0049ab20 (e, mask): e declares war on every present empire of `targets` that is not e itself and not an enemy yet. */
export const declareWarOn = (ctx: AiCtx, e: Empire, targets: ReadonlySet<Empire>): void => {
  const { g } = ctx;
  for (let other = 0; other < 9; other++) {
    if (other === e || !g.races[other].present || !targets.has(other) || g.races[e].enemies.has(other)) {
      continue;
    }
    ctx.host.startWar(g, e, other);
  }
};

/** 00498f70 (star, e): an invader fleet of e (head group kind 6, state 4) is already heading for the star. */
export const invaderHeadingTo = (ctx: AiCtx, star: Star, e: Empire): boolean =>
  ctx.g.fleets.some(
    (f) =>
      f.owner === e &&
      f.groups[0].kind === GroupKind.Invader &&
      f.groups[0].state === S.Attack &&
      f.groups[0].target === star,
  );

/** 0049aa00 (star, e): a moving fleet of an enemy of e has the star on its route. */
export const enemyHeadingTo = (ctx: AiCtx, star: Star, e: Empire): boolean =>
  ctx.g.fleets.some((f) => f.route.length > 0 && ctx.g.races[e].enemies.has(f.owner) && f.route.includes(star));

/** 0049bad0 (star, e): no empire owning a slot of the star (other than e) has a fleet there, and no enemy of e has one either. */
export const noForeignFleetAt = (ctx: AiCtx, star: Star, e: Empire): boolean => {
  for (const slot of star.slots) {
    if (slot.owner !== e && star.fleetOwners.has(slot.owner)) {
      return false;
    }
  }
  return !intersects(ctx.g.races[e].enemies, star.fleetOwners);
};

/** 00498ba0 (from, e): the star an invader should go to: first (by distance from `from`) a star with enemy presence, no enemy fleet, an own fleet, and no invader heading for it; else the first such star without the own-fleet condition. */
export const findInvasionStar = (ctx: AiCtx, from: Star, e: Empire): Star | null => {
  const { g } = ctx;
  const enemies = g.races[e].enemies;
  const list = buildDistList(g, from, e);
  // invaderHeadingTo for every star at once: the stars e's invader fleets are heading for (nothing below changes a fleet), gathered on first need
  let invaded: Set<Star | null> | undefined;
  const invaderGoes = (star: Star): boolean => {
    invaded ??= new Set(
      g.fleets
        .filter((f) => f.owner === e && f.groups[0].kind === GroupKind.Invader && f.groups[0].state === S.Attack)
        .map((f) => f.groups[0].target),
    );
    return invaded.has(star);
  };
  for (let node = list; node !== null && node.dist <= LAST_REACHABLE; node = node.next) {
    const star = node.star;
    if (
      intersects(star.presence, enemies) &&
      !intersects(star.fleetOwners, enemies) &&
      star.fleetOwners.has(e) &&
      !invaderGoes(star)
    ) {
      return star;
    }
  }
  for (let node = list; node !== null && node.dist <= LAST_REACHABLE; node = node.next) {
    const star = node.star;
    if (intersects(star.presence, enemies) && !intersects(star.fleetOwners, enemies) && !invaderGoes(star)) {
      return star;
    }
  }
  return null;
};

/** 00498630 (from, flag, e, maxDist): the first star (by distance, under maxDist) where e is present without enemy fleets and can pay a module (flag 0: colony module 0042fc00, else descent module 0042fe50);
 *  failing that the star where e holds the planet with the largest float stock +0x5c (truncated), or null. */
export const findPayingStar = (ctx: AiCtx, from: Star, flag: number, e: Empire, maxDist: number): Star | null => {
  const { g } = ctx;
  let bestStar: Star | null = null;
  let bestStock = INT32_MIN;
  const enemies = g.races[e].enemies;
  for (let node = buildDistList(g, from, e); node !== null && node.dist < maxDist; node = node.next) {
    const star = node.star;
    if (!star.presence.has(e) || intersects(star.fleetOwners, enemies)) {
      continue;
    }
    if (flag === 0 ? canPayColony(g, star, e) : canPayDescent(g, star, e)) {
      return star;
    }
    const first = firstPlanetIndex(g, star);
    const firstIndex = first >= 0 ? first : 0;
    star.slots.forEach((slot, k) => {
      if (slot.owner !== e) {
        return;
      }
      const stock = Math.trunc(stocks(g.planets[firstIndex + k]).s5c);
      if (bestStock < stock) {
        bestStar = star;
        bestStock = stock;
      }
    });
  }
  return bestStar;
};

/** 00498d10 (listOwner, from, forEmpire): the first star (by distance from `from`, list built for listOwner) where `forEmpire` is present and none of its enemies is. */
export const findPresenceStar = (ctx: AiCtx, listOwner: Empire, from: Star, forEmpire: Empire): Star | null => {
  const { g } = ctx;
  for (let node = buildDistList(g, from, listOwner); node !== null && node.dist <= LAST_REACHABLE; node = node.next) {
    const presence = node.star.presence;
    if (presence.has(forEmpire) && !intersects(g.races[forEmpire].enemies, presence)) {
      return node.star;
    }
  }
  return null;
};

/** 00498d70 (e, from): the first fleet of e (kind 6, state 0 in any group) standing at a star within reach of `from`. */
export const findIdleInvader = (ctx: AiCtx, e: Empire, from: Star): Fleet | null => {
  for (let node = buildDistList(ctx.g, from, e); node !== null && node.dist <= LAST_REACHABLE; node = node.next) {
    for (const fleet of node.star.fleets) {
      if (fleet.owner === e && fleet.groups.some((grp) => grp.kind === GroupKind.Invader && grp.state === S.Free)) {
        return fleet;
      }
    }
  }
  return null;
};

const countKind = (queue: readonly PlanBucket[], kind: number, star?: Star): number => {
  let n = 0;
  for (const bucket of queue) {
    if (star === undefined || bucket.key === star) {
      for (const node of bucket.nodes) {
        if (node.kind === kind) {
          n++;
        }
      }
    }
  }
  return n;
};

/** 00498f30 (e, star): the invader plans (kind 6) queued in e's queue 3 for the star. */
export const queuedInvadersAt = (ctx: AiCtx, e: Empire, star: Star): number => countKind(ctx.g.ai[e].plans.q3, 6, star);

/** 00499030 (e): the fighter plans (kind 0) in e's queue 1. */
export const queuedFighters = (ctx: AiCtx, e: Empire): number => countKind(ctx.g.ai[e].plans.q1, 0);

/** 00498de0 (e): a parked invader fleet of e (no route, head kind 6, state 0) that has no star to invade (00498ba0 finds none). */
export const findStrandedInvader = (ctx: AiCtx, e: Empire): Fleet | null =>
  ctx.g.fleets.find(
    (f) =>
      f.owner === e &&
      f.route.length === 0 &&
      f.groups[0].kind === GroupKind.Invader &&
      f.groups[0].state === S.Free &&
      findInvasionStar(ctx, f.star!, e) === null,
  ) ?? null;

/** 004aa780 (fleet): the slowest group's speed (design +0x30), at least 3 (0xffffffff for an empty fleet). */
export const fleetSpeed = (fleet: Fleet): number => {
  let slowest = UINT32_MAX;
  if (fleet.groups.length === 0) {
    return slowest;
  }
  for (const group of fleet.groups) {
    const speed = group.design.speed;
    if (speed === undefined) {
      throw new Error("design without speed (+0x30): the design source must fill it");
    }
    if (speed < slowest) {
      slowest = speed;
    }
  }
  return slowest < 3 ? 3 : slowest;
};

/** 00498ca0 (from, e): the first star of the distance list from `from` (any distance) with enemy presence and no own fleet. */
export const findEnemyStar = (ctx: AiCtx, from: Star, e: Empire): Star | null => {
  for (let node = buildDistList(ctx.g, from, e); node !== null; node = node.next) {
    if (intersects(node.star.presence, ctx.g.races[e].enemies) && !node.star.fleetOwners.has(e)) {
      return node.star;
    }
  }
  return null;
};

/** 0049ade0 (e, star): plan a secondary attack from `star`: a non-primary invasion record on the nearest enemy star, prepared (00499750) and appended to e's list. */
export const planSecondaryAttack = (ctx: AiCtx, e: Empire, star: Star): void => {
  const target = findEnemyStar(ctx, star, e);
  if (target === null) {
    return;
  }
  const start = { star: star as Star | null };
  const record: InvasionRecord = {
    target,
    start: star,
    value: 0,
    primary: false,
    plannedEnemies: othersOf(target.presence, e),
    executing: false,
  };
  prepareInvasion(ctx.g, ctx.rng, ctx.script, ctx.world, target, start, e);
  record.start = start.star;
  addInvasion(ctx.g, e, record);
};

/** 00498980 (fleet): where the fleet's hangars can be refilled. Returns the best star (the fleet's own when nothing needs loading), `needed` = the hangar units to fill (native *param_3) and `loadable` =
 *  the free fighters at the chosen star (native *param_2). The 6 nearest stars where the empire has both presence and a fleet are tried; the score is the travel time plus the build time of the missing fighters. */
export const findFighterLoadStar = (ctx: AiCtx, fleet: Fleet): { star: Star; needed: number; loadable: number } => {
  const { g } = ctx;
  const e = fleet.owner;
  const here = fleet.star!;
  const list = buildDistList(g, here, e);
  const carrier = lazyDesign(g, e, 0, 0);
  if (carrier === null) {
    throw new Error(`race ${e} has no design 0/0 (native: null dereference in 00498980)`);
  }
  let needed = 0;
  for (const group of fleet.groups) {
    needed += Math.trunc(group.loaded / hangarDivisor(carrier));
  }
  if (needed < 1) {
    return { star: here, needed, loadable: 0 };
  }
  let best = here;
  let bestTime = UNREACHED;
  let loadable = 0;
  let remaining = 6;
  for (let node = list; node !== null && node.dist < UNREACHED && remaining > 0; node = node.next) {
    const star = node.star;
    if (!star.presence.has(e) || !star.fleetOwners.has(e)) {
      continue;
    }
    remaining--;
    let time = Math.trunc(node.dist / fleetSpeed(fleet));
    const fighters = availableFightersToLoad(g, e, star, fleet, carrier);
    const free = fighters.free;
    if (free > 0) {
      if (needed < free) {
        time = Math.trunc(time / 10);
      } else {
        time = (time + Math.trunc(Math.trunc(Math.imul(Math.imul(free, time), -9) / needed) / 10)) | 0;
      }
    }
    const available = star === here ? free : fighters.available;
    const buildTime = ctx.host.fighterBuildTime(g, e, star, carrier, needed - available);
    if (buildTime >= 0) {
      const total = (time + buildTime) | 0;
      if (total < bestTime) {
        best = star;
        loadable = free;
        bestTime = total;
      }
    }
  }
  return { star: best, needed, loadable };
};

/** 0048dc10 (n): rand() * n / 32767 truncated, at most n - 1. */
const randBelow = (ctx: AiCtx, n: number): number => {
  const v = Math.trunc((ctx.rng.rand() * n) / 32767);
  return v >= n ? n - 1 : v;
};

/** 0049be80 (needed, e, star, loaded): add fighter plans (kind 0) at `star` until the queued plus loaded count reaches `needed`. The sub type of each: 2 with probability 1/2, else 0 or 1 (or 3 on the rare top roll).
 *  Returns the last sub (native return value: the running count when no plan was added). */
export const addFighterPlans = (ctx: AiCtx, needed: number, e: Empire, star: Star, loaded: number): number => {
  let count = queuedFighters(ctx, e) + loaded;
  let sub = count;
  while (count < needed) {
    const first = ctx.rng.rand();
    const half = Math.trunc((first + first) / 32767);
    if (half < 2 && half === 0) {
      sub = 2;
    } else {
      const second = Math.trunc((ctx.rng.rand() * 3) / 32767);
      sub = second < 3 && second !== 2 ? randBelow(ctx, 2) : 3;
    }
    addPlan(ctx.g, e, GroupKind.Fighter, sub, 0, star);
    count++;
  }
  return sub;
};

/** 0049b610: orders of a colony ship fleet (head group kind 2? any fleet the turn dispatches here). */
export const colonyShipOrders = (ctx: AiCtx, fleet: Fleet): void => {
  const { g } = ctx;
  const head = fleet.groups[0];
  const e = fleet.owner;
  const star = fleet.star!;
  if (head.state === S.Free) {
    let modules = 0;
    for (const group of fleet.groups) {
      modules = (modules + group.modules) & 0xff;
    }
    if (fleet.groups.length > 0 && modules !== 0) {
      const pick = pickTargetStar(g, ctx.rng, ctx.tick, e, star, UNREACHED);
      if (pick.star === null) {
        return;
      }
      setOrders(fleet, S.Colonize, pick.star);
      fleet.groups[0].dpn = pick.cls & 0xff;
      return;
    }
    const found = findPayingStar(ctx, star, 0, e, UNREACHED);
    if (found !== null) {
      setOrders(fleet, S.Supply, found);
    }
    return;
  }
  if (head.state === S.Colonize || head.state === S.Supply) {
    const target = head.target;
    if (target !== null) {
      if (target === star) {
        arriveHere(ctx, fleet, star);
      } else {
        const route = routeTo(ctx, star, target, e, fleet);
        if (route !== null) {
          setFleetRoute(g, fleet, route);
          return;
        }
        if (g.reach.blocked.size > 0) {
          requestPartnership(ctx, e);
        }
      }
    }
  }
  resetOrders(fleet);
};

/** 0049b4c0: orders of a kind 1 fleet: state 0 picks a free star (1) or, away from home, the nearest own star (5); states 1 and 5 travel there. */
export const kindOneOrders = (ctx: AiCtx, fleet: Fleet): void => {
  const { g } = ctx;
  const head = fleet.groups[0];
  const e = fleet.owner;
  const star = fleet.star!;
  if (head.state === S.Free) {
    let state: number;
    let target: Star | null;
    if (!star.presence.has(e)) {
      target = nearestOwnStar(g, star, e)?.star ?? null;
      state = S.GoToStar;
    } else {
      target = nearestFreeStar(ctx, e, star).star;
      state = S.FreeStarTrip;
    }
    if (target !== null) {
      setOrders(fleet, state, target);
    }
    return;
  }
  if (head.state === S.FreeStarTrip || head.state === S.GoToStar) {
    if (head.target !== null) {
      const route = routeTo(ctx, star, head.target, e, fleet);
      if (route !== null) {
        setFleetRoute(g, fleet, route);
        return;
      }
      if (g.reach.blocked.size > 0) {
        requestPartnership(ctx, e);
      }
    }
  }
  resetOrders(fleet);
};

/** 0049c580: a fleet in state 7 travels to its target; the other states stay untouched. */
export const stateSevenOrders = (ctx: AiCtx, fleet: Fleet): void => {
  const head = fleet.groups[0];
  if (head.state !== S.StateSevenTrip) {
    return;
  }
  const e = fleet.owner;
  const star = fleet.star!;
  if (head.target !== null) {
    const route = routeTo(ctx, star, head.target, e, fleet);
    if (route !== null) {
      setFleetRoute(ctx.g, fleet, route);
      return;
    }
    if (ctx.g.reach.blocked.size > 0) {
      requestPartnership(ctx, e);
    }
  }
  resetOrders(fleet);
};

/** 0049c630: a fleet the AI gives away: state 0 looks for a star of the player's, state 5 travels there and, on arrival (or without a target), changes owner to the player.
 *  NATIVE (kept, doubtful): with no target the fleet is transferred to the player where it stands. */
export const giftToPlayerOrders = (ctx: AiCtx, fleet: Fleet): void => {
  const { g } = ctx;
  const head = fleet.groups[0];
  const star = fleet.star!;
  const target = head.target;
  if (head.state === S.Free) {
    setOrders(fleet, S.GoToStar, findPresenceStar(ctx, fleet.owner, star, g.player));
    return;
  }
  if (head.state !== S.GoToStar) {
    return;
  }
  if (star === target) {
    if (
      target !== null &&
      (!target.presence.has(g.player) || intersects(target.fleetOwners, g.races[g.player].enemies))
    ) {
      resetOrders(fleet);
      return;
    }
  } else if (target !== null) {
    const route = routeTo(ctx, star, target, fleet.owner, fleet);
    if (route !== null) {
      setFleetRoute(g, fleet, route);
      return;
    }
    retarget(fleet, null);
    return;
  }
  for (const group of fleet.groups) {
    group.owner = g.player;
  }
  fleet.owner = g.player;
  fleet.owners = new Set([g.player]);
  resetOrders(fleet);
  arriveHere(ctx, fleet, star);
};

/** 0049bb40: orders of an invader fleet (kind 6). Native switch over the state: 0 free, 4 / 6 travelling to the invasion star, 5 returning to an own star, 10 waiting at the invasion start; the rest are reset. */
export const invaderOrders = (ctx: AiCtx, fleet: Fleet): void => {
  const { g } = ctx;
  const head = fleet.groups[0];
  const e = fleet.owner;
  const star = fleet.star!;
  const target = head.target;
  switch (head.state) {
    case S.Free: {
      if (descentLoaded(fleet) === 0) {
        const found = findPayingStar(ctx, star, 1, e, UNREACHED);
        if (found !== null) {
          setOrders(fleet, S.Supply, found);
        }
        return;
      }
      const invasionStar = findInvasionStar(ctx, star, e);
      if (invasionStar !== null && (invasionStar.fleetOwners.has(e) || !enemyHeadingTo(ctx, invasionStar, e))) {
        setOrders(fleet, S.Attack, invasionStar);
        return;
      }
      if (star.presence.has(e)) {
        return;
      }
      setOrders(fleet, S.GoToStar, nearestOwnStar(g, star, e)?.star ?? null);
      return;
    }
    case S.Attack:
    case S.Supply:
      if (target !== null) {
        if (target === star) {
          arriveHere(ctx, fleet, star);
          resetOrders(fleet);
          return;
        }
        const route = routeTo(ctx, star, target, e, fleet);
        if (route !== null) {
          setFleetRoute(g, fleet, route);
          return;
        }
        if (g.reach.blocked.size > 0) {
          requestPartnership(ctx, e);
        }
      }
      resetOrders(fleet);
      return;
    case S.GoToStar:
      if (target !== null) {
        if (target !== star) {
          const route = routeTo(ctx, star, target, e, fleet);
          if (route === null) {
            if (g.reach.blocked.size > 0) {
              requestPartnership(ctx, e);
            }
            resetOrders(fleet);
            return;
          }
          setFleetRoute(g, fleet, route);
          return;
        }
        const start = targetStartingFrom(g, e, star);
        if (start !== null) {
          setOrders(fleet, S.AwaitInvasion, start);
          return;
        }
      }
      resetOrders(fleet);
      return;
    case S.AwaitInvasion:
      if (
        target !== null &&
        descentLoaded(fleet) !== 0 &&
        !invaderHeadingTo(ctx, target, e) &&
        targetStartingFrom(g, e, star) === target
      ) {
        if (noForeignFleetAt(ctx, target, e)) {
          setOrders(fleet, S.Attack, target);
        }
        return;
      }
      resetOrders(fleet);
      return;
    default:
      resetOrders(fleet);
  }
};

/** True when the star is a node of the (linked) scratch star list. */
const inStarList = (head: StarNode | null, star: Star): boolean => {
  for (let node = head; node !== null; node = node.next) {
    if (node.star === star) {
      return true;
    }
  }
  return false;
};

/** Points every group of the fleet at the star (or at nothing). */
const retarget = (fleet: Fleet, star: Star | null): void => {
  for (const group of fleet.groups) {
    group.target = star;
  }
};

/** 0049bfc0: the group holds fewer than three quarters of the ships its design allows (health * 3 / 4, truncated like the native signed divide). */
const belowThreeQuarters = (group: Fleet["groups"][number]): boolean =>
  group.count < Math.trunc(((group.design.health * 3) | 0) / 4);

/** The common tail of the attacker routes: travel to `target`; a failed search (with a blocking owner: a partnership request) frees the fleet. Returns true when the fleet is on its way. */
const travelOrFree = (ctx: AiCtx, fleet: Fleet, target: Star): boolean => {
  const route = routeTo(ctx, fleet.star!, target, fleet.owner, fleet);
  if (route !== null) {
    setFleetRoute(ctx.g, fleet, route);
    return true;
  }
  if (ctx.g.reach.blocked.size > 0) {
    requestPartnership(ctx, fleet.owner);
  }
  resetOrders(fleet);
  return false;
};

/** 0049bfc0: orders of an attacker fleet (kinds 4, 5). States: 0 free (weak groups go to refill: 9, hangars full: 6), 4 attack, 5 go to the attack start, 6 / 9 refill, 8 hold a star, 10 wait at the invasion start; the rest are reset. */
export const attackerOrders = (ctx: AiCtx, fleet: Fleet): void => {
  const { g } = ctx;
  const head = fleet.groups[0];
  const e = fleet.owner;
  const star = fleet.star!;
  const target = head.target;
  switch (head.state) {
    case S.Free:
      for (const group of fleet.groups) {
        if (belowThreeQuarters(group)) {
          group.state = S.Refill;
          group.target = star;
        } else if (hangarIsFull(g, ctx.rng, ctx.world, group)) {
          group.state = S.Supply;
          group.target = star;
        } else if (
          secondaryAttackOf(g, e) &&
          g.ai[e].invasions.length > 0 &&
          !isInvasionStart(g, ctx.rng, ctx.tick, e, star)
        ) {
          planSecondaryAttack(ctx, e, star);
        }
      }
      return;
    case S.Attack:
      if (target === null) {
        resetOrders(fleet);
        return;
      }
      if (target === star) {
        arriveHere(ctx, fleet, star);
        resetOrders(fleet);
        return;
      }
      travelOrFree(ctx, fleet, target);
      return;
    case S.GoToStar:
      if (target === null) {
        resetOrders(fleet);
        return;
      }
      if (target === star) {
        const start = targetStartingFrom(g, e, star);
        if (start !== null) {
          setOrders(fleet, S.AwaitInvasion, start);
        } else {
          resetOrders(fleet);
        }
        return;
      }
      travelOrFree(ctx, fleet, target);
      return;
    case S.Supply:
    case S.Refill: {
      const first = head;
      const fullHangar = hangarIsFull(g, ctx.rng, ctx.world, first);
      if (!fullHangar && !belowThreeQuarters(first)) {
        resetOrders(fleet);
        return;
      }
      if (target === null) {
        return;
      }
      if (target === star) {
        if (!hangarIsFull(g, ctx.rng, ctx.world, first)) {
          const own = nearestOwnStar(g, star, e);
          if (own === null) {
            return;
          }
          retarget(fleet, own.star);
          return;
        }
        const load = findFighterLoadStar(ctx, fleet);
        retarget(fleet, load.star);
        if (load.needed < 1) {
          return;
        }
        addFighterPlans(ctx, load.needed, e, load.star, load.loadable);
        return;
      }
      travelOrFree(ctx, fleet, target);
      return;
    }
    case S.HoldStar:
      holdStarOrders(ctx, fleet);
      return;
    case S.AwaitInvasion:
      if (target === null || targetStartingFrom(g, e, star) !== target) {
        resetOrders(fleet);
      }
      return;
    default:
      resetOrders(fleet);
  }
};

/** State 8 of 0049bfc0: the fleet holds the star. Drop the order when the star lost its enemy / own presence; else make sure invaders are on the way: queue an invader plan (kind 6) when fewer than 4 exist,
 *  recall a stranded invader, or send a parked one. NATIVE BUG FIXED: 0049bfc0 case 8 "Destroying invader" plan target local_1c (an uninitialised stack slot on this path) -> the held star. */
const holdStarOrders = (ctx: AiCtx, fleet: Fleet): void => {
  const { g } = ctx;
  const e = fleet.owner;
  const star = fleet.star!;
  const target = fleet.groups[0].target;
  if (target === null) {
    resetOrders(fleet);
    return;
  }
  const presence = target.presence;
  if (target !== star || (!intersects(g.races[e].enemies, presence) && !presence.has(e))) {
    resetOrders(fleet);
    return;
  }
  if (invaderHeadingTo(ctx, target, e)) {
    return;
  }
  if (findIdleInvader(ctx, e, target) !== null || queuedInvadersAt(ctx, e, target) >= 1) {
    return;
  }
  const listed = inStarList(g.starList, target);
  if (listed) {
    // NATIVE BUG FIXED: 0049bfc0 case 8 plan target local_1c (uninitialised) -> held star
    if (invasionModulesTotal(g, e) < 4) {
      addPlan(g, e, GroupKind.Invader, 0, 0, target);
      return;
    }
    const stranded = findStrandedInvader(ctx, e);
    if (stranded === null) {
      return;
    }
    killFleet(g, ctx.host, stranded);
    ctx.host.fleetsChanged();
    addPlan(g, e, GroupKind.Invader, 0, 0, target);
    return;
  }
  const stranded = findStrandedInvader(ctx, e);
  if (stranded === null) {
    return;
  }
  moveToTransit(stranded);
  setOrders(stranded, S.Attack, target);
  enterOrbit(g, ctx.rng, ctx.tick, ctx.world, ctx.host, stranded, target);
};
