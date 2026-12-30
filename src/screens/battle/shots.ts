import { spriteLoaded } from "./spriteRevision";
import { assetUrl } from "../../resources/assetUrl";
import type { BattleEffect, BattleProjectile, Vec2 } from "../../game/engine/battle/types";
import { NATIVE_FRAMES_PER_TICK } from "../../game/engine/battle/sim";

// Use the catalogue sprites for projectiles and impacts. Native primitives also serve as loading fallbacks.
// The numbers come from public/json/battle/shots/manifest.json (tools/assets/web_battle_shots.py in the RE project), which also documents each routine:
// laser beams 00472360 / 00471c50 / 004715b0, impulse shots 0047df10, rockets 00465d30 (smoke 00464990, body 00464c30), explosions 0047a470 / 0047a150, shield flash 0047a580.
// Native sizes are in native field units; `nz` below is the native zoom, native units per screen pixel (the original keeps it within 0.5 .. 8.8).

type Rgb = [number, number, number];
type Look = {
  name: string;
  forClass: number;
  kind: "LASER" | "IMPULSE" | "ROCKET" | "TURRET";
  imageInfo?: string[];
  repeatAnimation?: number;
  color?: Rgb;
  ellipseRad?: number;
  zeroAgeSize?: number;
  maxAgeSize?: number;
  maxAgeTime?: number;
  glowSizeMult?: number;
  negativeYMult?: number;
};
type SheetInfo = { zoom?: number; file: string; w: number; h: number; frames: number; cols: number };
type Manifest = {
  effects: Record<string, string[]>;
  sizeBounds: Record<string, number[]>;
  sizeAbove: Record<string, number>;
  kinds: { kind: number; type: number; count: number }[];
  weapons: Look[];
  sets: Record<string, SheetInfo>;
};

let manifest: Manifest | null = null;
let loading: Promise<void> | null = null;
const load = () =>
  (loading ??= fetch(assetUrl("/json/battle/shots/manifest.json"))
    .then((r) => r.json())
    .then(
      (m: Manifest) => {
        manifest = m?.weapons ? m : null;
        spriteLoaded();
      },
      () => undefined,
    ));
/** Starts loading the manifest (the draw functions below fall back to built-in looks until it is in). */
export const loadShots = (): void => {
  if (typeof fetch !== "undefined") {
    void load().catch(() => undefined);
  }
};

const looks = new Map<string, Map<number, Look | null>>();
/** A weapon's look by catalogue name and hull class; the same name of another class when that class has none. */
export const lookOf = (w: BattleProjectile["weapon"]): Look | null => {
  if (!w || !manifest) {
    return null;
  }
  let classes = looks.get(w.name);
  if (!classes) {
    classes = new Map();
    looks.set(w.name, classes);
  }
  let l = classes.get(w.forClass);
  if (l === undefined) {
    l =
      manifest.weapons.find((x) => x.name === w.name && x.forClass === w.forClass) ??
      manifest.weapons.find((x) => x.name === w.name) ??
      null;
    classes.set(w.forClass, l);
  }
  return l;
};

// Looks of a shot whose weapon is unknown (a design without weapon names): the plain laser and the class 1 blaster.
const LASER_RED: Rgb = [252, 0, 0];
const BLASTER: Look = { name: "Blaster", forClass: 1, kind: "IMPULSE", color: [0, 255, 0], ellipseRad: 0.3, maxAgeSize: 4, glowSizeMult: 0.25 };

