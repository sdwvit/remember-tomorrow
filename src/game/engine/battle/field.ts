// A grid of the ships on the field, one per side, so that "the nearest enemy" and "an enemy within range" look at the ships close by instead of every ship.
// The answers are the same as a scan of the whole ship list: the nearest by the same distance, ties to the ship first in the list.
import { ARENA, wrapDist, wrapPos } from "./ship";
import type { Vec2 } from "./types";

// The field wraps at its edges (ship.ts): the grid is a torus, cells are numbered from the wrapped position and distances go the short way round.
const CELL = 32;
const COLS = Math.ceil(ARENA.width / CELL);
const ROWS = Math.ceil(ARENA.height / CELL);
/** Rounding margin of the distance bounds: a cell is skipped only when it is surely farther. */
const MARGIN = 1e-6;
/** Cell offsets looked at from a cell: lo .. lo + n - 1, each column (row) of the torus once. */
const LO_X = -Math.floor((COLS - 1) / 2);
const LO_Y = -Math.floor((ROWS - 1) / 2);

// Ring order depends only on the starting cell. Share it across queries and both sides.
const ringsByCell: Uint16Array[][] = [];
const ringsFrom = (col: number, row: number): Uint16Array[] => {
  const origin = row * COLS + col;
  if (ringsByCell[origin]) {
    return ringsByCell[origin];
  }
  const rings: number[][] = [];
  for (let dy = LO_Y; dy < LO_Y + ROWS; dy++) {
    const y = (row + dy + ROWS) % ROWS;
    for (let dx = LO_X; dx < LO_X + COLS; dx++) {
      const x = (col + dx + COLS) % COLS;
      const r = Math.max(Math.abs(dx), Math.abs(dy));
      (rings[r] ??= []).push(y * COLS + x);
    }
  }
  const result = rings.map((ring) => Uint16Array.from(ring));
  ringsByCell[origin] = result;
  return result;
};

const cellOf = (p: Vec2): number => {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
    return -1;
  }
  const q = wrapPos(p);
  return Math.min(ROWS - 1, Math.floor(q.y / CELL)) * COLS + Math.min(COLS - 1, Math.floor(q.x / CELL));
};
/** Distance from v to the span of cell k (wrapped coordinates) the short way round: the nearest of the cell's three copies. */
const gap = (v: number, k: number, size: number): number => {
  let best = Infinity;
  for (const shift of [-size, 0, size]) {
    const lo = k * CELL + shift,
      hi = Math.min(lo + CELL, size + shift);
    let distance = 0;
    if (v < lo) {
      distance = lo - v;
    } else if (v > hi) {
      distance = v - hi;
    }
    best = Math.min(best, distance);
  }
  return best;
};

export type FieldGrid = {
  /** Puts item number `i` where `pos` is, or takes it out (`pos` null). */
  place(i: number, pos: Vec2 | null): void;
  clear(): void;
  /** Visit candidate cells within the current distance limit. Return true to stop. */
  walk(p: Vec2, limit: () => number, visit: (i: number) => boolean): void;
  /** Visit candidates along a swept segment, including hulls across arena seams. */
  along(p: Vec2, move: Vec2, padding: number, visit: (i: number) => void): void;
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
    const q = wrapPos(p);
    const col = Math.min(COLS - 1, Math.floor(q.x / CELL));
    const row = Math.min(ROWS - 1, Math.floor(q.y / CELL));
    const rings = ringsFrom(col, row);
    for (let r = 0; r < rings.length; r++) {
      // Every item r or more rings out is at least (r - 1) * CELL away.
      if ((r - 1) * CELL > limit() + MARGIN) {
        return;
      }
      const ring = rings[r];
      for (let j = 0; j < ring.length; j++) {
        const id = ring[j];
        const list = cells[id];
        if (!list.length) {
          continue;
        }
        const x = id % COLS, y = Math.floor(id / COLS);
        if (Math.hypot(gap(q.x, x, ARENA.width), gap(q.y, y, ARENA.height)) > limit() + MARGIN) {
          continue;
        }
        for (let k = 0; k < list.length; k++) {
          if (visit(list[k])) {
            return;
          }
        }
      }
    }
  };

  // Short flights usually cross only one or two cells. Scan the segment's padded
  // bounding box directly, leaving the exact hull intersection to the caller.
  const along: FieldGrid["along"] = (p, move, padding, visit) => {
    const pad = padding + MARGIN;
    const x0 = Math.floor((p.x + Math.min(0, move.x) - pad) / CELL);
    const y0 = Math.floor((p.y + Math.min(0, move.y) - pad) / CELL);
    const x1 = Math.min(x0 + COLS - 1, Math.floor((p.x + Math.max(0, move.x) + pad) / CELL));
    const y1 = Math.min(y0 + ROWS - 1, Math.floor((p.y + Math.max(0, move.y) + pad) / CELL));
    for (let y = y0; y <= y1; y++) {
      const row = (((y % ROWS) + ROWS) % ROWS) * COLS;
      for (let x = x0; x <= x1; x++) {
        const list = cells[row + (((x % COLS) + COLS) % COLS)];
        for (let k = 0; k < list.length; k++) {
          visit(list[k]);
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
          const d = wrapDist(p, q);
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
          found = wrapDist(q, p) <= range;
        }
        return found;
      },
    );
    return found;
  };

  return { place, clear, walk, along, nearest, anyWithin };
};

/** Append-only positions for one scan or firing phase. Equal-width cells keep seam queries symmetric. */
export const createRangeGrid = <T>(arena: { width: number; height: number }) => {
  const cols = Math.ceil(arena.width / CELL), rows = Math.ceil(arena.height / CELL);
  const sx = cols / arena.width, sy = rows / arena.height;
  const cells: T[][] = [];
  const wrap = (i: number, n: number) => ((i % n) + n) % n;
  const add = (p: Vec2, item: T) => {
    const x = wrap(Math.floor(p.x * sx), cols);
    const y = wrap(Math.floor(p.y * sy), rows);
    (cells[y * cols + x] ??= []).push(item);
  };
  /** Visit candidates in the enclosing square once each. The caller checks exact distance. */
  const some = (p: Vec2, range: number, visit: (item: T) => boolean): boolean => {
    if (!cells.length) {
      return false;
    }
    const r = Math.min(range, Math.max(arena.width, arena.height)) + MARGIN;
    const x0 = Math.floor((p.x - r) * sx), y0 = Math.floor((p.y - r) * sy);
    const x1 = Math.min(x0 + cols - 1, Math.floor((p.x + r) * sx));
    const y1 = Math.min(y0 + rows - 1, Math.floor((p.y + r) * sy));
    for (let y = y0; y <= y1; y++) {
      const row = wrap(y, rows) * cols;
      for (let x = x0; x <= x1; x++) {
        const list = cells[row + wrap(x, cols)];
        if (list?.some(visit)) {
          return true;
        }
      }
    }
    return false;
  };
  return { add, some };
};
