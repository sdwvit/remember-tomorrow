// Where on the hull a turret fires from: the native per-body turret table (body +0xb8, built by 0040a900, read by the fire code 00453490).
// 0040a900 takes each turret cell of the body (the slots of bodies.json, in the same order) and, for each of the 64 headings, turns the cell's place on the
// body picture into the field: k = 0..63 is the angle pi + k * 2pi / 64, the cell (x, y) is ((x + 2) * 10, (y + 2) * 10) picture pixels from the picture's
// corner, made relative to the picture's centre and scaled to the body's game size (picture height -> game height); then
//   X = trunc(fx cos + fy sin) + cx,   Y = trunc(trunc(fy cos - fx sin) * 0.5) + cy
// (the y half is the isometric view's foreshortening, body +0x138 = 0.5). 00453490 adds the entry of the ship's heading (+0x10, 0044f790) to the ship's corner.
import { BODY_TABLE, type BodyData } from "../ai/bodyTable";
import { widthOf } from "./sim";
import type { Vec2 } from "./types";

/** 004119d0, per body file: picture width +0x110, height +0x114, game width +0x118, height +0x11c, turning centre +0x120 / +0x124 (sp.cli and pl.cli are
 * shared by every race). */
const PICTURE: Partial<Record<string, readonly [number, number, number, number, number, number]>> = {
  "d1.cli": [328, 350, 32, 24, 16, 12],
  "z1.cli": [393, 400, 32, 24, 16, 12],
  "e1.cli": [252, 352, 32, 24, 16, 12],
  "g1.cli": [236, 350, 32, 24, 16, 12],
  "l1.cli": [416, 350, 32, 24, 16, 12],
  "m1.cli": [620, 368, 32, 24, 16, 12],
  "v1.cli": [451, 307, 32, 24, 16, 12],
  "s1.cli": [311, 350, 32, 24, 16, 12],
  "u1.cli": [398, 369, 32, 24, 16, 12],
  "z2.cli": [454, 350, 35, 26, 17, 13],
  "d2.cli": [431, 400, 35, 26, 17, 13],
  "e2.cli": [447, 402, 35, 26, 17, 13],
  "g2.cli": [268, 400, 35, 26, 17, 13],
  "m2.cli": [554, 426, 35, 26, 17, 13],
  "v2.cli": [594, 410, 35, 26, 17, 13],
  "s2.cli": [406, 457, 35, 26, 17, 13],
  "u2.cli": [294, 446, 35, 26, 17, 13],
  "l2.cli": [425, 400, 35, 26, 17, 13],
  "d3.cli": [432, 450, 38, 29, 19, 14],
  "e3.cli": [454, 438, 38, 29, 19, 14],
  "g3.cli": [399, 450, 38, 29, 19, 14],
  "l3.cli": [425, 400, 38, 29, 19, 14],
  "m3.cli": [624, 387, 38, 29, 19, 14],
  "v3.cli": [782, 423, 38, 29, 19, 14],
  "z3.cli": [458, 450, 38, 29, 19, 14],
  "s3.cli": [511, 394, 38, 29, 19, 14],
  "u3.cli": [574, 452, 38, 29, 19, 14],
  "l4.cli": [767, 497, 100, 75, 50, 37],
  "d4.cli": [589, 600, 100, 75, 50, 37],
  "e4.cli": [734, 517, 100, 75, 50, 37],
  "g4.cli": [595, 454, 100, 75, 50, 37],
  "m4.cli": [683, 485, 100, 75, 50, 37],
  "v4.cli": [786, 456, 100, 75, 50, 37],
  "z4.cli": [684, 485, 100, 75, 50, 37],
  "s4.cli": [670, 499, 100, 75, 50, 37],
  "u4.cli": [758, 513, 100, 75, 50, 37],
  "d5.cli": [272, 600, 640, 480, 320, 240],
  "g5.cli": [394, 600, 640, 480, 320, 240],
  "e5.cli": [418, 552, 640, 480, 320, 240],
  "m5.cli": [641, 586, 640, 480, 320, 240],
  "v5.cli": [351, 570, 640, 480, 320, 240],
  "z5.cli": [303, 600, 640, 480, 320, 240],
  "u5.cli": [133, 596, 640, 480, 320, 240],
  "s5.cli": [195, 579, 640, 480, 320, 240],
  "l5.cli": [329, 584, 640, 480, 320, 240],
  "l6.cli": [441, 792, 800, 600, 400, 250],
  "d6.cli": [387, 700, 800, 600, 400, 250],
  "e6.cli": [485, 741, 800, 600, 400, 250],
  "g6.cli": [509, 700, 800, 600, 400, 250],
  "m6.cli": [453, 674, 800, 600, 400, 250],
  "z6.cli": [243, 700, 800, 600, 400, 250],
  "u6.cli": [242, 696, 800, 600, 400, 250],
  "s6.cli": [337, 692, 800, 600, 400, 250],
  "v6.cli": [379, 691, 800, 600, 400, 250],
  "d7.cli": [333, 800, 960, 720, 450, 350],
  "e7.cli": [647, 832, 960, 720, 450, 350],
  "g7.cli": [511, 800, 960, 720, 450, 350],
  "m7.cli": [412, 758, 960, 720, 450, 350],
  "z7.cli": [254, 800, 960, 720, 450, 350],
  "s7.cli": [405, 790, 960, 720, 450, 350],
  "v7.cli": [421, 787, 960, 720, 450, 350],
  "u7.cli": [295, 790, 960, 720, 450, 350],
  "v8.cli": [511, 997, 1200, 900, 600, 400],
  "z8.cli": [397, 1283, 1200, 900, 600, 400],
  "s8.cli": [519, 894, 1200, 900, 600, 400],
  "e8.cli": [562, 987, 1200, 900, 600, 400],
  "g8.cli": [681, 900, 1200, 900, 600, 400],
  "m8.cli": [822, 893, 1200, 900, 600, 400],
  "u8.cli": [595, 892, 1200, 900, 600, 400],
  "v9.cli": [726, 1099, 1760, 1320, 850, 560],
  "z9.cli": [579, 1400, 1760, 1320, 850, 560],
  "g9.cli": [840, 960, 1760, 1320, 880, 600],
  "s9.cli": [677, 1045, 1760, 1320, 880, 500],
  "m9.cli": [666, 975, 1760, 1320, 850, 560],
  "e9.cli": [776, 1024, 1760, 1320, 850, 560],
  "u9.cli": [619, 1048, 1760, 1320, 850, 560],
  "sp.cli": [448, 448, 640, 480, 400, 250],
  "pl.cli": [1328, 1044, 1760, 1320, 900, 600],
};

