// The star lists the AI planner builds over the galaxy (c15_ai_invasion): the helper functions of 0049f590.
// Lists are linked through StarNode.next (+0xc) with HEAD insertion, exactly as natively, because the passes walk them while new nodes are pushed.
import type { AdjEdge, Empire, Galaxy, Star, StarLink, StarNode } from "./model";
import { NO_EMPIRE } from "./model";
import type { RaceRow } from "./model";
import { relationValue } from "./relations";
import type { ScriptHost } from "./script";
import { intersects, isOnly, unionOf } from "./empireSet";

/** 00487a60: true when every empire of `empires` has a non-zero partner flag in the row (the flag list is `count` bytes; 32 or more entries answer false natively). */
export const partnersCover = (row: RaceRow, empires: ReadonlySet<Empire>): boolean => {
  if (row.partners.length >= 0x20) {
    return false;
  }
  for (let i = 0; i < row.partners.length; i++) {
    if (row.partners[i] === 0 && empires.has(i)) {
      return false;
    }
  }
  return true;
};

/** 00496440 (star, e): may empire `e` use the star, i.e. is it free of owners that are not `e` itself or its allies (in partner mode partners pass too). */
export const starOpenTo = (g: Galaxy, star: Star, e: Empire): boolean => {
  const m = star.fleetOwners;
  const row = g.races[e];
  if (m.size > 0 && !isOnly(m, e) && !intersects(row.allies, m)) {
    return g.partnerMode ? partnersCover(row, m) : false;
  }
  return true;
};

/** A fleet at the star shuts it to `e`: one of e's enemies (native), or with `blocks` (not native, the player's auto-colonization) one of the races it names; other races' fleets then leave the star open. */
const hostileFleetAt = (g: Galaxy, star: Star, e: Empire, blocks?: (owner: Empire) => boolean): boolean => {
  if (blocks === undefined) {
    return intersects(star.fleetOwners, g.races[e].enemies);
  }
  for (const o of star.fleetOwners) {
    if (o !== e && blocks(o)) {
      return true;
    }
  }
  return false;
};

/** 004942b0: connect the node to the nodes of its star's neighbours (both directions), edges pushed at the head, skipping pairs already linked. */
export const linkAdjacency = (n: StarNode): void => {
  for (const l of n.star.links) {
    const nb = l.star.sortNode;
    if (nb === null) {
      continue;
    }
    if (!n.list.some((x) => x.node.star === l.star)) {
      n.list.unshift({ node: nb, dist: l.dist } as AdjEdge);
    }
    if (!nb.list.some((x) => x.node.star === n.star)) {
      nb.list.unshift({ node: n, dist: l.dist } as AdjEdge);
    }
  }
};

const newNode = (g: Galaxy, head: StarNode | null, star: Star, dist: number, flags: number): StarNode => ({
  dist,
  flags,
  star,
  next: head,
  list: [],
});

/** 00497a10 (e): the sorted-star list DAT_005b4578 of empire e: relaxation over the neighbour graph from the stars where e is present; flags encode
 *  1 = seed/enemy-owned (negative: enemy owned), the pass number while open (> 0), -2 closed to e, -4 not yet known to e. Runs only when the list is empty. */
/** The first nodes of the sorted list: every star where `e` has a presence, flagged 1 (open) or negative when an enemy holds it. */
const seedStarList = (g: Galaxy, e: Empire, blocks?: (owner: Empire) => boolean): void => {
  for (const s of g.stars) {
    s.sortNode = null;
  }
  for (const s of g.stars) {
    if (!s.presence.has(e)) {
      continue;
    }
    const n = newNode(g, g.starList, s, 0, 0);
    g.starList = n;
    n.flags = !hostileFleetAt(g, s, e, blocks) ? 1 : -(n.flags | 1);
    s.sortNode = n;
  }
};

/** A star the list has not met yet, reached from `from` over a link: added with the distance so far; flagged to be expanded next pass when `e` may go there, else by why it may not (4 unknown, 2 closed, 1 enemy). Returns whether it opens a further pass. */
const addReachedStar = (
  g: Galaxy,
  e: Empire,
  from: StarNode,
  link: StarLink,
  pass: number,
  blocks?: (owner: Empire) => boolean,
): boolean => {
  const st = link.star;
  const x = newNode(g, g.starList, st, (link.dist + from.dist) >>> 0, 0);
  g.starList = x;
  st.sortNode = x;
  if (hostileFleetAt(g, st, e, blocks)) {
    x.flags = -(x.flags | 1);
    return false;
  }
  if (!st.knownBy.has(e)) {
    x.flags = -(x.flags | 4);
    return false;
  }
  if (blocks === undefined && !starOpenTo(g, st, e)) {
    x.flags = -(x.flags | 2);
    return false;
  }
  x.flags = pass + 1;
  return true;
};

