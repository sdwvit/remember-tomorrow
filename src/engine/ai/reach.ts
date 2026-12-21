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

/** The maximum route length 004aef10 gives empire e. */
export const routeLimit = (g: Galaxy, e: Empire): number => (e !== g.player ? AI_ROUTE_LIMIT : UINT32_MAX);

/** Dijkstra over the links empire e may walk (the link rule of 004aed80): a link is walked when one of its two stars is known to e and the target is the destination or has no
 *  fleet owners or only partner owners. Returns the predecessor map when `to` is reached under the limit (and under 0x80000000, 004aecc0), else null. With `blocked` given, the
 *  non-partner owners of the stars that stopped a link under the current limit (the destination's length once found) are noted there (00487aa0). */
const search = (g: Galaxy, from: Star, to: Star, e: Empire, blocked: Set<Empire> | null): Map<Star, Star> | null => {
  let limit = Math.min(routeLimit(g, e) >>> 0, AI_ROUTE_LIMIT);
  const race = g.races[e];
  const best = new Map<Star, number>([[from, 0]]);
  const prev = new Map<Star, Star>();
  const heap: [number, Star][] = [[0, from]];
  while (heap.length > 0) {
    const [d, s] = popMin(heap);
    if (d !== best.get(s)) {
      continue;
    }
    if (s === to) {
      return prev;
    }
    for (const l of s.links) {
      const n = l.star;
      const nd = d + l.dist;
      if (nd >= limit) {
        continue;
      }
      if (!s.knownBy.has(e) && !n.knownBy.has(e)) {
        continue;
      }
      if (n !== to && n.fleetOwners.size !== 0 && !partnersCover(race, n.fleetOwners)) {
        if (blocked !== null) {
          noteBlockingOwners(g, e, n.fleetOwners);
        }
        continue;
      }
      if (nd >= (best.get(n) ?? Infinity)) {
        continue;
      }
      best.set(n, nd);
      prev.set(n, s);
      pushMin(heap, [nd, n]);
      if (n === to) {
        limit = nd;
      }
    }
  }
  return null;
};

/** 004aef10's search (004aeb80 + 004aed80 + 004aecc0): the shortest route from -> to for empire e (origin first), or null; g.reach.blocked holds the owners that blocked a link.
 *  Not native: a Dijkstra search instead of 004aed80's recursive depth-first relaxation, which re-walks a big map an exponential number of times (seconds per call for the
 *  player, whose limit is 0xffffffff, when no route exists). Same lengths, so the same route length; between routes of equal length it may pick another one. */
export const findRoute = (g: Galaxy, from: Star, to: Star, e: Empire): Star[] | null => {
  const r = g.reach;
  r.empire = e;
  r.dest = to;
  r.blocked = new Set();
  if (from === to) {
    return null; // 004aecc0: the origin has no predecessor
  }
  const prev = search(g, from, to, e, r.blocked);
  if (prev === null) {
    return null;
  }
  const path: Star[] = [to];
  for (let s = prev.get(to); s !== undefined; s = prev.get(s)) {
    path.unshift(s);
  }
  return path;
};

/** The answer of 004aeb80 + 004aed80 + 004aecc0 for `from` -> `to`, leaving the search state (g.reach) alone. */
const reachable = (g: Galaxy, from: Star, to: Star, e: Empire): boolean => search(g, from, to, e, null) !== null;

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
