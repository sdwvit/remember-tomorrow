// FitMap of the ship designer: how well an item of w x h cells packs into a hull (0040a230) and the cell lookup 00421340.
// Native cluster: 0040a230 (cached per body and size; the cache has no visible effect, so it is not modelled), 00421cf0 + 00421de0 (build the free-cell map),
// 00422180 (greedy packing count) with 00422080 / 00421ff0 / 00421f80 (placement search).
import { BODY_TABLE, type BodyData } from "./bodyTable";

/** Free-cell map (00421cf0): map[layer][y][x] = 1 when the cell value is 1, `free` = count of such cells (+0x14). */
type FitMap = {
  w: number;
  h: number;
  layers: number;
  map: Uint8Array[][];
  free: number;
};

/** 00421de0 (cell_type 1 hulls: a cell is free when its value is exactly 1; every AI body has cell_type 1). */
const buildMap = (body: BodyData): FitMap => {
  const w = body.cliW,
    h = body.cliH,
    layers = body.layers;
  const map: Uint8Array[][] = [];
  let free = 0;
  for (let l = 0; l < layers; l++) {
    const rows: Uint8Array[] = [];
    for (let y = 0; y < h; y++) {
      const row = new Uint8Array(w);
      for (let x = 0; x < w; x++) {
        if (body.cells[l].charCodeAt(y * w + x) === 49) {
          row[x] = 1;
          free++;
        }
      }
      rows.push(row);
    }
    map.push(rows);
  }
  return { w, h, layers, map, free };
};

/** Scan cursor of 00422080: x (+0), y (+4) and the layer. */
type Cursor = { x: number; y: number; layer: number };

/** 00421ff0: advance the cursor to the next non-zero cell whose w x h rectangle can start there (x < W - w, y < H - h). */
const nextCell = (m: FitMap, c: Cursor, sw: number, sh: number): boolean => {
  if (c.layer < m.layers) {
    do {
      if (c.y < m.h - sh) {
        do {
          if (c.x < m.w - sw) {
            do {
              if (m.map[c.layer][c.y][c.x] !== 0) {
                return true;
              }
              c.x++;
            } while (c.x < m.w - sw);
          }
          c.y++;
          c.x = 0;
        } while (c.y < m.h - sh);
      }
      c.y = 0;
      c.layer++;
    } while (c.layer < m.layers);
  }
  return false;
};

/** 00421f80: first zero cell in the rows below the first one: returns { rows, skip } = (row offset + 1, column offset + 1), or null. */
const zeroBelow = (sw: number, sh: number, c: Cursor, m: FitMap): { rows: number; skip: number } | null => {
  for (let r = c.y + 1; r < sh + c.y; r++) {
    for (let i = c.x; i < sw + c.x; i++) {
      if (m.map[c.layer][r][i] === 0) {
        return { rows: r - c.y + 1, skip: i - c.x + 1 };
      }
    }
  }
  return null;
};

/** 00422080: find the next position where a w x h rectangle of free cells fits (cursor is left at its top left corner). */
const nextFit = (m: FitMap, c: Cursor, sw: number, sh: number): boolean => {
  for (;;) {
    if (!nextCell(m, c, sw, sh)) {
      return false;
    }
    let skip = 0;
    for (let i = c.x; i < c.x + sw; i++) {
      if (m.map[c.layer][c.y][i] === 0) {
        skip = i - c.x + 1;
        break;
      }
    }
    if (skip === 0) {
      const z = zeroBelow(sw, sh, c, m);
      if (z === null) {
        return true;
      }
      c.x += z.skip;
      if (c.x < m.w - sw) {
        continue;
      }
    } else {
      c.x += skip;
      if (m.w - sw > c.x) {
        continue;
      }
    }
    c.y++;
    c.x = 0;
    if (!(c.y < m.h - sh)) {
      c.layer++;
      c.y = 0;
    }
  }
};

/** 00422180: number of non-overlapping w x h rectangles the greedy scan places (the map is consumed). */
const packCount = (m: FitMap, sw: number, sh: number): number => {
  let n = 0;
  const c: Cursor = { x: 0, y: 0, layer: 0 };
  while (nextFit(m, c, sw, sh)) {
    n++;
    for (let y = c.y; y < sh + c.y; y++) {
      for (let x = c.x; x < sw + c.x; x++) {
        m.map[c.layer][y][x] = 0;
      }
    }
  }
  return n;
};

const fitCache = new WeakMap<BodyData, Map<number, number>>();
/** Memoized: the value only depends on the hull and the item size, and design creation asks for it for every item on every pick (seconds per design without the cache). */
export const fitValue = (body: BodyData, w: number, h: number): number => {
  let perBody = fitCache.get(body);
  if (!perBody) {
    fitCache.set(body, (perBody = new Map()));
  }
  const key = w * 256 + h;
  let v = perBody.get(key);
  if (v === undefined) {
    perBody.set(key, (v = computeFitValue(body, w, h)));
  }
  return v;
};

/** 0040a230 (body, {w, h}): the fit value of a w x h item in a body, float32 (0 when nothing fits). A map with fewer than 0x6f free cells is replaced by the race 6 body of the same type. */
const computeFitValue = (body: BodyData, w: number, h: number): number => {
  let m = buildMap(body);
  if (m.free < 0x6f) {
    const repl = BODY_TABLE[6 * 11 + body.typeNo];
    if (repl) {
      m = buildMap(repl);
    }
  }
  const cells = m.free; // read after the (freed) map in the native code, same value
  const n = packCount(m, w, h);
  if (n < 1) {
    return 0;
  }
  return ((n + 0.9) * (w * h)) / cells;
};

/** 00421340 (body, x, y, layer): the cell kind at (x, y) of a layer. 3..6 mark turret mount areas: 3 / 4 whole-ship, 5 / 6 left / right half (decoded from the jump table). */
export const cellKind = (body: BodyData, x: number, y: number, layer: number): number => {
  const v = body.cells[layer].charCodeAt(y * body.cliW + x) - 48;
  if (v <= 2) {
    return v;
  }
  const klass = body.class,
    typeNo = body.typeNo;
  if (typeNo === 3 && layer === 0) {
    return 3;
  }
  if (klass === 1) {
    return klass + 3;
  }
  if (layer === 0) {
    return 3;
  }
  if (klass <= 1) {
    return v;
  }
  return 5 + (x >= body.cliW >> 1 ? 1 : 0);
};
