// Where a ship's hull is on the field (NOT NATIVE: the native hits a box): the silhouette of its lowest-res sprite at its heading (hullMasks.json, built by
// tools/hull-masks.mjs), laid over the field as the battle screen draws it: the frame centred on the ship, 2 * radius wide, keeping its aspect.
import MASKS from "./hullMasks.json";
import type { Vec2 } from "./types";

type Mask = { w: number; h: number; frames: number; aspect: number; bits: string };
const decoded = new Map<number, { m: Mask; bits: Uint8Array }>();

/** The sprite frame of a heading among `count` (frame 0 faces +y, a quarter turn = count / 4 through +x). */
export const frameFor = (facing: number, count: number): number => {
  const dx = Math.cos(facing),
    dy = Math.sin(facing),
    a = Math.acos(Math.max(-1, Math.min(1, dy))),
    half = count / 2;
  return Math.trunc(dx >= 0 ? (a * half) / Math.PI + 1 : count - (a * half) / Math.PI) % count;
};

/** Body types 9 and 10 have no sprites: they borrow the same race's 4 and 7 (as hullSprites bodyOf). */
const maskOf = (bodyId: number) => {
  const type = bodyId % 16;
  let id = bodyId;
  if (type === 9) {
    id -= 5;
  } else if (type === 10) {
    id -= 3;
  }
  let hit = decoded.get(id);
  if (!hit) {
    const m = (MASKS as Record<string, Mask>)[String(id)];
    if (!m) {
      return undefined;
    }
    const raw = atob(m.bits),
      bits = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      bits[i] = raw.charCodeAt(i);
    }
    hit = { m, bits };
    decoded.set(id, hit);
  }
  return hit;
};

/** Radius enclosing the entire sprite rectangle, for pruning collision candidates. */
export const hullBound = (bodyId: number | undefined, radius: number): number => {
  const mask = bodyId === undefined ? undefined : maskOf(bodyId);
  return mask ? radius * Math.hypot(1, mask.m.aspect) : radius;
};

/** Whether a point `d` from the ship's centre is on its hull; a body without a sprite is its circle of `radius`. */
export const onHull = (bodyId: number | undefined, facing: number, radius: number, d: Vec2): boolean => {
  const mk = bodyId === undefined ? undefined : maskOf(bodyId);
  if (!mk) {
    return d.x * d.x + d.y * d.y <= radius * radius;
  }
  const { m, bits } = mk,
    u = Math.floor((d.x / (2 * radius) + 0.5) * m.w),
    v = Math.floor((d.y / (2 * radius * m.aspect) + 0.5) * m.h);
  if (u < 0 || v < 0 || u >= m.w || v >= m.h) {
    return false;
  }
  const i = (frameFor(facing, m.frames) * m.h + v) * m.w + u;
  return ((bits[i >> 3] >> (i & 7)) & 1) === 1;
};

/** The first point of the way a -> b (offsets from the ship's centre) on the hull, tried at steps of a quarter cell, or null. */
export const hullOnWay = (bodyId: number | undefined, facing: number, radius: number, a: Vec2, b: Vec2): Vec2 | null => {
  const len = Math.hypot(b.x - a.x, b.y - a.y),
    step = Math.max(1e-6, (2 * radius) / 16 / 4),
    n = Math.min(400, Math.ceil(len / step));
  for (let k = 0; k <= n; k++) {
    const t = n ? k / n : 0,
      p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    if (onHull(bodyId, facing, radius, p)) {
      return p;
    }
  }
  return null;
};
