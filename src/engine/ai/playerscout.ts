// Auto scouting of the player's fleets (not native): a fleet in this mode travels on its own to stars the player does not know yet, and only to one from which it can
// still get back to a star that refuels it (an own or partner star, refuelsAt). When no unknown star is in reach it goes to refuel and then goes on.
// Like the auto colonization's target pick it never heads for a star where a race at war with the player or hostile to it (hostileTo) has a colony or a fleet;
// on the way it passes any star but one of a race at war with the player (atWarWith), the stars the route preview draws red legs into.
import type { AiCtx } from "./aictx";
import type { Empire, Fleet, Galaxy, Star } from "./model";
import { setFleetRoute } from "./fleetops";
import { canScout, hostileStar, refuelsAt } from "./playerorders";
import { atWarWith, hostileTo } from "./playercolony";
import { partnersCover } from "./starlists";

/** The fuel the fleet has now and what a full tank holds (the smallest over its groups). */
const fuelNow = (fleet: Fleet): number => Math.min(...fleet.groups.map((grp) => grp.range ?? grp.design.range ?? 0));
const fuelFull = (fleet: Fleet): number => Math.min(...fleet.groups.map((grp) => grp.design.range ?? 0));

/** A link can be flown when the player knows one of its two stars (the rule of the route search, reach.ts relaxRoutes). */
const flyable = (g: Galaxy, a: Star, b: Star): boolean => a.knownBy.has(g.player) || b.knownBy.has(g.player);

/** Dijkstra over the star graph with a binary heap (stale entries are skipped); `pass` says whether the search may go on through a star (it can always end there). */
export const shortest = (
  g: Galaxy,
  sources: readonly Star[],
  pass: (s: Star) => boolean,
): { dist: Map<Star, number>; prev: Map<Star, Star> } => {
  const dist = new Map<Star, number>(sources.map((s) => [s, 0]));
  const prev = new Map<Star, Star>();
  const isSource = new Set(sources);
  const heap: [number, Star][] = sources.map((s) => [0, s]);
  const push = (e: [number, Star]): void => {
    let i = heap.push(e) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= e[0]) {
        break;
      }
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = e;
  };
  const pop = (): [number, Star] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= heap.length) {
          break;
        }
        const c = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l;
        if (heap[c][0] >= last[0]) {
          break;
        }
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return top;
  };
  while (heap.length > 0) {
    const [best, cur] = pop();
    if (best > dist.get(cur)!) {
      continue; // a stale entry: a shorter one was taken already
    }
    if (!isSource.has(cur) && !pass(cur)) {
      continue;
    }
    for (const l of cur.links) {
      if (!flyable(g, cur, l.star)) {
        continue;
      }
      const d = best + l.dist;
      if (d < (dist.get(l.star) ?? Infinity)) {
        dist.set(l.star, d);
        prev.set(l.star, cur);
        push([d, l.star]);
      }
    }
  }
  return { dist, prev };
};

/** The fuel left on arrival when the fleet flies `route` (origin first), refuelling where it can as planRoute does; -1 when the tank runs dry on the way. */
const fuelAtEnd = (g: Galaxy, fleet: Fleet, route: readonly Star[]): number => {
  let fuel = fuelNow(fleet);
  for (let i = 0; i + 1 < route.length; i++) {
    if (refuelsAt(g, route[i], fleet)) {
      fuel = fuelFull(fleet);
    }
    fuel -= route[i].links.find((l) => l.star === route[i + 1])!.dist;
    if (fuel < 0) {
      return -1;
    }
  }
  return fuel;
};

const pathTo = (prev: Map<Star, Star>, from: Star, to: Star): Star[] => {
  const path = [to];
  for (let s = to; s !== from;) {
    s = prev.get(s)!;
    path.unshift(s);
  }
  return path;
};

/** How far each star is from the nearest star that refuels the fleet, over the links the player can fly. */
const refuelDistances = (g: Galaxy, fleet: Fleet): Map<Star, number> =>
  shortest(
    g,
    g.stars.filter((s) => refuelsAt(g, s, fleet)),
    () => true,
  ).dist;

/** The route of a scouting fleet from where it stands, or null when there is nowhere to go: the nearest unknown star it can reach and come back from, else the nearest star that refuels it.
 *  With `hostile`, an unknown star where one of the races it names has a colony or a fleet is not a destination (the rule of the auto colonization's target pick);
 *  with `atWar`, the way goes through any star but one where a race it names has a colony or a fleet. */
