import { HOME, project, unproject, zoomAround, ZMIN, type Cam } from "./camera";
import { nativeWidthOf, radiusOf, type Sprite } from "../../lib/hullSprites";
import { radiusOf as simRadiusOf } from "../../engine/battle/sim";
import type { BattleCommand, BattleShip, BattleView, ShipId, Vec2 } from "../../engine/battle/types";
import { drawEffects, drawShots, dyingShips, type ShotsProj } from "./shots";

// The battle playfield, split from the React screen so the projection, picking and order logic are testable without a canvas.
// It uses the star map's camera (camera.ts: the same pan, wheel zoom and limits; yaw and pitch stay 0 for now, no rotation UI) and its general projection,
// so rotation and perspective can come later without touching the callers: a position is (x, y, z) with z optional (default 0, the sim is flat),
// everything goes world -> screen through `toScreen` and back through `toWorld`, ships are billboards (drawn in screen space, facing the viewer, never rotated by the camera).
// Drawing touches only what is inside the viewport and batches by side into a few paths (no per-ship allocation), so thousands of ships stay cheap.

const MAX_HULL = 50;

const zOf = (p: Vec2) => p.z ?? 0;

/** Camera + viewport + the pixels-per-world-unit at zoom 1 (the arena fits the viewport at zoom 1). */
export type Proj = {
  cam: Cam;
  w: number;
  h: number;
  base: number;
  scale: number;
};
/** The whole arena centred; `zoom` > 1 starts closer (the Battle settings' default zoom). */
export const homeCam = (arena: BattleView["arena"], zoom = 1): Cam => ({
  ...HOME,
  zoom: Math.max(ZMIN, zoom),
  cx: arena.width / 2,
  cy: arena.height / 2,
});
export const projection = (cam: Cam, w: number, h: number, arena: BattleView["arena"]): Proj => {
  const base = Math.max(1e-6, Math.min(w / arena.width, h / arena.height) * 0.95);
  return { cam, w, h, base, scale: base * cam.zoom };
};
/** World point -> canvas pixel and depth (positive = towards the viewer). */
export const toScreen = (pr: Proj, x: number, y: number, z = 0) => {
  const p = project(pr.cam, pr.scale, x, y, z);
  return { sx: pr.w / 2 + p.sx, sy: pr.h / 2 + p.sy, depth: p.depth };
};
/** Canvas pixel -> the world point on the z = 0 plane (null when the plane is edge-on). */
export const toWorld = (pr: Proj, sx: number, sy: number): Vec2 | null =>
  unproject(pr.cam, pr.scale, sx - pr.w / 2, sy - pr.h / 2);
/** Zoom by a factor around a canvas point (the star map's wheel behaviour). */
export const zoomCam = (pr: Proj, factor: number, mx: number, my: number, zmax?: number): Cam =>
  zoomAround(pr.cam, pr.base, pr.w, pr.h, factor, mx, my, zmax);

// Zoom steps as in the ship designer: S = device pixels per picture pixel of a fighter's finest frame (64 px: a 32-wide fighter at native zoom 0.5).
// Zooming in goes through whole S up to 8 (S = 1 is the fighter at its native size, crisp); zooming out through 1/2, 1/3, ... (whole divisions) down to ZMIN.
const FIGHTER_PX = 64;
export const SPRITE_S_MAX = 8;
/** S of a projection: the fighter's drawn width (2 x its radius at the battle's field scale) in device pixels over its finest frame. */
export const spriteScale = (pr: Proj, fieldScale: number, dpr: number): number =>
  (2 * simRadiusOf(0, fieldScale) * pr.scale * dpr) / FIGHTER_PX;
/** The next S of the ladder from `s` in `dir` (whole numbers up to SPRITE_S_MAX, 1 / whole number below 1). */
export const nextSpriteScale = (s: number, dir: 1 | -1): number => {
  const e = 1e-6;
  if (dir > 0) {
    if (s >= 1 - e) {
      return Math.max(s, Math.min(SPRITE_S_MAX, Math.floor(s + e) + 1));
    }
    const n = Math.ceil(1 / s - e) - 1;
    return n <= 1 ? 1 : 1 / n;
  }
  if (s > 1 + e) {
    return Math.ceil(s - e) - 1;
  }
  return 1 / (Math.floor(1 / s + e) + 1);
};
/** One zoom step in `dir` around a canvas point: onto the next S of the ladder, no closer than S = SPRITE_S_MAX and no farther than ZMIN. */
export const stepCam = (pr: Proj, fieldScale: number, dpr: number, dir: 1 | -1, mx: number, my: number): Cam => {
  const s = spriteScale(pr, fieldScale, dpr),
    zmax = Math.max(pr.cam.zoom, (pr.cam.zoom * SPRITE_S_MAX) / s);
  return zoomCam(pr, nextSpriteScale(s, dir) / s, mx, my, zmax);
};