const rgba = (c: Rgb, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** The screen side of the field: world (arena) point -> canvas pixel, the device pixel ratio and the native zoom. */
export type ShotsProj = {
  at: (p: Vec2) => { sx: number; sy: number };
  dpr: number;
  /** Native units per CSS pixel. */
  nz: number;
  /** Visible when a point is inside the viewport (with a margin). */
  onScreen: (sx: number, sy: number) => boolean;
};

/** NOT NATIVE: the original never zooms out past 8.8 native units a pixel; our arena shows the whole field, so small effects are sized as at 8.8 at most and never vanish. */
const NATIVE_MAX_ZOOM = 8.8;

// ---- laser beams (00472360): an additive ribbon from the shooter to the target, a bright pulse running along it ----
const beamGrads = new Map<string, CanvasGradient>();
/** Across the ribbon (unit half width, y -1..1): edge in the colour at alpha 0, 0.1 of the half width in the colour at 0.6, the centre white. */
const beamGrad = (ctx: CanvasRenderingContext2D, c: Rgb): CanvasGradient => {
  const key = c.join(",");
  let g = beamGrads.get(key);
  if (!g) {
    g = ctx.createLinearGradient(0, -1, 0, 1);
    g.addColorStop(0, rgba(c, 0));
    g.addColorStop(0.45, rgba(c, 0.6));
    g.addColorStop(0.5, "rgba(255,255,255,1)");
    g.addColorStop(0.55, rgba(c, 0.6));
    g.addColorStop(1, rgba(c, 0));
    beamGrads.set(key, g);
  }
  return g;
};
/** The ribbon pieces of a beam (00472360 -> 00471c50): fractions along it (from, to), alpha (a0, a1) and width (w0, w1) at both ends. */
export const beamPieces = (life: number, left: number): [number, number, number, number, number, number][] => {
  if (life < 2) {
    return [[0, 1, 1, 1, 1, 0.5]];
  }
  const p5 = Math.min(1, Math.max(0, 1 - left / life)),
    p6 = Math.min(1, Math.max(0, 1 - (left - 1) / life)),
    w5 = p5 * 0.5 + (1 - p5),
    w6 = p6 * 0.5 + (1 - p6);
  return [
    [0, p5, 0, 0.9, 1, w5],
    [p5, p6, 0.9, 0.9, w5, w6],
    [p6, 1, 0.9, 0, w6, 0.5],
  ];
};
const SLICES = 4;
const drawBeam = (ctx: CanvasRenderingContext2D, pr: ShotsProj, p: BattleProjectile) => {
  if (!p.to) {
    return;
  }
  const a = pr.at(p.pos),
    b = pr.at(p.to);
  if (!pr.onScreen(a.sx, a.sy) && !pr.onScreen(b.sx, b.sy)) {
    return;
  }
  const dx = b.sx - a.sx,
    dy = b.sy - a.sy,
    len = Math.hypot(dx, dy);
  if (len < 0.5) {
    return;
  }
  const c = lookOf(p.weapon)?.color ?? LASER_RED,
    W = Math.min(6, Math.max(2, 6 - (pr.nz * 3) / 8.8)),
    cos = dx / len,
    sin = dy / len,
    n = Math.max(1, p.count ?? 1),
    gap = 5 / pr.nz, // mounts 5 native units apart
    pieces = beamPieces(p.life ?? 5, p.left ?? p.life ?? 5);
  ctx.fillStyle = beamGrad(ctx, c);
  for (let m = 0; m < n; m++) {
    const off = (m - (n - 1) / 2) * gap,
      ox = a.sx - sin * off,
      oy = a.sy + cos * off;
    for (const [f0, f1, a0, a1, w0, w1] of pieces) {
      for (let i = 0; i < SLICES; i++) {
        const t0 = i / SLICES,
          t1 = (i + 1) / SLICES,
          tm = (t0 + t1) / 2,
          alpha = a0 + (a1 - a0) * tm,
          hw = W * (w0 + (w1 - w0) * tm);
        if (alpha <= 0.01 || f1 <= f0) {
          continue;
        }
        const x0 = len * (f0 + (f1 - f0) * t0),
          x1 = len * (f0 + (f1 - f0) * t1);
        ctx.globalAlpha = alpha;
        ctx.setTransform(pr.dpr * cos, pr.dpr * sin, -pr.dpr * sin * hw, pr.dpr * cos * hw, pr.dpr * ox, pr.dpr * oy);
        ctx.fillRect(x0, -1, x1 - x0, 2);
      }
    }
  }
};

/**
 * A triangle fan whose centre has alpha `a` and whose ring has alpha 0, as the original's al_draw_prim fans (ring vertex alpha 0 in 0047df10 and 0047a580).
 * Each triangle gets the linear gradient that the vertex colours interpolate to: `a` at the centre, 0 along its outer edge.
 * Drawn additively, the anti-aliased edges of neighbouring triangles add up to full cover, so no seams show.
 */
const fadeFan = (ctx: CanvasRenderingContext2D, cx: number, cy: number, ring: readonly [number, number][], c: Rgb, a: number) => {
  const on = rgba(c, a),
    off = rgba(c, 0);
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i],
      [x2, y2] = ring[(i + 1) % ring.length],
      ex = x2 - x1,
      ey = y2 - y1,
      l2 = ex * ex + ey * ey;
    if (l2 <= 0) {
      continue;
    }
    // foot of the perpendicular from the centre on the outer edge
    const t = ((cx - x1) * ex + (cy - y1) * ey) / l2,
      g = ctx.createLinearGradient(cx, cy, x1 + ex * t, y1 + ey * t);
    g.addColorStop(0, on);
    g.addColorStop(1, off);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fill();
  }
};