export function scoutRoute(
  g: Galaxy,
  fleet: Fleet,
  homeDist?: (fleet: Fleet) => Map<Star, number>,
  hostile?: (owner: Empire) => boolean,
  atWar?: (owner: Empire) => boolean,
): Star[] | null {
  const from = fleet.star!;
  const row = g.races[g.player];
  // the stars the fleet may fly through: with `atWar` any star but one where a race it names has a colony or a fleet (the preview's red legs),
  // else no fleets or only partner fleets there (relaxRoutes)
  const out = shortest(
    g,
    [from],
    atWar ? (s) => !hostileStar(atWar)(s) : (s) => s.fleetOwners.size === 0 || partnersCover(row, s.fleetOwners),
  );
  // how far each star is from the nearest refuelling star, over the links the player can fly
  const home = homeDist ? homeDist(fleet) : refuelDistances(g, fleet);
  // the way back from a star once the player knows it: every link of it can be flown then
  const back = (t: Star): number =>
    refuelsAt(g, t, fleet) ? 0 : Math.min(Infinity, ...t.links.map((l) => l.dist + (home.get(l.star) ?? Infinity)));
  // the stars the other scouts are already heading to
  const taken = new Set(
    g.fleets
      .filter((f) => f !== fleet && f.autoScout && f.owner === fleet.owner && f.route.length > 0)
      .map((f) => f.route[f.route.length - 1]),
  );
  const byDistance = [...out.dist].filter(([s]) => s !== from).sort((a, b) => a[1] - b[1]);
  const shunned = (t: Star): boolean =>
    hostile !== undefined && (t.slots.some((sl) => hostile(sl.owner)) || [...t.fleetOwners].some(hostile));
  for (const [t] of byDistance) {
    if (t.knownBy.has(g.player) || taken.has(t) || shunned(t)) {
      continue;
    }
    const route = pathTo(out.prev, from, t);
    if (fuelAtEnd(g, fleet, route) >= back(t)) {
      return route;
    }
  }
  if (refuelsAt(g, from, fleet) && fuelNow(fleet) >= fuelFull(fleet)) {
    return null; // full tank and nothing in reach: wait here
  }
  for (const [t] of byDistance) {
    if (refuelsAt(g, t, fleet)) {
      const route = pathTo(out.prev, from, t);
      if (fuelAtEnd(g, fleet, route) >= 0) {
        return route;
      }
    }
  }
  return null;
}

/** A scout that found nowhere to go: where it stood, its fuel, how many stars the player knew, and the step it searches again at anyway. */
interface Idle {
  star: Star;
  fuel: number;
  known: number;
  retry: number;
}
const idle = new WeakMap<Fleet, Idle>();
/** Steps an idle scout waits before it searches again while nothing it can see changed (the stars that block its way may have emptied meanwhile). */
const IDLE_RETRY_STEPS = 10;

/** Every step: the player's resting scouts get their next route. */
export function orderPlayerScoutFleets(ctx: AiCtx): void {
  const { g } = ctx;
  // the refuelling stars depend only on the owners of the fleet's groups: one search per owner set and step, shared by the scouts
  const homes = new Map<string, Map<Star, number>>();
  const homeDist = (fleet: Fleet): Map<Star, number> => {
    const key = [...new Set(fleet.groups.map((grp) => grp.owner))].sort().join(",");
    let d = homes.get(key);
    if (!d) {
      d = refuelDistances(g, fleet);
      homes.set(key, d);
    }
    return d;
  };
  const hostile = hostileTo(ctx, g.player);
  const atWar = atWarWith(ctx, g.player);
  let known = -1;
  const knownNow = (): number => (known >= 0 ? known : (known = g.stars.filter((s) => s.knownBy.has(g.player)).length));
  for (const fleet of g.fleets) {
    if (
      !fleet.autoScout ||
      fleet.owner !== g.player ||
      fleet.route.length !== 0 ||
      !fleet.star ||
      fleet.groups.length === 0
    ) {
      continue;
    }
    if (!canScout(fleet)) {
      fleet.autoScout = false; // the ships that could fly left the fleet
      continue;
    }
    const was = idle.get(fleet);
    if (
      was &&
      was.star === fleet.star &&
      was.fuel === fuelNow(fleet) &&
      was.known === knownNow() &&
      ctx.tick < was.retry
    ) {
      continue; // nothing changed since it last found nowhere to go
    }
    const route = scoutRoute(g, fleet, homeDist, hostile, atWar);
    if (route) {
      idle.delete(fleet);
      fleet.idle = undefined;
      setFleetRoute(g, fleet, route);
    } else {
      // at a star that refuels it: nothing unknown in reach; elsewhere it cannot get to a star that refuels it
      fleet.idle = { reason: refuelsAt(g, fleet.star, fleet) ? "noUnknownStar" : "noRefuelStar" };
      idle.set(fleet, {
        star: fleet.star,
        fuel: fuelNow(fleet),
        known: knownNow(),
        retry: ctx.tick + IDLE_RETRY_STEPS,
      });
    }
  }
}