/** The ship under a canvas pixel: the nearest hull centre within its drawn radius (at least 6 px so tiny far ships can be hit); ties go to the one nearer the viewer. Destroyed ships cannot be picked. */
export const shipAt = (view: BattleView, pr: Proj, sx: number, sy: number): BattleShip | null => {
  let best: BattleShip | null = null,
    bestD = Infinity,
    bestDepth = -Infinity;
  for (const s of view.ships) {
    if (s.action === "destroyed" || s.docked) {
      continue;
    }
    const q = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
    const dx = q.sx - sx;
    const reach = Math.max(radiusOf(s) * pr.scale, 6);
    if (dx > reach || dx < -reach) {
      continue;
    }
    const d = Math.hypot(dx, q.sy - sy);
    if (d <= reach && (d < bestD - 0.5 || (Math.abs(d - bestD) <= 0.5 && q.depth > bestDepth))) {
      best = s;
      bestD = d;
      bestDepth = q.depth;
    }
  }
  return best;
};

/** The player's ships whose centre lies in a canvas rectangle (the left-drag box, as on the star map). */
export const shipsInBox = (view: BattleView, pr: Proj, x0: number, y0: number, x1: number, y1: number): ShipId[] => {
  const out: ShipId[] = [];
  const lx = Math.min(x0, x1),
    hx = Math.max(x0, x1),
    ly = Math.min(y0, y1),
    hy = Math.max(y0, y1);
  for (const s of view.ships) {
    if (s.side !== "player" || s.action === "destroyed" || s.docked) {
      continue;
    }
    const q = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
    if (q.sx >= lx && q.sx <= hx && q.sy >= ly && q.sy <= hy) {
      out.push(s.id);
    }
  }
  return out;
};

/** What a click on a ship does: own ship = select (shift adds), enemy with a selection = attack it. */
export const orderForShip = (view: BattleView, s: BattleShip, shift: boolean): BattleCommand | null => {
  if (s.action === "destroyed" || s.docked) {
    return null;
  }
  if (s.side === "player") {
    return {
      type: "select",
      ships: shift ? [...new Set([...view.selected, s.id])] : [s.id],
    };
  }
  return view.selected.length ? { type: "attack", ships: view.selected, target: s.id } : null;
};

/** What a plain click at a canvas pixel does: a ship under it as above, else a move of the selection to the world point. */
export const orderForClick = (
  view: BattleView,
  pr: Proj,
  sx: number,
  sy: number,
  shift: boolean,
): BattleCommand | null => {
  const s = shipAt(view, pr, sx, sy);
  if (s) {
    return orderForShip(view, s, shift);
  }
  const to = toWorld(pr, sx, sy);
  return to && view.selected.length ? { type: "move", ships: view.selected, to } : null;
};

/** "Move" and "Attack" of the command panel arm the next click (native 8 / 9): the click then gives exactly that order, wherever it lands. */
export type Armed = "move" | "attack" | "escort" | "add" | null;
export const orderForArmedClick = (
  view: BattleView,
  pr: Proj,
  sx: number,
  sy: number,
  mode: Exclude<Armed, null>,
): BattleCommand | null => {
  if (mode === "add") {
    const s = shipAt(view, pr, sx, sy);
    return s && s.side === "player" && !view.selected.includes(s.id)
      ? { type: "select", ships: [...view.selected, s.id] }
      : null;
  }
  if (!view.selected.length) {
    return null;
  }
  if (mode === "attack") {
    const s = shipAt(view, pr, sx, sy);
    return s && s.side === "enemy" ? { type: "attack", ships: view.selected, target: s.id } : null;
  }
  if (mode === "escort") {
    const s = shipAt(view, pr, sx, sy);
    return s && s.side === "player" && !view.selected.includes(s.id)
      ? { type: "escort", ships: view.selected, target: s.id }
      : null;
  }
  const to = toWorld(pr, sx, sy);
  return to ? { type: "move", ships: view.selected, to } : null;
};

