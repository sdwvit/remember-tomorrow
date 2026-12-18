// A grid of the ships on the field, one per side, so that "the nearest enemy" and "an enemy within range" look at the ships close by instead of every ship.
// The answers are the same as a scan of the whole ship list: the nearest by the same distance, ties to the ship first in the list.
import { ARENA } from "./ship";
import type { Vec2 } from "./types";

const CELL = 32;
/** One cell of margin around the arena (the enemy flies in from x = -1); the outer cells reach to infinity. */
const ORIGIN = -CELL;
const COLS = Math.ceil(ARENA.width / CELL) + 2;
const ROWS = Math.ceil(ARENA.height / CELL) + 2;
/** Rounding margin of the distance bounds: a cell is skipped only when it is surely farther. */
const MARGIN = 1e-6;

/** A position off the grid goes to the outer cell: cell numbers stay in step with coordinates, so cells k apart are at least (k - 1) * CELL apart. */
const colOf = (x: number): number => Math.min(COLS - 1, Math.max(0, Math.floor((x - ORIGIN) / CELL)));
const rowOf = (y: number): number => Math.min(ROWS - 1, Math.max(0, Math.floor((y - ORIGIN) / CELL)));
const cellOf = (p: Vec2): number =>
  Number.isFinite(p.x) && Number.isFinite(p.y) ? rowOf(p.y) * COLS + colOf(p.x) : -1;
/** Distance from v to the span of cell k (the outer cells reach to infinity). */
const gap = (v: number, k: number, last: number): number => {
  const lo = k === 0 ? -Infinity : ORIGIN + k * CELL;
  const hi = k === last ? Infinity : ORIGIN + (k + 1) * CELL;
  return v < lo ? lo - v : v > hi ? v - hi : 0;
};

export type FieldGrid = {
  /** Puts item number `i` where `pos` is, or takes it out (`pos` null). */
  place(i: number, pos: Vec2 | null): void;
  clear(): void;
  /** The item nearest to `p` among those `ok` accepts: the least distance, ties to the lowest number; null when none. */
  nearest(p: Vec2, ok: (i: number) => boolean): number | null;
  /** Whether an item `ok` accepts is within `range` of `p`. */
  anyWithin(p: Vec2, range: number, ok: (i: number) => boolean): boolean;
};

/** `posOf(i)` is item i's position now; `count` the number of items. */
export const createFieldGrid = (count: number, posOf: (i: number) => Vec2): FieldGrid => {
  const cells: number[][] = Array.from({ length: COLS * ROWS }, () => []);
  const cellNo = new Int32Array(count).fill(-1);

  const place = (i: number, pos: Vec2 | null): void => {
    const next = pos === null ? -1 : cellOf(pos);
    const prev = cellNo[i];
    if (next === prev) {
      return;
    }
    if (prev >= 0) {
      const list = cells[prev];
      const at = list.indexOf(i);
      list[at] = list[list.length - 1];
      list.pop();
    }
    if (next >= 0) {
      cells[next].push(i);
    }
    cellNo[i] = next;
  };
  const clear = (): void => {
    for (const c of cells) {
      c.length = 0;
    }
    cellNo.fill(-1);
  };

  /**
   * Walks the cells around `p` ring by ring, nearest rings first, and calls `visit` on the items of each cell that may hold one within `limit()`
   * (the limit may shrink as the walk goes). Stops when `visit` returns true or no farther cell can be within the limit.
   */
  const walk = (p: Vec2, limit: () => number, visit: (i: number) => boolean): void => {
    const col = colOf(p.x);
    const row = rowOf(p.y);
    const lastRing = Math.max(col, COLS - 1 - col, row, ROWS - 1 - row);
    const cell = (x: number, y: number): boolean => {
      const list = cells[y * COLS + x];
      if (list.length === 0 || Math.hypot(gap(p.x, x, COLS - 1), gap(p.y, y, ROWS - 1)) > limit() + MARGIN) {
        return false;
      }
      for (let k = 0; k < list.length; k++) {
        if (visit(list[k])) {
          return true;
        }
      }
      return false;
    };
    for (let r = 0; r <= lastRing; r++) {
      // every item r or more rings out is at least (r - 1) * CELL away
      if ((r - 1) * CELL > limit() + MARGIN) {
        return;
      }
      const y0 = Math.max(0, row - r);
      const y1 = Math.min(ROWS - 1, row + r);
      for (let y = y0; y <= y1; y++) {
        if (y === row - r || y === row + r) {
          for (let x = Math.max(0, col - r), x1 = Math.min(COLS - 1, col + r); x <= x1; x++) {
            if (cell(x, y)) {
              return;
            }
          }
        } else if ((col - r >= 0 && cell(col - r, y)) || (r > 0 && col + r < COLS && cell(col + r, y))) {
          return;
        }
      }
    }
  };

  const nearest = (p: Vec2, ok: (i: number) => boolean): number | null => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return null; // every distance is NaN: the list scan finds none
    }
    let best = -1;
    let bestDist = Infinity;
    walk(
      p,
      () => bestDist,
      (i) => {
        if (ok(i)) {
          const q = posOf(i);
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < bestDist || (best >= 0 && d === bestDist && i < best)) {
            best = i;
            bestDist = d;
          }
        }
        return false;
      },
    );
    return best >= 0 ? best : null;
  };

  const anyWithin = (p: Vec2, range: number, ok: (i: number) => boolean): boolean => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return false;
    }
    let found = false;
    walk(
      p,
      () => range,
      (i) => {
        if (ok(i)) {
          const q = posOf(i);
          found = Math.hypot(q.x - p.x, q.y - p.y) <= range;
        }
        return found;
      },
    );
    return found;
  };

  return { place, clear, nearest, anyWithin };
};
