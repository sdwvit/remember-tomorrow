// StarIsReachable and the route search under it (c18_ai_reach): 004af0b0 (cached query), 004aeb80 (init), 004aed80 (recursive relaxation), 004aecc0 (result), 00487aa0 (blocking owners).
import { AI_ROUTE_LIMIT, UINT32_MAX } from "./nativeInts";
import type { Empire, Galaxy, Star } from "./model";
import type { MsvcRng } from "../rng";
import { partnersCover } from "./starlists";

/** 00487aa0 (mask): add to DAT_005a9bdc the owners in `blockers` that have partner flag 0 (lists of 32 or more flags are ignored). */
export const noteBlockingOwners = (g: Galaxy, e: Empire, blockers: ReadonlySet<Empire>): void => {
  const p = g.races[e].partners;
  if (p.length >= 0x20) {
    return;
  }
  for (let i = 0; i < p.length; i++) {
    if (p[i] < 1 && blockers.has(i)) {
      g.reach.blocked.add(i);
    }
  }
};

/** 004aeb80 (from, to, e, maxLen): reset the route search: visited = e, destination, every star's route length = maxLen, origin = 0 with no predecessor.
 *  The partner list copy DAT_005b46a0 equals races[e].partners and is only read, so the race row is used directly. */
/** The maximum route length 004aef10 gives empire e. */
export const routeLimit = (g: Galaxy, e: Empire): number => (e !== g.player ? AI_ROUTE_LIMIT : UINT32_MAX);

export const initRoute = (g: Galaxy, from: Star, to: Star, e: Empire, maxLen: number): void => {
  const r = g.reach;
  r.empire = e;
  r.dest = to;
  r.blocked = new Set();
  r.limit = maxLen >>> 0;
  for (const s of g.stars) {
    s.routeLen = maxLen >>> 0;
  }
  from.routeLen = 0;
  from.routePrev = null;
};

/** 004aed80 (from): relax the links of `from` recursively (depth first, unsigned lengths). A link is walked when its length stays under the current limit, one of the two
 *  stars is known to the empire, and the target is the destination, has no owners or only partner owners. Reaching the destination tightens the limit to that length. */
export const relaxRoutes = (g: Galaxy, e: Empire, from: Star): void => {
  const r = g.reach;
  for (const l of from.links) {
    const a1 = (l.dist + from.routeLen) >>> 0;
    const to = l.star;
    if (a1 < r.limit) {
      if (!from.knownBy.has(r.empire) && !to.knownBy.has(r.empire)) {
        continue;
      }
      if (to === r.dest || to.fleetOwners.size === 0 || partnersCover(g.races[e], to.fleetOwners)) {
        if (a1 < to.routeLen) {
          to.routeLen = a1;
          to.routePrev = from;
          if (to === r.dest) {
            r.limit = a1;
          } // NATIVE PORT BUG FIXED: 004aed80 tightened the limit at intermediate stars too; natively only the destination does (the limit is re-read after the recursion)
          else {
            relaxRoutes(g, e, to);
          }
        }
      } else if (!partnersCover(g.races[e], to.fleetOwners)) {
        noteBlockingOwners(g, e, to.fleetOwners);
      }
    }
  }
};

/** 004aecc0 (0x80000000): the route found by the search ends at the destination when its predecessor chain exists and the limit dropped under 0x80000000;
 *  returns that route (origin first) or null. As natively a stale predecessor of the destination from an earlier search is not cleared. */
export const routeResult = (g: Galaxy): Star[] | null => {
  const r = g.reach;
  let path: Star[] | null = null;
  if (r.dest!.routePrev === null) {
    r.limit = 0;
  } else {
    if (r.limit < AI_ROUTE_LIMIT) {
      path = [];
      for (let s: Star | null = r.dest; s !== null; s = s.routePrev) {
        path.unshift(s);
      }
    }
    if (r.limit === UINT32_MAX) {
      r.limit = 0;
    }
  }
  return path;
};