/** Fleet strength: for now the sum of the ships' hit points (stack counts); one function so the formula can be replaced later. Docked fighters count. */
export const strength = (ships: readonly BattleShip[]): number =>
  ships.reduce((sum, s) => sum + (s.action === "destroyed" ? 0 : s.hp), 0);
/** The HUD bars: own (blue), enemy (red), selected (yellow), each as a fraction of one common maximum, the larger side's total at the start (sum of maxHp), so they compare. */
export const strengthBars = (view: BattleView) => {
  const own = view.ships.filter((s) => s.side === "player"),
    enemy = view.ships.filter((s) => s.side === "enemy");
  const max = Math.max(
    1,
    own.reduce((n, s) => n + s.maxHp, 0),
    enemy.reduce((n, s) => n + s.maxHp, 0),
  );
  const sel = new Set(view.selected),
    f = (v: number) => Math.max(0, Math.min(1, v / max));
  return {
    own: f(strength(own)),
    enemy: f(strength(enemy)),
    selected: f(strength(own.filter((s) => sel.has(s.id)))),
  };
};

const COLORS = {
  player: { fill: "#3a8a5a", stroke: "#9fe8b8" },
  enemy: { fill: "#8a3a30", stroke: "#f0a090" },
} as const;
const SIDES = ["player", "enemy"] as const;
export type SelBox = { x0: number; y0: number; x1: number; y1: number } | null;

// The fallback for a ship whose picture has not loaded: a plain team-colour dot (never an arrow shaped like a heading).
const hull = (ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number) => {
  ctx.moveTo(sx + r, sy);
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
};

/** Which of `count` heading frames shows a ship heading `facing` (native 0044f790: frame 0 faces +y, a quarter turn is count / 4 frames, going through +x first). */
export const frameFor = (facing: number, count: number): number => {
  const dx = Math.cos(facing),
    dy = Math.sin(facing),
    a = Math.acos(Math.max(-1, Math.min(1, dy))),
    half = count / 2;
  return Math.trunc(dx >= 0 ? (a * half) / Math.PI + 1 : count - (a * half) / Math.PI) % count;
};

// An isometric frame, drawn as is (no rotation) and scaled so the ship is 2 * radius field units across, whatever zoom column the sheet is from; the frame keeps its aspect.
const drawSprite = (
  ctx: CanvasRenderingContext2D,
  sp: Sprite,
  sx: number,
  sy: number,
  width: number,
  facing: number,
  dpr: number,
) => {
  const f = frameFor(facing, sp.frames),
    w = width,
    h = (width * sp.h) / sp.w,
    k = (w * dpr) / sp.w;
  ctx.imageSmoothingEnabled = !(k >= 1 - 1e-3 && Math.abs(k - Math.round(k)) < 1e-3); // a whole number of device pixels per picture pixel: crisp, as the ship designer
  ctx.drawImage(sp.img, (f % sp.cols) * sp.w, Math.floor(f / sp.cols) * sp.h, sp.w, sp.h, sx - w / 2, sy - h / 2, w, h);
};
const art: {
  sp: Sprite;
  sx: number;
  sy: number;
  width: number;
  facing: number;
}[] = []; // reused every frame
const MIN_R = 3; // every ship is drawn, even the smallest at the farthest zoom: never less than a 6 px picture or polygon