/**
 * NOT NATIVE, speed: a fan is drawn once into an offscreen canvas and then stamped with drawImage, no longer 2 gradients and a gradient fill per triangle
 * per shot per frame (most of a busy battle's frame). The canvas holds the fan at `scale` device pixels per local unit, a power of two at or above what
 * the current transform needs, so a stamp is never scaled up by more than its bilinear step. Additive on transparent, stamped additively: the same sum.
 */
type FanSprite = { img: CanvasImageSource; x: number; y: number; w: number; h: number } | null;
const fanSprites = new Map<string, FanSprite>();
const MAX_SPRITE_PX = 512;
let spriteCanvas: ((w: number, h: number) => HTMLCanvasElement | OffscreenCanvas | null) | null = null;
const newCanvas = (w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null => {
  if (spriteCanvas === null) {
    if (typeof OffscreenCanvas !== "undefined") {
      spriteCanvas = (cw, ch) => new OffscreenCanvas(cw, ch);
    } else if (typeof document !== "undefined") {
      spriteCanvas = (cw, ch) => Object.assign(document.createElement("canvas"), { width: cw, height: ch });
    } else {
      spriteCanvas = () => null;
    }
  }
  return spriteCanvas(w, h);
};
/**
 * Draws fadeFan(cx, cy, ring, c, a) in the current transform, from a cached sprite when one can be made. `key` names the shape (ring, centre, colour, alpha);
 * `px` is the device pixels per local unit of the current transform.
 */
const stampFan = (
  ctx: CanvasRenderingContext2D,
  key: string,
  px: number,
  cx: number,
  cy: number,
  ring: readonly [number, number][],
  c: Rgb,
  a: number,
) => {
  const scale = 2 ** Math.ceil(Math.log2(Math.max(px, 1 / 8)));
  const k = `${key}|${scale}`;
  let s = fanSprites.get(k);
  if (s === undefined) {
    let x0 = cx,
      y0 = cy,
      x1 = cx,
      y1 = cy;
    for (const [x, y] of ring) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    const pad = 2 / scale;
    x0 -= pad;
    y0 -= pad;
    x1 += pad;
    y1 += pad;
    const w = Math.ceil((x1 - x0) * scale),
      h = Math.ceil((y1 - y0) * scale);
    const cv = w > 0 && h > 0 && w <= MAX_SPRITE_PX && h <= MAX_SPRITE_PX ? newCanvas(w, h) : null;
    const g = cv?.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
    if (cv && g) {
      g.globalCompositeOperation = "lighter";
      g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
      fadeFan(g as CanvasRenderingContext2D, cx, cy, ring, c, a);
      s = { img: cv, x: x0, y: y0, w: w / scale, h: h / scale };
    } else {
      s = null;
    }
    fanSprites.set(k, s);
  }
  if (s) {
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
  } else {
    fadeFan(ctx, cx, cy, ring, c, a);
  }
};

// ---- impulse shots (0047df10): two additive fans rotated to the heading, a white core and a glow in the weapon's colour, both fading to nothing at their edge, growing with age ----
/** The core and glow outlines in native units (x across the heading, y along it; +y is taken as forward, which the original leaves open). */
export const impulseShape = (l: Look, age: number) => {
  const mat = l.maxAgeTime !== undefined && l.maxAgeTime > 1 ? l.maxAgeTime : 1,
    f = Math.min(1, age / mat),
    z0 = l.zeroAgeSize ?? 0,
    s = z0 + ((l.maxAgeSize ?? 4) - z0) * f,
    g = (l.glowSizeMult ?? 0) * s,
    er = l.ellipseRad ?? 1,
    ny = l.negativeYMult ?? 1,
    core: [number, number][] = [],
    glow: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const c = Math.cos((i * Math.PI) / 4),
      sn = Math.sin((i * Math.PI) / 4);
    core.push([c * er * s, sn * s * (sn < 0 ? ny : 1)]);
    glow.push([c * (er + g) * s, sn * s * (sn < 0 ? ny + g : g + 1)]);
  }
  return { core, glow };
};
const MIN_SHOT_PX = 1.5; // NOT NATIVE: the glow is at least this big, as a far ship is at least a few pixels
const drawImpulse = (ctx: CanvasRenderingContext2D, pr: ShotsProj, p: BattleProjectile) => {
  const q = pr.at(p.pos);
  if (!pr.onScreen(q.sx, q.sy)) {
    return;
  }
  const l = lookOf(p.weapon);
  if (l?.kind === "IMPULSE" && drawProjectileSprite(ctx, pr, p, q, l)) {
    return;
  }
  const look = l && l.kind === "IMPULSE" ? l : BLASTER;
  // past maxAgeTime the shape stops growing: one sprite for every older age
  const mat = look.maxAgeTime !== undefined && look.maxAgeTime > 1 ? look.maxAgeTime : 1,
    age = Math.min(p.age ?? 0, mat);
  const { core, glow } = impulseShape(look, age);
  let ext = 0;
  for (const [x, y] of glow) {
    ext = Math.max(ext, Math.abs(x), Math.abs(y));
  }
  const k = Math.max(1 / pr.nz, ext > 0 ? MIN_SHOT_PX / ext : 0),
    // local x across the heading, y along it
    fx = Math.cos(p.facing),
    fy = Math.sin(p.facing);
  ctx.setTransform(pr.dpr * -fy * k, pr.dpr * fx * k, pr.dpr * fx * k, pr.dpr * fy * k, pr.dpr * q.sx, pr.dpr * q.sy);
  const color = look.color ?? BLASTER.color!,
    shape = `i|${look.name}|${look.forClass}|${color.join(",")}|${age}`,
    px = pr.dpr * k;
  stampFan(ctx, `${shape}|g`, px, 0, 0, glow, color, 0.8);
  stampFan(ctx, `${shape}|c`, px, 0, 0, core, [255, 255, 255], 0.8);
};

