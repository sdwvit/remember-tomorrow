import { HOME, project, unproject, zoomAround, ZMIN, type Cam } from "./camera";
import { nativeWidthOf, radiusOf, type Sprite } from "./hullSprites";
import { FIRST_LARGE_TYPE, radiusOf as simRadiusOf } from "../../game/engine/battle/sim";
import { createRangeGrid } from "../../game/engine/battle/field";
import { delta } from "../../game/engine/battle/ship";
import type { BattleCommand, BattleShip, BattleView, ShipId, Vec2 } from "../../game/engine/battle/types";
import { drawEffects, drawShots, dyingShips, type ShotsProj } from "./shots";

// The battle playfield, split from the React screen so the projection, picking and order logic are testable without a canvas.
// It uses the star map's camera (camera.ts: the same pan, wheel zoom and limits; yaw and pitch stay 0 for now, no rotation UI) and its general projection,
// so rotation and perspective can come later without touching the callers: a position is (x, y, z) with z optional (default 0, the sim is flat),
// everything goes world -> screen through `toScreen` and back through `toWorld`, ships are billboards (drawn in screen space, facing the viewer, never rotated by the camera).
// Drawing touches only what is inside the viewport and batches by side into a few paths (no per-ship allocation), so thousands of ships stay cheap.