/** Draws one frame (CSS pixels w x h, backing store scaled by dpr). Returns the number of ships drawn (inside the viewport). */
export type DrawOpts = {
  projectiles?: boolean;
  orders?: boolean;
  sprite?: (s: BattleShip, nz: number) => Sprite | null; // nz: native units per device pixel of the drawn ship (hullSprites setFor)
}; // projectiles and orders default on; a sprite provider draws hull art
export const drawField = (
  ctx: CanvasRenderingContext2D,
  view: BattleView,
  pr: Proj,
  dpr: number,
  box: SelBox = null,
  opts: DrawOpts = {},
): number => {
  const { w, h, scale: k } = pr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h); // the star sky of the stage shows through
  // the arena outline (its four corners go through the projection too)
  const c00 = toScreen(pr, 0, 0),
    c10 = toScreen(pr, view.arena.width, 0),
    c11 = toScreen(pr, view.arena.width, view.arena.height),
    c01 = toScreen(pr, 0, view.arena.height);
  ctx.strokeStyle = "#1c2a40";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(c00.sx, c00.sy);
  ctx.lineTo(c10.sx, c10.sy);
  ctx.lineTo(c11.sx, c11.sy);
  ctx.lineTo(c01.sx, c01.sy);
  ctx.closePath();
  ctx.stroke();
  const m = MAX_HULL * k + 4;
  const onScreen = (sx: number, sy: number) => sx >= -m && sx <= w + m && sy >= -m && sy <= h + m;
  const sel = new Set<ShipId>(view.selected);
  if (view.selected.length && opts.orders !== false) {
    const byId = new Map(view.ships.map((s) => [s.id, s]));
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = "#d8c068";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const id of view.selected) {
      const s = byId.get(id);
      if (s?.destination) {
        const a = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos)),
          b = toScreen(pr, s.destination.x, s.destination.y, zOf(s.destination));
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const dying = dyingShips(view.effects);
  let drawn = 0;
  let deep = false; // any ship off the z = 0 plane: draw far to near, one by one (the flat case below batches by side)
  for (const s of view.ships) {
    if (zOf(s.pos) !== 0) {
      deep = true;
      break;
    }
  }
  if (deep) {
    const vis: { s: BattleShip; sx: number; sy: number; depth: number }[] = [];
    for (const s of view.ships) {
      if (s.docked) {
        continue;
      }
      const q = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
      if (onScreen(q.sx, q.sy)) {
        vis.push({ s, sx: q.sx, sy: q.sy, depth: q.depth });
      }
    }
    vis.sort((a, b) => a.depth - b.depth);
    for (const v of vis) {
      const c = COLORS[v.s.side];
      ctx.globalAlpha = v.s.action === "destroyed" && !dying.has(v.s.id) ? 0.25 : 1;
      ctx.fillStyle = c.fill;
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 1.5;
      const r = Math.max(radiusOf(v.s) * k, MIN_R),
        sp = opts.sprite ? opts.sprite(v.s, nativeWidthOf(v.s) / (Math.max(2 * r, 2) * dpr)) : null;
      if (sp) {
        drawSprite(ctx, sp, v.sx, v.sy, Math.max(2 * r, 2), v.s.facing, dpr);
        drawn++;
        continue;
      }
      if (v.s.action === "destroyed") {
        continue; // a fallen ship without a picture leaves no circle behind
      }
      ctx.beginPath();
      hull(ctx, v.sx, v.sy, r);
      ctx.fill();
      ctx.stroke();
      drawn++;
    }
  } else {
    for (const alive of [false, true]) {
      for (const side of SIDES) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = COLORS[side].fill;
        ctx.strokeStyle = COLORS[side].stroke;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        art.length = 0;
        for (const s of view.ships) {
          if (s.side !== side || s.docked || (s.action !== "destroyed") !== alive) {
            continue;
          }
          const q = toScreen(pr, s.pos.x, s.pos.y);
          if (!onScreen(q.sx, q.sy)) {
            continue;
          }
          const r = Math.max(radiusOf(s) * k, MIN_R),
            sp = (alive || dying.has(s.id)) && opts.sprite ? opts.sprite(s, nativeWidthOf(s) / (Math.max(2 * r, 2) * dpr)) : null;
          if (!alive) {
            // a fallen ship leaves no circle behind; its picture stays under its explosion for a moment (0047a150)
            if (sp) {
              art.push({ sp, sx: q.sx, sy: q.sy, width: Math.max(2 * r, 2), facing: s.facing });
            }
            continue;
          }
          drawn++;
          if (sp) {
            art.push({
              sp,
              sx: q.sx,
              sy: q.sy,
              width: Math.max(2 * r, 2),
              facing: s.facing,
            });
            continue;
          }
          hull(ctx, q.sx, q.sy, r);
        }
        ctx.fill();
        ctx.stroke();
        if (art.length) {
          for (const a of art) {
            drawSprite(ctx, a.sp, a.sx, a.sy, a.width, a.facing, dpr);
          }
        }
      }
    }
  }
  ctx.globalAlpha = 1;
  // shots, then explosions and shield flashes, over the ships (0045abd0); native zoom = native units per pixel
  const shotsProj: ShotsProj = {
    at: (p) => toScreen(pr, p.x, p.y, zOf(p)),
    dpr,
    nz: 1 / Math.max(1e-9, (view.fieldScale ?? 1 / 16) * k),
    onScreen,
  };
  if (opts.projectiles !== false) {
    drawShots(ctx, shotsProj, view.projectiles);
  }
  drawEffects(ctx, shotsProj, view.effects, MIN_R);
  // The selection marker is the star map's (mapCanvas.ts brackets): white 1 px corner brackets with 5 px arms, 2 px outside the mark.
  if (sel.size) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const s of view.ships) {
      if (!sel.has(s.id) || s.docked) {
        continue;
      }
      const q = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
      if (!onScreen(q.sx, q.sy)) {
        continue;
      }
      const hw = Math.max(radiusOf(s) * k, 2) * 1 + 2,
        hh = Math.max(radiusOf(s) * k * 0.75, 2) + 2; // the sprite is 2 * radius wide, 0.75 as tall
      const x0 = Math.round(q.sx - hw) + 0.5,
        x1 = Math.round(q.sx + hw) + 0.5,
        y0 = Math.round(q.sy - hh) + 0.5,
        y1 = Math.round(q.sy + hh) + 0.5,
        c = 5;
      ctx.moveTo(x0, y0 + c);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0 + c, y0);
      ctx.moveTo(x1 - c, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(x1, y0 + c);
      ctx.moveTo(x0, y1 - c);
      ctx.lineTo(x0, y1);
      ctx.lineTo(x0 + c, y1);
      ctx.moveTo(x1 - c, y1);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1, y1 - c);
    }
    ctx.stroke();
  }
  if (box) {
    ctx.strokeStyle = "#d8c068";
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.min(box.x0, box.x1),
      Math.min(box.y0, box.y1),
      Math.abs(box.x1 - box.x0),
      Math.abs(box.y1 - box.y0),
    );
  }
  return drawn;
};