/** Headings of the table (body +0x144) and picture pixels per body cell (DAT_004e2310 / DAT_004e2314). */
export const HEADINGS = 64;
const CELL_PX = 10;

/** The native heading index of a facing (0044f790): 0 faces +y, a quarter turn is 16, going through +x first. */
export const headingIndex = (facing: number): number => {
  const dx = Math.cos(facing),
    a = Math.acos(Math.max(-1, Math.min(1, Math.sin(facing))));
  return (
    Math.trunc(dx >= 0 ? (a * HEADINGS) / (2 * Math.PI) + 1 : HEADINGS - (a * HEADINGS) / (2 * Math.PI)) % HEADINGS
  );
};

const s16 = (v: number): number => (v << 16) >> 16;

/** 0040a900: per turret slot, the 64 (x, y) table entries in native units, made relative to the centre of the body's game-size box (where our screen centres
 * the ship's picture; the native adds them to the ship's corner, and its ship box is the same size for every body but the shuttle, satellite and platform), and
 * scaled from the game size to the drawn width (2 x radius = the native ship width, 00464470): only the shuttle differs, its game box is 100 wide, its hull 50. */
export const turretTable = (body: BodyData): Vec2[][] | null => {
  // Generated sheets rotate about the frame center, with 4:3 cells and no native offsets.
  const native = PICTURE[body.cli];
  const width = widthOf(body.typeNo);
  const [w, h, gw, gh, cx, cy] = native ?? [
    body.cliW * CELL_PX, body.cliH * CELL_PX, width, width * 0.75, width / 2, width * 0.375,
  ];
  const sx = gw / Math.trunc((h * gw) / gh),
    sy = gh / h,
    fit = widthOf(body.typeNo) / gw;
  return body.slots.map((slot) => {
    // Generated slot kinds 0..3 correspond to squares of 6, 4, 5 and 3 cells.
    const offset = native ? 2 : ([3, 2, 2.5, 1.5][slot.b] ?? 2);
    const fx = Math.trunc(((slot.x + offset) * CELL_PX - Math.trunc(w / 2)) * sx),
      fy = Math.trunc(((slot.y + offset) * CELL_PX - Math.trunc(h / 2)) * sy);
    const out: Vec2[] = [];
    for (let k = 0; k < HEADINGS; k++) {
      const t = Math.PI + (k * 2 * Math.PI) / HEADINGS,
        c = Math.cos(t),
        s = Math.sin(t);
      out.push({
        x: (s16(Math.trunc(fx * c + fy * s)) + cx - gw / 2) * fit,
        y: (s16(Math.trunc(Math.trunc(fy * c - s * fx) * 0.5)) + cy - gh / 2) * fit,
      });
    }
    return out;
  });
};

const tables = new Map<number, Vec2[][] | null>();
const tableOf = (bodyId: number): Vec2[][] | null => {
  if (!tables.has(bodyId)) {
    const body = BODY_TABLE.find((b): b is BodyData => b !== null && b.id === bodyId);
    tables.set(bodyId, body ? turretTable(body) : null);
  }
  return tables.get(bodyId)!;
};

/** The muzzle of a turret on hull slot `slot` of body `bodyId` at `facing`, from the ship's centre in native units; null when the body or slot is unknown. */
export const muzzleOffset = (bodyId: number | undefined, slot: number, facing: number): Vec2 | null =>
  muzzleByHeading(bodyId, slot)?.[headingIndex(facing)] ?? null;

/** Shared native offsets for one hull slot, indexed by the ship's current heading. */
export const muzzleByHeading = (bodyId: number | undefined, slot: number): readonly Vec2[] | undefined =>
  bodyId === undefined ? undefined : tableOf(bodyId)?.[slot];