/** The answer of 004aeb80 + 004aed80 + 004aecc0 for `from` -> `to` without the depth-first walk: 004aed80 relaxes recursively, which on a big map re-walks the stars an exponential
 *  number of times (seconds per call for the player, whose limit is 0xffffffff, when no route exists). It ends with the destination at its shortest length over the links it may
 *  walk, so a route exists exactly when that length is under the limit and under 0x80000000 (004aecc0). The same link rule, over a Dijkstra search; the search state
 *  (routeLen / routePrev / reach) is left alone: every reader of it (routeTo and the route orders) runs its own search first. */
const reachable = (g: Galaxy, from: Star, to: Star, e: Empire): boolean => {
  const limit = Math.min(routeLimit(g, e) >>> 0, AI_ROUTE_LIMIT);
  const race = g.races[e];
  const best = new Map<Star, number>([[from, 0]]);
  const heap: [number, Star][] = [[0, from]];
  while (heap.length > 0) {
    const [d, s] = popMin(heap);
    if (d !== best.get(s)) {
      continue;
    }
    if (s === to) {
      return true;
    }
    for (const l of s.links) {
      const n = l.star;
      const nd = d + l.dist;
      if (nd >= limit || nd >= (best.get(n) ?? Infinity)) {
        continue;
      }
      if (!s.knownBy.has(e) && !n.knownBy.has(e)) {
        continue;
      }
      if (n !== to && n.fleetOwners.size !== 0 && !partnersCover(race, n.fleetOwners)) {
        continue;
      }
      best.set(n, nd);
      pushMin(heap, [nd, n]);
    }
  }
  return false;
};

const pushMin = (h: [number, Star][], x: [number, Star]): void => {
  h.push(x);
  for (let i = h.length - 1; i > 0;) {
    const up = (i - 1) >> 1;
    if (h[up][0] <= h[i][0]) {
      break;
    }
    [h[up], h[i]] = [h[i], h[up]];
    i = up;
  }
};

const popMin = (h: [number, Star][]): [number, Star] => {
  const top = h[0];
  const last = h.pop()!;
  if (h.length > 0) {
    h[0] = last;
    for (let i = 0; ;) {
      const l = 2 * i + 1,
        r = l + 1;
      let m = i;
      if (l < h.length && h[l][0] < h[m][0]) {
        m = l;
      }
      if (r < h.length && h[r][0] < h[m][0]) {
        m = r;
      }
      if (m === i) {
        break;
      }
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
    }
  }
  return top;
};

/** 004af0b0 (a, b, e): is star b reachable from star a for empire e. Results are cached per (unordered pair, empire) in 10 entries that are cleared on a new tick or a different
 *  empire than the first entry's; a new entry goes after the last used one, and when all 10 are used a random one is replaced (one rand()). */
export const starIsReachable = (
  g: Galaxy,
  rng: MsvcRng,
  tick: number,
  a: Star | null,
  b: Star | null,
  e: Empire,
): boolean => {
  const r = g.reach;
  const c = r.cache;
  if ((r.stamp !== tick || e !== c[0].e) && c[0].a !== null) {
    for (const x of c) {
      x.a = null;
      x.e = UINT32_MAX;
    }
    r.stamp = tick;
  }
  if (a === null || b === null || a === b) {
    return true;
  }
  let last = -1;
  for (let i = 0; i < 10; i++) {
    const x = c[i];
    if (((a === x.a && b === x.b) || (a === x.b && b === x.a)) && e === x.e) {
      return x.ok;
    }
    if (x.a !== null) {
      last = i;
    }
  }
  const path = reachable(g, a, b, e) ? [] : null;
  let slot = last + 1;
  if (slot > 9) {
    slot = Math.min(9, Math.trunc((rng.rand() * 10) / 32767));
  }
  const x = c[slot];
  if (path === null) {
    x.b = b;
    x.a = a;
    x.e = e;
    x.ok = false;
    return false;
  }
  x.a = a;
  x.b = b;
  x.e = e;
  x.ok = true;
  return true;
};