/** A star already in the list: a shorter way through `from` lowers its distance, and an open star is re-expanded; likewise `from` itself may get shorter through the neighbour.
 *  Returns what changed: whether another pass is needed and whether the pass window must widen to the whole list. */
const relaxLink = (
  from: StarNode,
  link: StarLink,
  neighbour: StarNode,
  pass: number,
): { changed: boolean; widen: boolean } => {
  let changed = false,
    widen = false;
  if ((link.dist + from.dist) >>> 0 < neighbour.dist >>> 0) {
    neighbour.dist = (link.dist + from.dist) >>> 0;
    if (neighbour.flags > 0) {
      neighbour.flags = pass + 1;
      changed = true;
      widen = true;
    }
  }
  if (neighbour.flags > 0) {
    const d = (neighbour.dist + link.dist) >>> 0;
    if (d < from.dist >>> 0) {
      from.dist = d;
      from.flags = pass + 1;
      widen = true;
      changed = true;
    }
  }
  return { changed, widen };
};

export const buildSortedStarList = (g: Galaxy, e: Empire, blocks?: (owner: Empire) => boolean): void => {
  if (g.starList !== null) {
    return;
  }
  seedStarList(g, e, blocks);
  let pass = 1;
  let stop: StarNode | null = null;
  let changed: boolean;
  do {
    changed = false;
    const start: StarNode | null = g.starList as StarNode | null; // seedStarList filled it (TS still narrows it to null from the early return)
    let nextStop: StarNode | null = start;
    for (let n = start; n !== stop; n = n!.next) {
      if (n!.flags !== pass) {
        continue;
      }
      for (const l of n!.star.links) {
        const neighbour = l.star.sortNode;
        if (neighbour === null) {
          changed = addReachedStar(g, e, n!, l, pass, blocks) || changed;
        } else {
          const r = relaxLink(n!, l, neighbour, pass);
          changed = r.changed || changed;
          if (r.widen) {
            nextStop = null;
          }
        }
      }
      linkAdjacency(n!);
    }
    pass++;
    stop = nextStop;
  } while (changed);
  g.lastListHead = g.starList;
};

/** 00497e60 (e): the star-value list DAT_005b457c: a value per star as seen by e (10 = enemy presence, 10 - worst relation of the other owners, 3 next to a known star,
 *  0 / 2 for e's own bare stars), then values spread over the adjacency edges (-1 / -2 / -3 by who is present there). Runs only when the list is empty. */
/** The starting value of a star in the value list, or null when the star is left out: 3 next to a star `e` knows, otherwise by the worst relation to the other owners (10 - relation), 10 at an enemy star, 0 / 2 where nobody else lives. */
const startingValue = (g: Galaxy, script: ScriptHost, tick: number, e: Empire, s: Star): number | null => {
  const row = g.races[e];
  if (!s.knownBy.has(e)) {
    return s.links.some((l) => l.star.knownBy.has(e)) ? 3 : null;
  }
  if (intersects(row.enemies, s.fleetOwners) || intersects(row.enemies, s.presence)) {
    return 10;
  }
  let worst = 0xb;
  for (const slot of s.slots) {
    if (slot.owner !== NO_EMPIRE && slot.owner !== e) {
      worst = Math.min(worst, relationValue(g, script, tick, e, slot.owner));
    }
  }
  if (s.slots.length !== 0 && worst !== 0xb) {
    const v = 10 - worst;
    return v === -1 ? null : v;
  }
  return s.presence.has(e) ? 0 : 2;
};