// ---- rockets (00465d30): an additive smoke trail of white hexagons, then the body, a small red-tipped white dart ----
/** The smoke points of a rocket, one per native frame back along its path (the trail keeps one point a tick, NATIVE_FRAMES_PER_TICK frames apart). */
export const smokePoints = (pos: Vec2, trail: readonly Vec2[] = []): Vec2[] => {
  const path = [pos, ...trail],
    out: Vec2[] = [];
  for (let j = 0; j < 10; j++) {
    const seg = Math.floor(j / NATIVE_FRAMES_PER_TICK),
      t = (j % NATIVE_FRAMES_PER_TICK) / NATIVE_FRAMES_PER_TICK;
    if (seg + 1 >= path.length) {
      if (t === 0 && seg < path.length) {
        out.push(path[seg]);
      }
      break;
    }
    const a = path[seg],
      b = path[seg + 1];
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
};
const hexagon = Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3;
  return { x: Math.cos(a), y: Math.sin(a) };
});
const smoke = Array.from({ length: 10 }, (_, j) => ({
  radius: (j / 10) * 7 + 2.5,
  alpha: Math.max(0, 0.8 - (0.7 * j) / 10),
}));
const drawSmoke = (ctx: CanvasRenderingContext2D, pr: ShotsProj, p: BattleProjectile) => {
  const z = Math.min(pr.nz, NATIVE_MAX_ZOOM);
  // At one frame per tick every sample is already a trail point.
  const points = NATIVE_FRAMES_PER_TICK === 1 ? null : smokePoints(p.pos, p.trail);
  const count = points ? points.length : Math.min(smoke.length, 1 + (p.trail?.length ?? 0));
  for (let j = 0; j < count; j++) {
    const pt = points?.[j] ?? (j === 0 ? p.pos : p.trail![j - 1]);
    const q = pr.at(pt);
    if (!pr.onScreen(q.sx, q.sy)) {
      continue;
    }
    const r = smoke[j].radius / z;
    ctx.globalAlpha = smoke[j].alpha;
    ctx.beginPath();
    ctx.moveTo(q.sx + r, q.sy);
    for (let i = 1; i < hexagon.length; i++) {
      ctx.lineTo(q.sx + hexagon[i].x * r, q.sy + hexagon[i].y * r);
    }
    ctx.closePath();
    ctx.fill();
  }
};
const drawRocketBody = (ctx: CanvasRenderingContext2D, pr: ShotsProj, p: BattleProjectile) => {
  const q = pr.at(p.pos);
  if (!pr.onScreen(q.sx, q.sy)) {
    return;
  }
  const look = lookOf(p.weapon);
  if (look?.kind === "ROCKET" && drawProjectileSprite(ctx, pr, p, q, look)) {
    return;
  }
  const fx = Math.cos(p.facing),
    fy = Math.sin(p.facing);
  // local x across, y along the heading (+y forward): the tip at the rocket, the body 8 px behind it
  ctx.setTransform(pr.dpr * -fy, pr.dpr * fx, pr.dpr * fx, pr.dpr * fy, pr.dpr * q.sx, pr.dpr * q.sy);
  const g = ctx.createLinearGradient(0, 0, 0, -3);
  g.addColorStop(0, "rgb(255,0,0)");
  g.addColorStop(1, "rgb(255,255,255)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(1.2, -3);
  ctx.lineTo(0.9, -8);
  ctx.lineTo(-0.9, -8);
  ctx.lineTo(-1.2, -3);
  ctx.closePath();
  ctx.fill();
};

/** Draws the shots in the original's order: impulse shots, rockets, beams (0045abd0). */
export const drawShots = (
  ctx: CanvasRenderingContext2D,
  pr: ShotsProj,
  shots: readonly BattleProjectile[],
): void => {
  loadShots();
  const op = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 1;
  for (const p of shots) {
    if (p.kind === "bolt") {
      drawImpulse(ctx, pr, p);
    }
  }
  ctx.setTransform(pr.dpr, 0, 0, pr.dpr, 0, 0);
  ctx.fillStyle = "#fff";
  for (const p of shots) {
    if (p.kind === "rocket") {
      drawSmoke(ctx, pr, p);
    }
  }
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = 1;
  for (const p of shots) {
    if (p.kind === "rocket") {
      drawRocketBody(ctx, pr, p);
    }
  }
  ctx.globalCompositeOperation = "lighter";
  for (const p of shots) {
    if (p.kind === "beam") {
      drawBeam(ctx, pr, p);
    }
  }
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = 1;
  ctx.setTransform(pr.dpr, 0, 0, pr.dpr, 0, 0);
};

// ---- shared sprite sheets ----
type Sheet = { img: HTMLImageElement; set: SheetInfo };
const sheets = new Map<string, Sheet>();
const sheetOf = (name: string): Sheet | null => {
  let sheet = sheets.get(name);
  if (!sheet) {
    const set = manifest?.sets[name];
    if (!set || typeof Image === "undefined") {
      return null;
    }
    const img = new Image();
    img.onload = spriteLoaded;
    img.src = assetUrl(`/ui/battle/shots/${set.file}`);
    sheet = { img, set };
    sheets.set(name, sheet);
  }
  return sheet.img.complete && sheet.img.naturalWidth > 0 ? sheet : null;
};
const drawFrame = (ctx: CanvasRenderingContext2D, { img, set }: Sheet, frame: number, q: { sx: number; sy: number }, scale = 1) => {
  const w = set.w * scale, h = set.h * scale;
  ctx.drawImage(
    img,
    (frame % set.cols) * set.w,
    Math.floor(frame / set.cols) * set.h,
    set.w,
    set.h,
    Math.round(q.sx - w / 2),
    Math.round(q.sy - h / 2),
    w,
    h,
  );
};

// Keep just the last zoom per weapon. Recheck image readiness until the sheet loads.
const resolutions = new WeakMap<Look, { zoom: number; name: string | undefined }>();
const resolutionOf = (look: Look, nz: number): string | undefined => {
  const cached = resolutions.get(look);
  if (cached?.zoom === nz) {
    return cached.name;
  }
  if (!manifest || !look.imageInfo) {
    return undefined;
  }
  // Pick the nearest available resolution by ratio, as for hull sprites.
  let best: string | undefined;
  let distance = Infinity;
  for (const name of look.imageInfo) {
    const zoom = manifest.sets[name]?.zoom;
    if (zoom) {
      const d = Math.abs(Math.log(zoom / nz));
      if (d < distance) {
        best = name;
        distance = d;
      }
    }
  }
  resolutions.set(look, { zoom: nz, name: best });
  return best;
};

const drawProjectileSprite = (
  ctx: CanvasRenderingContext2D,
  pr: ShotsProj,
  p: BattleProjectile,
  q: { sx: number; sy: number },
  look: Look,
): boolean => {
  const best = resolutionOf(look, pr.nz);
  const sheet = best && sheetOf(best);
  if (!sheet || !sheet.set.zoom) {
    return false;
  }
  const { frames, zoom } = sheet.set;
  // Mode 1 loops with age. Mode 2 covers half a turn (symmetric streaks).
  // Mode 3 and missiles cover a full turn from +y towards +x.
  const turn = look.repeatAnimation === 2 ? Math.PI : 2 * Math.PI;
  const index = look.repeatAnimation === 1 ? (p.age ?? 0) : Math.round(((Math.PI / 2 - p.facing) * frames) / turn);
  const frame = ((index % frames) + frames) % frames;
  ctx.setTransform(pr.dpr, 0, 0, pr.dpr, 0, 0);
  drawFrame(ctx, sheet, frame, q, zoom / Math.min(pr.nz, NATIVE_MAX_ZOOM));
  return true;
};

/** The explosion set of an effect type for an on-screen diameter d = 2 * half / zoom (g_00464180): the first size whose bound is above d, else the type's "above all" size. */
export const explosionSet = (m: Pick<Manifest, "effects" | "sizeBounds" | "sizeAbove">, type: number, d: number): string | null => {
  const bounds = m.sizeBounds[String(type)] ?? [],
    names = m.effects[String(type)] ?? [];
  const i = bounds.findIndex((b) => d < b);
  return names[i < 0 ? (m.sizeAbove[String(type)] ?? names.length - 1) : i] ?? null;
};
const SHIELD: Rgb = [127, 142, 206];
/** Ship explosions still showing their ship: the dying hull is drawn under its explosion while the counter is below its frame count less 4 (0047a150). */
export const dyingShips = (effects: readonly BattleEffect[] = []): Set<number> => {
  const out = new Set<number>();
  for (const e of effects) {
    if (e.kind === 4 && e.shipId !== undefined && e.age < 25 - 4) {
      out.add(e.shipId);
    }
  }
  return out;
};
/**
 * The outline of a shield flash (0047a580) in screen pixels before its turn: 32 ring points, rx = R / zoom, ry = rx / 2; the far half (angle >= pi) is a half ellipse
 * out to -ry, the near half a shallow curve y = -sin^2 / 4 * ry; the fan's centre is at (0, -0.75 ry). Local -y points away from the ship.
 */
export const flashShape = (rx: number, ry: number) => {
  const ring: [number, number][] = [];
  for (let i = 0; i < 32; i++) {
    const t = (i * 2 * Math.PI) / 32,
      sn = Math.sin(t);
    ring.push([Math.cos(t) * rx, t >= Math.PI ? sn * ry : -0.25 * sn * sn * ry]);
  }
  return { cx: 0, cy: -0.75 * ry, ring };
};
/** A shield flash: additive (al_set_blender(ADD, ALPHA, ONE) in 0047a470), (127,142,206) at alpha `a` in the middle fading to 0 at the rim, at the hit point, facing away from the ship's centre. */
const drawFlash = (ctx: CanvasRenderingContext2D, pr: ShotsProj, e: BattleEffect, q: { sx: number; sy: number }, a: number, minFlash: number) => {
  // R from the ship's half width: twice it for a small craft, 150/400 of it for a big ship
  const h = e.half,
    rx = Math.max(minFlash, ((e.typeNo ?? 0) < 4 ? 2 * h : (h * 150) / 400) / pr.nz),
    // the shape scales with rx: the unit shape (rx = 1) in a transform scaled by rx, so one sprite serves every size
    { cx, cy, ring } = flashShape(1, 0.5);
  // (c, s) = the unit vector from the hit point to the ship's centre, as (y, x) (004531b0); (0, 1) when they coincide
  const o = e.center ? pr.at(e.center) : q,
    dx = o.sx - q.sx,
    dy = o.sy - q.sy,
    d = Math.hypot(dx, dy),
    c = d > 1e-6 ? dy / d : 0,
    s = d > 1e-6 ? dx / d : 1;
  // x' = -c x + s y, y' = s x + c y (0047a580)
  const k = pr.dpr * rx;
  ctx.setTransform(-k * c, k * s, k * s, k * c, pr.dpr * q.sx, pr.dpr * q.sy);
  const op = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = "lighter";
  stampFan(ctx, `f|${a}`, k, cx, cy, ring, SHIELD, a);
  ctx.globalCompositeOperation = op;
};
export const drawEffects = (
  ctx: CanvasRenderingContext2D,
  pr: ShotsProj,
  effects: readonly BattleEffect[] = [],
  minFlash = 3,
): void => {
  loadShots();
  ctx.setTransform(pr.dpr, 0, 0, pr.dpr, 0, 0);
  ctx.globalAlpha = 1;
  for (const e of effects) {
    const q = pr.at(e.pos);
    if (!pr.onScreen(q.sx, q.sy)) {
      continue;
    }
    const kind = manifest?.kinds.find((k) => k.kind === e.kind);
    // Shield sprites stop at 20 px. Larger hits use the largest sheet.
    const diameter = (2 * e.half) / pr.nz;
    const size = e.kind === 2 ? Math.min(20, diameter) : diameter;
    const name = manifest && kind ? explosionSet(manifest, kind.type, size) : null;
    const sheet = name ? sheetOf(name) : null;
    const frame = e.age - 1;
    if (sheet && frame >= 0 && frame < sheet.set.frames) {
      drawFrame(ctx, sheet, frame, q);
    } else if (e.kind === 2) {
      const a = Math.round(207 - (e.age / 16) * 765 * 0.25) / 255;
      if (a > 0) {
        drawFlash(ctx, pr, e, q, a, minFlash);
        ctx.setTransform(pr.dpr, 0, 0, pr.dpr, 0, 0);
      }
    }
  }
};