// ---- minimap: the whole arena in a small canvas, ships as dots by side, the viewport as a rectangle; a click or drag recentres the camera ----
export const minimapScale = (arena: BattleView["arena"], w: number, h: number) =>
  Math.min(w / arena.width, h / arena.height);
/** A minimap pixel -> the arena point. */
export const minimapToWorld = (arena: BattleView["arena"], w: number, h: number, mx: number, my: number): Vec2 => {
  const k = minimapScale(arena, w, h);
  return {
    x: (mx - (w - arena.width * k) / 2) / k,
    y: (my - (h - arena.height * k) / 2) / k,
  };
};
export const drawMinimap = (
  ctx: CanvasRenderingContext2D,
  view: BattleView,
  pr: Proj,
  w: number,
  h: number,
  dpr: number,
) => {
  const k = minimapScale(view.arena, w, h),
    ox = (w - view.arena.width * k) / 2,
    oy = (h - view.arena.height * k) / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "rgba(4, 8, 15, 0.85)";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#1c2a40";
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, oy + 0.5, view.arena.width * k - 1, view.arena.height * k - 1);
  for (const side of SIDES) {
    ctx.fillStyle = COLORS[side].stroke;
    ctx.beginPath();
    for (const s of view.ships) {
      if (s.side === side && s.action !== "destroyed" && !s.docked) {
        ctx.rect(ox + s.pos.x * k - 1, oy + s.pos.y * k - 1, 2, 2);
      }
    }
    ctx.fill();
  }
  // the viewport: the four canvas corners back through the projection
  ctx.strokeStyle = "#d8c068";
  ctx.lineWidth = 1;
  ctx.beginPath();
  let first = true;
  for (const [cx, cy] of [
    [0, 0],
    [pr.w, 0],
    [pr.w, pr.h],
    [0, pr.h],
  ]) {
    const p = toWorld(pr, cx, cy);
    if (!p) {
      continue;
    }
    const x = ox + p.x * k,
      y = oy + p.y * k;
    if (first) {
      ctx.moveTo(x, y);
      first = false;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
  ctx.stroke();
};