/** Spreads the values: a star takes a neighbour's value minus 1 (an enemy-free neighbour), 2 (an allied one) or 3 (one `e` is present at) when that is higher, until nothing changes. */
const spreadValues = (g: Galaxy, e: Empire): void => {
  const row = g.races[e];
  let pass = 1;
  let changed: boolean;
  do {
    changed = false;
    for (let n = g.valueList; n !== null; n = n.next) {
      for (const edge of n.list) {
        const nb = edge.node;
        if (nb.flags !== pass) {
          continue;
        }
        const m = nb.star.presence;
        let cand = nb.dist;
        if (!intersects(row.enemies, m)) {
          if (m.has(e)) {
            cand = nb.dist - 3;
          } else if (!intersects(row.allies, m)) {
            cand = nb.dist - 1;
          } else {
            cand = nb.dist - 2;
          }
        }
        if (n.dist < cand) {
          n.dist = cand;
          n.flags = pass + 1;
          changed = true;
        }
      }
    }
    pass++;
    g.lastListHead = g.valueList;
  } while (changed);
};

export const buildValueList = (g: Galaxy, script: ScriptHost, tick: number, e: Empire): void => {
  if (g.valueList !== null) {
    return;
  }
  for (const s of g.stars) {
    s.sortNode = null;
  }
  for (const s of g.stars) {
    const v = startingValue(g, script, tick, e, s);
    if (v === null) {
      continue;
    }
    const n = newNode(g, g.valueList, s, v, v > 0 ? 1 : 0);
    g.valueList = n;
    s.sortNode = n;
    linkAdjacency(n);
  }
  spreadValues(g, e);
};

/** 00494380 (head): return a star-node list to the pools. Natively it also clears DAT_005b4574 when that is this list's head, i.e. `lastListHead` is cleared. */
export const freeStarList = (g: Galaxy, head: StarNode | null): void => {
  if (head === g.lastListHead) {
    g.lastListHead = null;
  }
  for (let n = head; n !== null;) {
    const nx = n.next;
    n.next = null;
    n.list = [];
    n = nx;
  }
};

/** 00498110 (start, e): distance-sorted list from `start` for empire e (a copy of the sorted-star list with Dijkstra-like relaxation, head = start with dist 0).
 *  Lists are cached per start star in g.distCache, most recently used first (a hit moves the entry to the front). Unreachable nodes keep dist UNREACHED and come last. */
/** Distance of a node no route reaches. Native 0x7fffffff, kept as a finite int because node distances go through uint32 wraparound sums (`>>> 0`), where Infinity would collapse to 0. */
export const UNREACHED = 0x7fffffff;

/** The nodes of the sorted star list copied for the distance search (built reversed, head insertion): the start star at 0, the rest unreached; enemy-held stars keep their negative flags. */
const seedDistNodes = (g: Galaxy, start: Star): StarNode | null => {
  for (const s of g.stars) {
    s.sortNode = null;
  }
  let rem: StarNode | null = null;
  for (let o = g.starList; o !== null; o = o.next) {
    const n: StarNode = {
      dist: o.star !== start ? UNREACHED : 0,
      flags: o.flags < 0 ? o.flags : 0,
      star: o.star,
      next: rem,
      list: [],
    };
    o.star.sortNode = n;
    linkAdjacency(n);
    rem = n;
  }
  return rem;
};

/** A min-heap of the remaining nodes by (distance, position in the seed list): the first node of the remaining list with the least distance is what the native
 *  takes next (00498110 scans the list for it, which made one search stars^2), and among equal distances the earlier position is the earlier list node.
 *  A node is pushed again when its distance drops; the older entry is skipped when popped. */