/** Share scanner contacts across the fleet. Keep the full roster for the strength bars. */
export const radarView = (view: BattleView) => {
  const { width, height } = view.arena;
  const scanners = createRangeGrid<BattleShip>(view.arena);
  let maxRange = 0;
  for (const s of view.ships) {
    if (s.side === "player" && !s.docked && !s.retreated && s.action !== "destroyed" && s.scannerRange) {
      scanners.add(s.pos, s);
      maxRange = Math.max(maxRange, s.scannerRange);
    }
  }
  const hidden = new Set<ShipId>();
  const ships = view.ships.filter((s) => {
    if (s.side === "player" || (s.typeNo ?? FIRST_LARGE_TYPE) >= FIRST_LARGE_TYPE) {
      return true;
    }
    const detected = scanners.some(s.pos, maxRange, (scanner) => {
      const dx = Math.abs(scanner.pos.x - s.pos.x);
      const dy = Math.abs(scanner.pos.y - s.pos.y);
      return Math.min(dx, width - dx) ** 2 + Math.min(dy, height - dy) ** 2 <= scanner.scannerRange! ** 2;
    });
    if (detected) {
      return true;
    }
    hidden.add(s.id);
    return false;
  });
  return { ...view, ships, selected: view.selected.filter((id) => !hidden.has(id)), roster: view.ships };
};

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
/** The field wraps, so panning never ends: the camera centre is taken back into the arena (the same picture, one arena over). */
const wrapIn = (v: number, size: number) => v - size * Math.floor(v / size);
export const projection = (cam: Cam, w: number, h: number, arena: BattleView["arena"]): Proj => {
  const base = Math.max(1e-6, Math.min(w / arena.width, h / arena.height) * 0.95);
  const c = { ...cam, cx: wrapIn(cam.cx, arena.width), cy: wrapIn(cam.cy, arena.height) };
  return { cam: c, w, h, base, scale: base * cam.zoom };
};
/** World point -> canvas pixel and depth (positive = towards the viewer). */
export const toScreen = (pr: Proj, x: number, y: number, z = 0) => {
  const p = project(pr.cam, pr.scale, x, y, z);
  return { sx: pr.w / 2 + p.sx, sy: pr.h / 2 + p.sy, depth: p.depth };
};
/** The field wraps at its edges (ship.ts wrapPos): one copy of the arena shifted by (ox, oy) world units, and that shift on the screen (the projection is linear). */
export type Copy = { ox: number; oy: number; dsx: number; dsy: number };
/** World units around the visible part within which a copy still counts (a ship's hull, a beam reaching past the edge). */
const COPY_MARGIN = 120;
/** At most this many copies a side (a far zoom-out shows the field tiled). */
const COPY_MAX = 4;
/** The copies of the wrapping arena that show in the viewport (just the arena itself when the plane is edge-on). */
export const arenaCopies = (pr: Proj, arena: BattleView["arena"]): Copy[] => {
  const corners = [toWorld(pr, 0, 0), toWorld(pr, pr.w, 0), toWorld(pr, 0, pr.h), toWorld(pr, pr.w, pr.h)];
  if (corners.some((c) => c === null)) {
    return [{ ox: 0, oy: 0, dsx: 0, dsy: 0 }];
  }
  const xs = corners.map((c) => c!.x),
    ys = corners.map((c) => c!.y);
  const range = (lo: number, hi: number, size: number): number[] => {
    const a = Math.max(-COPY_MAX, Math.floor((lo - COPY_MARGIN) / size)),
      b = Math.min(COPY_MAX, Math.floor((hi + COPY_MARGIN) / size));
    const out: number[] = [];
    for (let k = a; k <= b; k++) {
      out.push(k * size);
    }
    return out.length ? out : [0];
  };
  const o = toScreen(pr, 0, 0),
    out: Copy[] = [];
  for (const oy of range(Math.min(...ys), Math.max(...ys), arena.height)) {
    for (const ox of range(Math.min(...xs), Math.max(...xs), arena.width)) {
      const q = toScreen(pr, ox, oy);
      out.push({ ox, oy, dsx: q.sx - o.sx, dsy: q.sy - o.sy });
    }
  }
  return out;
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

/** The closest zoom of a projection: the one where S reaches SPRITE_S_MAX (never below the current zoom, so a closer start is kept). */
export const zoomLimit = (pr: Proj, fieldScale: number, dpr: number): number =>
  Math.max(pr.cam.zoom, (pr.cam.zoom * SPRITE_S_MAX) / Math.max(1e-9, spriteScale(pr, fieldScale, dpr)));
/** Any zoom factor (a pinch, a trackpad pinch, the zoom slider) around a canvas point, kept within ZMIN..zoomLimit. */
export const scaleCam = (pr: Proj, fieldScale: number, dpr: number, factor: number, mx: number, my: number): Cam =>
  zoomCam(pr, factor, mx, my, zoomLimit(pr, fieldScale, dpr));

/** The ship under a canvas pixel: the nearest hull centre within its drawn radius (at least 6 px so tiny far ships can be hit); ties go to the one nearer the viewer. Destroyed ships cannot be picked. */
export const shipAt = (view: BattleView, pr: Proj, sx: number, sy: number): BattleShip | null => {
  let best: BattleShip | null = null,
    bestD = Infinity,
    bestDepth = -Infinity;
  const copies = arenaCopies(pr, view.arena);
  for (const s of view.ships) {
    if (s.action === "destroyed" || (s.docked || s.retreated)) {
      continue;
    }
    const q = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
    const reach = Math.max(radiusOf(s) * pr.scale, 6);
    for (const c of copies) {
      const dx = q.sx + c.dsx - sx;
      if (dx > reach || dx < -reach) {
        continue;
      }
      const d = Math.hypot(dx, q.sy + c.dsy - sy);
      if (d <= reach && (d < bestD - 0.5 || (Math.abs(d - bestD) <= 0.5 && q.depth > bestDepth))) {
        best = s;
        bestD = d;
        bestDepth = q.depth;
      }
    }
  }
  return best;
};

/** The ships whose centre lies in a canvas rectangle (the left-drag box, as on the star map): the player's ships when there are any, else the enemy's. */
export const shipsInBox = (view: BattleView, pr: Proj, x0: number, y0: number, x1: number, y1: number): ShipId[] => {
  const out: BattleShip[] = [];
  const lx = Math.min(x0, x1),
    hx = Math.max(x0, x1),
    ly = Math.min(y0, y1),
    hy = Math.max(y0, y1);
  const copies = arenaCopies(pr, view.arena);
  for (const s of view.ships) {
    if (s.action === "destroyed" || (s.docked || s.retreated)) {
      continue;
    }
    const q = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
    if (copies.some((c) => q.sx + c.dsx >= lx && q.sx + c.dsx <= hx && q.sy + c.dsy >= ly && q.sy + c.dsy <= hy)) {
      out.push(s);
    }
  }
  const own = out.filter((s) => s.side === "player");
  return (own.length ? own : out).map((s) => s.id);
};

/** The player's ships in the selection: the ones orders go to (a selection of enemy ships only shows them). */
export const ownSelected = (view: BattleView): ShipId[] => {
  const sel = new Set(view.selected);
  return view.ships.filter((s) => s.side === "player" && sel.has(s.id)).map((s) => s.id);
};

/** Left-click selects a ship on either side. Shift toggles its selection. */
export const orderForShip = (view: BattleView, s: BattleShip, shift: boolean): BattleCommand | null => {
  if (s.action === "destroyed" || (s.docked || s.retreated)) {
    return null;
  }
  if (shift && view.selected.includes(s.id)) {
    return { type: "select", ships: view.selected.filter((id) => id !== s.id) };
  }
  return { type: "select", ships: shift ? [...view.selected, s.id] : [s.id] };
};

/** What a plain click at a canvas pixel does: a ship under it as above; empty space clears the selection (shift keeps it; moves are right clicks). */
export const orderForClick = (
  view: BattleView,
  pr: Proj,
  sx: number,
  sy: number,
  shift: boolean,
  s = shipAt(view, pr, sx, sy),
): BattleCommand | null => {
  if (s) {
    return orderForShip(view, s, shift);
  }
  return view.selected.length && !shift ? { type: "select", ships: [] } : null;
};

/** Anchor each move at the visible ship copy nearest the viewport centre. Offscreen ships use the shortest route. */
const moveOrigins = (view: BattleView, pr: Proj, own: ShipId[]) => {
  const selected = new Set(own);
  const copies = arenaCopies(pr, view.arena);
  const origins: Partial<Record<ShipId, Vec2>> = {};
  for (const { id, pos } of view.ships) {
    if (!selected.has(id)) {
      continue;
    }
    const p = toScreen(pr, pos.x, pos.y, zOf(pos));
    let best = Infinity;
    for (const c of copies) {
      const x = p.sx + c.dsx, y = p.sy + c.dsy;
      const distance = Math.hypot(x - pr.w / 2, y - pr.h / 2);
      if (distance < best && x >= 0 && x <= pr.w && y >= 0 && y <= pr.h) {
        origins[id] = { x: pos.x + c.ox, y: pos.y + c.oy };
        best = distance;
      }
    }
  }
  return origins;
};

/** Right-click queues an attack on an enemy or a move to empty space for selected friendly ships
 * (they do it first, then resume what they were doing). Any other ship: nothing. */
export const rightClick = (
  view: BattleView,
  pr: Proj,
  sx: number,
  sy: number,
  s = shipAt(view, pr, sx, sy),
): BattleCommand | null => {
  const own = ownSelected(view);
  if (!own.length) {
    return null;
  }
  if (s) {
    return s.side === "enemy" ? { type: "attack", ships: own, target: s.id, push: true } : null;
  }
  const to = toWorld(pr, sx, sy);
  return to ? { type: "move", ships: own, to, origins: moveOrigins(view, pr, own), push: true } : null;
};

/** "Move" and "Attack" of the command panel arm the next click (native 8 / 9): the click then gives exactly that order, wherever it lands. */
export type Armed = "move" | "attack" | "escort" | "add" | null;
export const orderForArmedClick = (
  view: BattleView,
  pr: Proj,
  sx: number,
  sy: number,
  mode: Exclude<Armed, null>,
  s = shipAt(view, pr, sx, sy),
): BattleCommand | null => {
  if (mode === "add") {
    return s && s.side === "player" && !view.selected.includes(s.id)
      ? { type: "select", ships: [...view.selected, s.id] }
      : null;
  }
  const own = ownSelected(view);
  if (!own.length) {
    return null;
  }
  if (mode === "attack") {
    return s && s.side === "enemy" ? { type: "attack", ships: own, target: s.id } : null;
  }
  if (mode === "escort") {
    return s && s.side === "player" && !own.includes(s.id) ? { type: "escort", ships: own, target: s.id } : null;
  }
  const to = toWorld(pr, sx, sy);
  return to ? { type: "move", ships: own, to, origins: moveOrigins(view, pr, own) } : null;
};

/** Fleet strength: for now the sum of the ships' hit points (stack counts); one function so the formula can be replaced later. Docked fighters count. */
/** A side's fighting strength: the hp of its ships still in the fight (a destroyed or retreated ship adds nothing, so a retreat shrinks its owner's bar). */
export const strength = (ships: readonly BattleShip[]): number =>
  ships.reduce((sum, s) => sum + (s.action === "destroyed" || s.retreated ? 0 : s.hp), 0);
/** The HUD bars: own (blue) and enemy (red), each with the selected ships of that side as a highlight (ownSel light blue, enemySel yellow), each as a fraction of one common maximum, the larger side's total at the start (sum of maxHp), so they compare. */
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
    ownSel: f(strength(own.filter((s) => sel.has(s.id)))),
    enemySel: f(strength(enemy.filter((s) => sel.has(s.id)))),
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
import { frameFor } from "../../game/engine/battle/hullMask";
export { frameFor };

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
  healthBars?: boolean;
  orders?: boolean;
  sprite?: (s: BattleShip, nz: number) => Sprite | null; // nz: native units per device pixel of the drawn ship (hullSprites setFor)
  pings?: readonly OrderPing[]; // the order feedback marks still showing (pingOf), drawn at time `now` (ms, the same clock)
  now?: number;
}; // projectiles and orders default on; a sprite provider draws hull art
const ORDER_MOVE_COLOR = "#d8c068",
  ORDER_ATTACK_COLOR = "#ff5a48"; // the attack ping's red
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
  ctx.clearRect(0, 0, w, h); // the star sky of the stage shows through; no arena outline is drawn
  const m = MAX_HULL * k + 4;
  const onScreen = (sx: number, sy: number) => sx >= -m && sx <= w + m && sy >= -m && sy <= h + m;
  const sel = new Set<ShipId>(view.selected);
  const copies = arenaCopies(pr, view.arena); // every ship, shot and mark is drawn in each copy of the wrapping field that shows
  if (view.deployZone) {
    drawDeployZone(ctx, view.deployZone, view.arena.height, pr, copies);
  }
  if (view.selected.length && opts.orders !== false) {
    const byId = new Map(view.ships.map((s) => [s.id, s]));
    const arrows: { x: number; y: number; dx: number; dy: number }[] = [];
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.5;
    // a move order's line to its point (gold), an attack order's line to its target ship (red)
    for (const attack of [false, true]) {
      ctx.strokeStyle = attack ? ORDER_ATTACK_COLOR : ORDER_MOVE_COLOR;
      ctx.beginPath();
      for (const id of view.selected) {
        const s = byId.get(id);
        if (s?.side !== "player") {
          continue;
        }
        let to: Vec2 | null | undefined = s.destination;
        if (attack) {
          to = s.attackId != null ? byId.get(s.attackId)?.pos : undefined;
        }
        if (to) {
          const v = !attack && s.moveDelta ? s.moveDelta : delta(s.pos, to),
            a = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos)),
            b = toScreen(pr, s.pos.x + v.x, s.pos.y + v.y, zOf(to));
          for (const c of copies) {
            ctx.moveTo(a.sx + c.dsx, a.sy + c.dsy);
            ctx.lineTo(b.sx + c.dsx, b.sy + c.dsy);
          }
          if (!attack && s.continueStraight) {
            const dx = b.sx - a.sx, dy = b.sy - a.sy;
            const length = Math.hypot(dx, dy);
            if (length > 0) {
              const scale = Math.min(1, 10 / length);
              arrows.push({ x: b.sx, y: b.sy, dx: dx * scale, dy: dy * scale });
            }
          }
        }
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (arrows.length) {
      ctx.fillStyle = ORDER_MOVE_COLOR;
      ctx.beginPath();
      for (const { x, y, dx, dy } of arrows) {
        for (const c of copies) {
          const tipX = x + c.dsx, tipY = y + c.dsy;
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(tipX - dx + dy / 2, tipY - dy - dx / 2);
          ctx.lineTo(tipX - dx - dy / 2, tipY - dy + dx / 2);
          ctx.closePath();
        }
      }
      ctx.fill();
    }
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
  // Cull each wrapped copy before sorting or batching. All hull sheets are landscape,
  // so the fallback circle (including its 1.5px stroke) bounds the sprite until lookup.
  type VisibleHull = (s: BattleShip, sx: number, sy: number, r: number, sp: Sprite | null, depth: number) => void;
  const visitHull = (s: BattleShip, visit: VisibleHull) => {
    const alive = s.action !== "destroyed";
    if (s.docked || s.retreated || (!deep && !alive && !dying.has(s.id))) {
      return;
    }
    const p = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
    const r = Math.max(radiusOf(s) * k, MIN_R);
    let halfW = r + 0.75, halfH = halfW;
    let sp: Sprite | null | undefined;
    let counted = false;
    for (const c of copies) {
      const sx = p.sx + c.dsx, sy = p.sy + c.dsy;
      if (sx <= -halfW || sx >= w + halfW || sy <= -halfH || sy >= h + halfH) {
        continue;
      }
      if (sp === undefined) {
        sp = opts.sprite?.(s, nativeWidthOf(s) / (2 * r * dpr)) ?? null;
        if (sp) {
          halfW = r;
          halfH = r * sp.h / sp.w;
          if (sx <= -halfW || sx >= w + halfW || sy <= -halfH || sy >= h + halfH) {
            continue;
          }
        } else if (!alive) {
          return;
        }
      }
      if (!counted) {
        drawn += alive || deep ? 1 : 0;
        counted = true;
      }
      visit(s, sx, sy, r, sp, p.depth);
    }
  };
  if (deep) {
    const vis: { s: BattleShip; sx: number; sy: number; depth: number; r: number; sp: Sprite | null }[] = [];
    const collect: VisibleHull = (s, sx, sy, r, sp, depth) => vis.push({ s, sx, sy, depth, r, sp });
    for (const s of view.ships) {
      visitHull(s, collect);
    }
    vis.sort((a, b) => a.depth - b.depth);
    for (const v of vis) {
      const c = COLORS[v.s.side];
      ctx.globalAlpha = v.s.action === "destroyed" && !dying.has(v.s.id) ? 0.25 : 1;
      ctx.fillStyle = c.fill;
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 1.5;
      const { r, sp } = v;
      if (sp) {
        drawSprite(ctx, sp, v.sx, v.sy, 2 * r, v.s.facing, dpr);
        continue;
      }
      ctx.beginPath();
      hull(ctx, v.sx, v.sy, r);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    const batch: VisibleHull = (s, sx, sy, r, sp) => {
      if (sp) {
        art.push({ sp, sx, sy, width: 2 * r, facing: s.facing });
      } else {
        hull(ctx, sx, sy, r);
      }
    };
    for (const alive of [false, true]) {
      for (const side of SIDES) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = COLORS[side].fill;
        ctx.strokeStyle = COLORS[side].stroke;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        art.length = 0;
        for (const s of view.ships) {
          if (s.side === side && (s.action !== "destroyed") === alive) {
            visitHull(s, batch);
          }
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
  for (const c of copies) {
    const shotsProj: ShotsProj = {
      at: (p) => {
        const q = toScreen(pr, p.x, p.y, zOf(p));
        return { sx: q.sx + c.dsx, sy: q.sy + c.dsy, depth: q.depth };
      },
      dpr,
      nz: 1 / Math.max(1e-9, (view.fieldScale ?? 1 / 16) * k),
      onScreen,
    };
    if (opts.projectiles !== false) {
      drawShots(ctx, shotsProj, view.projectiles);
    }
    drawEffects(ctx, shotsProj, view.effects, MIN_R);
  }
  // Each selected ship's weapon reach, friend or foe: a dotted ring in its side's colour per distinct weapon range, in the field plane at the ship's height.
  if (sel.size) {
    const rings: { rank: number; ship: BattleView["ships"][number]; r: number; copy: Copy }[] = [];
    for (const ship of view.ships) {
      if (!sel.has(ship.id) || ship.docked || ship.retreated || ship.action === "destroyed" || !ship.ranges?.length) {
        continue;
      }
      const p = toScreen(pr, ship.pos.x, ship.pos.y, zOf(ship.pos));
      for (const copy of copies) {
        const x = p.sx + copy.dsx, y = p.sy + copy.dsy;
        // Orthographic projection can only shrink the radius. Cull before building any segments.
        for (const r of ship.ranges) {
          const reach = r * k + 1;
          if (x + reach < 0 || x - reach > w || y + reach < 0 || y - reach > h) {
            continue;
          }
          rings.push({ rank: overlayRank(ship.id, copy), ship, r, copy });
        }
      }
    }
    limitOverlays(rings, MAX_RANGE_RINGS);
    ctx.setLineDash([1, 4]);
    ctx.lineWidth = 1;
    for (const side of SIDES) {
      ctx.strokeStyle = COLORS[side].stroke;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      for (const { ship, r, copy } of rings) {
        if (ship.side !== side) {
          continue;
        }
        const { x, y } = ship.pos, z = zOf(ship.pos);
        const n = Math.min(128, Math.max(24, Math.round(r * k * 0.5)));
        const start = toScreen(pr, x + r, y, z);
        ctx.moveTo(start.sx + copy.dsx, start.sy + copy.dsy);
        for (let i = 1; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const p = toScreen(pr, x + Math.cos(a) * r, y + Math.sin(a) * r, z);
          ctx.lineTo(p.sx + copy.dsx, p.sy + copy.dsy);
        }
        // Explicitly finish the dashed ring to avoid closePath on large compound paths.
        ctx.lineTo(start.sx + copy.dsx, start.sy + copy.dsy);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
  }
  // The selection marker is the star map's (mapCanvas.ts brackets): white 1 px corner brackets with 5 px arms, 2 px outside the mark,
  // with the ship's hp and, under it, its energy shield (light blue) as dashed bars (15 px dashes, 1 px gaps, 6 px tall; at least 10 dashes, smaller in a small rect) inside them along the top.
  // Inside the brackets of a selected ship, at the bottom left, its project (design) name.
  // Zoomed in to S >= HP_ALL_S every live ship shows its bars, selected or not (in the same place, without the brackets).
  const allBars = opts.healthBars !== false && spriteScale(pr, view.fieldScale ?? 1 / 16, dpr) >= HP_ALL_S - 1e-6;
  if (sel.size || allBars) {
    const bars: HpBar[] = [];
    const names: { rank: number; x: number; y: number; text: string }[] = [];
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const s of view.ships) {
      const picked = sel.has(s.id);
      if ((s.docked || s.retreated) || !(picked || (allBars && s.action !== "destroyed"))) {
        continue;
      }
      const p = toScreen(pr, s.pos.x, s.pos.y, zOf(s.pos));
      for (const cp of copies) {
        const q = { sx: p.sx + cp.dsx, sy: p.sy + cp.dsy };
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
        if (picked) {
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
          if (x0 < w && y1 > 0 && y1 <= pr.h + 13 && x1 >= 0) {
            const rank = overlayRank(s.id, cp);
            names.push({ rank, x: x0 + 1.5, y: y1 - 1.5, text: s.name });
          }
        }
        if (opts.healthBars === false) {
          continue;
        }
        // inside the brackets along the top, 2 px in from them: the hp, the shield (if any) just under it
        const f = s.maxHp > 0 ? Math.max(0, s.hp) / s.maxHp : 0,
          bx = x0 + 1.5,
          bw = x1 - x0 - 3,
          by = y0 + 1.5,
          { n, h } = hpBarLayout(bw);
        if (h < 1) {
          continue;
        }
        let color = "#e04838";
        if (f > 0.5) {
          color = "#5fd35f";
        } else if (f > 0.25) {
          color = "#e8c840";
        }
        bars.push({ x: bx, y: by, w: bw, n, h, f, color });
        if (s.maxShield > 0) {
          bars.push({ x: bx, y: by + h + 1, w: bw, n, h, f: Math.max(0, s.shield) / s.maxShield, color: "#8cd0ff" });
        }
      }
    }
    ctx.stroke();
    drawHpBars(ctx, bars);
    // a selected ship's project (design) name, inside its brackets at the bottom left, in the star map's label font
    if (names.length) {
      ctx.font = SHIP_NAME_FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = "#fff";
      limitOverlays(names, MAX_SHIP_NAMES);
      for (const l of names) {
        ctx.fillText(l.text, l.x, l.y);
      }
    }
  }
  if (opts.pings?.length) {
    drawPings(ctx, view, pr, copies, opts.pings, opts.now ?? 0, onScreen);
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

// ---- order feedback: a short mark where an order lands (the RTS "ping"), in real time, so it plays the same paused or at any speed ----
/** How long a ping shows, in ms. */
export const PING_MS = 600;
/** A move: a ring shrinking onto the point; an attack / escort: the same ring around the target ship (red / green), following it. */
export type OrderPing = { kind: "move"; at: Vec2; t0: number } | { kind: "attack" | "escort"; target: ShipId; t0: number };
/** The ping an order gives (null for orders without a place or target on the field). */
export const pingOf = (cmd: BattleCommand, now: number): OrderPing | null => {
  if (cmd.type === "move") {
    return { kind: "move", at: cmd.to, t0: now };
  }
  if (cmd.type === "attack" || cmd.type === "escort") {
    return { kind: cmd.type, target: cmd.target, t0: now };
  }
  return null;
};
/** The pings still showing at `now`. */
export const livePings = (pings: readonly OrderPing[], now: number): OrderPing[] =>
  pings.filter((p) => now >= p.t0 && now - p.t0 < PING_MS);
const PING_COLOR = { move: "#9fe8b8", attack: "#ff5a48", escort: "#9fe8b8" } as const;
const drawPings = (
  ctx: CanvasRenderingContext2D,
  view: BattleView,
  pr: Proj,
  copies: Copy[],
  pings: readonly OrderPing[],
  now: number,
  onScreen: (sx: number, sy: number) => boolean,
) => {
  const byId = new Map(view.ships.map((s) => [s.id, s]));
  ctx.lineWidth = 1.5;
  for (const p of pings) {
    const t = (now - p.t0) / PING_MS;
    if (t < 0 || t >= 1) {
      continue;
    }
    const e = 1 - (1 - t) * (1 - t); // ease out
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = PING_COLOR[p.kind];
    ctx.beginPath();
    // a ring shrinking onto the point, a small cross at its centre; on a target ship the same ring, sized to stay around the ship and following it
    let at: Vec2 = p.kind === "move" ? p.at : { x: 0, y: 0 },
      hull = 0;
    if (p.kind !== "move") {
      const s = byId.get(p.target);
      if (!s || s.action === "destroyed" || (s.docked || s.retreated)) {
        continue;
      }
      at = s.pos;
      hull = Math.max(radiusOf(s) * pr.scale, 3);
    }
    const q = toScreen(pr, at.x, at.y, zOf(at)),
      r = hull + 16 - 12 * e;
    for (const c of copies) {
      const x = q.sx + c.dsx,
        y = q.sy + c.dsy;
      if (!onScreen(x, y)) {
        continue;
      }
      ctx.moveTo(x + r, y);
      ctx.ellipse(x, y, r, r * 0.75, 0, 0, Math.PI * 2);
      ctx.moveTo(x - 3, y);
      ctx.lineTo(x + 3, y);
      ctx.moveTo(x, y - 3);
      ctx.lineTo(x, y + 3);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
};

const HP_DASH = 15,
  HP_GAP = 1,
  HP_H = 6,
  HP_MIN_DASHES = 10,
  HP_ALL_S = 1 / 8; // the zoom (S, spriteScale) from which every ship shows its hp bars, not only the selected
/** The font of a selected ship's name under its brackets (the star map's LABEL_FONT), inside its brackets at the bottom left. */
const MAX_SHIP_NAMES = 64;
const MAX_RANGE_RINGS = 32;
const limitOverlays = (items: { rank: number }[], limit: number) => {
  if (items.length > limit) {
    items.sort((a, b) => a.rank - b.rank);
    items.length = limit;
  }
};
// MurmurHash3 finalizer gives each ship copy a stable pseudorandom priority across frames.
const overlayRank = (shipId: ShipId, copy: Copy) => {
  const id = shipId ^ Math.imul(copy.ox, 73856093) ^ Math.imul(copy.oy, 19349663);
  let x = Math.imul(id ^ (id >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
};

const SHIP_NAME_FONT = "13px PTN77F, sans-serif";
/** The dashes of a bar w px wide and its height: the whole number nearest to HP_DASH wide each, stretched to fit; a bar too narrow for
 * HP_MIN_DASHES full dashes keeps HP_MIN_DASHES (fewer only when they would be under 1 px) and its dashes and height shrink in proportion; a height under half a pixel gives 0, and then the bars are not drawn. */
export const hpBarLayout = (w: number): { n: number; h: number } => {
  const n = Math.min(
    Math.max(HP_MIN_DASHES, Math.round((w + HP_GAP) / (HP_DASH + HP_GAP))),
    Math.max(1, Math.floor((w + HP_GAP) / (1 + HP_GAP))),
  );
  const dash = (w + HP_GAP) / n - HP_GAP;
  return { n, h: Math.min(HP_H, Math.round((HP_H * dash) / HP_DASH)) }; // h 0: too small to see, not drawn
};
type HpBar = { x: number; y: number; w: number; n: number; h: number; f: number; color: string };
/** Hp and shield bars over the selection brackets: a whole number of dashes with small gaps, the filled part (fraction f) in the bar's colour, the rest dim. */
const drawHpBars = (ctx: CanvasRenderingContext2D, bars: HpBar[]) => {
  for (const b of bars) {
    // a whole number of dashes (hpBarLayout) always fills the bar: whole pixels, widths differ by 1 px at most
    const fill = b.w * Math.min(1, b.f),
      { n, h } = b;
    for (let i = 0; i < n; i++) {
      const x = Math.round((i * (b.w + HP_GAP)) / n),
        dw = Math.round(((i + 1) * (b.w + HP_GAP)) / n) - HP_GAP - x,
        on = Math.max(0, Math.min(dw, fill - x));
      if (on > 0) {
        ctx.fillStyle = b.color;
        ctx.fillRect(b.x + x, b.y, on, h);
      }
      if (on < dw) {
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.fillRect(b.x + x + on, b.y, dw - on, h);
      }
    }
  }
};

const DEPLOY_FILL = "rgba(90, 170, 255, 0.07)",
  DEPLOY_EDGE = "rgba(120, 190, 255, 0.55)";
/** Deployment: the player's half of the field, tinted and outlined in the field plane, in every copy of the wrapping field. */
const drawDeployZone = (
  ctx: CanvasRenderingContext2D,
  zone: { x0: number; x1: number },
  height: number,
  pr: Proj,
  copies: Copy[],
) => {
  const corners = [
    toScreen(pr, zone.x0, 0),
    toScreen(pr, zone.x1, 0),
    toScreen(pr, zone.x1, height),
    toScreen(pr, zone.x0, height),
  ];
  ctx.beginPath();
  for (const c of copies) {
    corners.forEach((q, i) => (i ? ctx.lineTo(q.sx + c.dsx, q.sy + c.dsy) : ctx.moveTo(q.sx + c.dsx, q.sy + c.dsy)));
    ctx.closePath();
  }
  ctx.fillStyle = DEPLOY_FILL;
  ctx.fill();
  // only the two edges across the field: top and bottom wrap into the next copy's zone
  ctx.beginPath();
  for (const c of copies) {
    for (const [a, b] of [
      [0, 3],
      [1, 2],
    ]) {
      ctx.moveTo(corners[a].sx + c.dsx, corners[a].sy + c.dsy);
      ctx.lineTo(corners[b].sx + c.dsx, corners[b].sy + c.dsy);
    }
  }
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = DEPLOY_EDGE;
  ctx.stroke();
  ctx.setLineDash([]);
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
  ctx.clearRect(0, 0, w, h); // Keep the translucent background independent of how often the map redraws.
  ctx.fillStyle = "rgba(4, 8, 15, 0.85)";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#1c2a40";
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, oy + 0.5, view.arena.width * k - 1, view.arena.height * k - 1);
  if (view.deployZone) {
    ctx.fillStyle = "rgba(90, 170, 255, 0.18)";
    ctx.fillRect(ox + view.deployZone.x0 * k, oy, (view.deployZone.x1 - view.deployZone.x0) * k, view.arena.height * k);
  }
  for (const side of SIDES) {
    ctx.fillStyle = COLORS[side].stroke;
    ctx.beginPath();
    for (const s of view.ships) {
      if (s.side === side && s.action !== "destroyed" && !(s.docked || s.retreated)) {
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