class NearestHeap {
  private dist: number[] = [];
  private pos: number[] = [];
  get size(): number {
    return this.pos.length;
  }
  private less(i: number, j: number): boolean {
    return this.dist[i] < this.dist[j] || (this.dist[i] === this.dist[j] && this.pos[i] < this.pos[j]);
  }
  private swap(i: number, j: number): void {
    [this.dist[i], this.dist[j]] = [this.dist[j], this.dist[i]];
    [this.pos[i], this.pos[j]] = [this.pos[j], this.pos[i]];
  }
  push(dist: number, pos: number): void {
    this.dist.push(dist);
    this.pos.push(pos);
    for (let i = this.pos.length - 1; i > 0;) {
      const up = (i - 1) >> 1;
      if (!this.less(i, up)) {
        break;
      }
      this.swap(i, up);
      i = up;
    }
  }
  pop(): { dist: number; pos: number } {
    const top = { dist: this.dist[0], pos: this.pos[0] };
    const lastDist = this.dist.pop()!;
    const lastPos = this.pos.pop()!;
    if (this.pos.length > 0) {
      this.dist[0] = lastDist;
      this.pos[0] = lastPos;
      for (let i = 0; ;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.pos.length && this.less(l, m)) {
          m = l;
        }
        if (r < this.pos.length && this.less(r, m)) {
          m = r;
        }
        if (m === i) {
          break;
        }
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
}

export const buildDistList = (g: Galaxy, start: Star, e: Empire): StarNode | null => {
  const hit = g.distCache.findIndex((h) => h.star === start);
  if (hit >= 0) {
    const h = g.distCache[hit];
    if (hit > 0) {
      g.distCache.splice(hit, 1);
      g.distCache.unshift(h);
    }
    return h;
  }
  buildSortedStarList(g, e);
  const order: StarNode[] = []; // the seed list in its order: a node's position breaks distance ties
  for (let n = seedDistNodes(g, start); n !== null; n = n.next) {
    order.push(n);
  }
  const taken = new Uint8Array(order.length);
  const posOf = new Map<StarNode, number>(order.map((n, i) => [n, i]));
  const heap = new NearestHeap();
  order.forEach((n, i) => {
    if (n.dist < UNREACHED) {
      heap.push(n.dist, i);
    }
  });
  let result: StarNode | null = null;
  let last: StarNode | null = null; // last emitted node
  while (heap.size > 0) {
    const { dist, pos } = heap.pop();
    const min = order[pos];
    if (taken[pos] === 1 || min.dist !== dist) {
      continue; // taken already, or an entry from before its distance dropped
    }
    taken[pos] = 1;
    if (last !== null) {
      last.next = min;
    } else {
      result = min;
    }
    if (min.flags === 0 || min.dist === 0) {
      for (const edge of min.list) {
        const nb = edge.node;
        if (nb.flags !== 1 && ((edge.dist + min.dist) | 0) < nb.dist) {
          nb.dist = edge.dist + min.dist;
          if (nb.dist < UNREACHED) {
            heap.push(nb.dist, posOf.get(nb)!);
          }
        }
      }
    }
    min.flags = 1;
    last = min;
  }
  // the rest cannot be reached: it goes on the end unsorted (in list order)
  let rest: StarNode | null = null;
  for (let i = order.length - 1; i >= 0; i--) {
    if (taken[i] === 0) {
      order[i].next = rest;
      rest = order[i];
    }
  }
  if (last === null) {
    freeStarList(g, result);
    result = rest;
  } else {
    last.next = rest;
  }
  g.distCache.unshift(result!);
  g.lastListHead = result;
  return result;
};

/** 00497900 (star, e): the star nearest to `star` (by the sorted-star list of e) that holds only e's own presence (plus neutral); gives its start distance. */
export const nearestOwnStar = (g: Galaxy, star: Star, e: Empire): { star: Star; dist: number } | null => {
  buildSortedStarList(g, e);
  let first: StarNode | null = g.starList;
  while (first !== null && first.star !== star) {
    first = first.next;
  }
  if (first === null) {
    return null;
  }
  const mine = (s: Star): boolean => {
    const others = [...unionOf(s.presence, s.fleetOwners)].filter((x) => x !== NO_EMPIRE); // natives may be present
    return others.length === 1 && others[0] === e;
  };
  let cur: StarNode = first;
  let moved: boolean;
  do {
    moved = false;
    const edges = cur.list; // the edge list is the one of the node the pass started at
    for (const edge of edges) {
      const o = edge.node;
      if (o.dist < cur.dist) {
        moved = true;
        cur = o;
      } else if (o.dist === cur.dist && !mine(cur.star) && mine(o.star)) {
        moved = true;
        cur = o;
      }
    }
  } while (moved && cur.list.length !== 0);
  if (cur.dist === 0 && mine(cur.star)) {
    return { star: cur.star, dist: first.dist };
  }
  return null;
};

/** 004964d0 (e): mean star-value-list distance over e's slots on stars where e is present (float32 sums as natively), or -1 when there is none. */
export const averageSlotValue = (g: Galaxy, script: ScriptHost, tick: number, e: Empire): number => {
  buildValueList(g, script, tick, e);
  let count = 0;
  let sum = 0;
  if (g.valueList === null) {
    return -1;
  }
  for (let n: StarNode | null = g.valueList; n !== null; n = n.next) {
    if (!n.star.presence.has(e)) {
      continue;
    }
    for (const slot of n.star.slots) {
      if (slot.owner === e) {
        count++;
        sum = Math.fround(Math.fround(n.dist) + sum);
      }
    }
  }
  return count > 0 ? Math.fround(sum / count) : -1;
};
