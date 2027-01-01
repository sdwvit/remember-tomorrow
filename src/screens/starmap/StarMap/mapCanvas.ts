import { stars as skyStars } from "../../../components/Starfield/starmap_stars";
import { assetUrl } from "../../../resources/assetUrl";

// The star map is drawn on one canvas: backdrop picture, vanilla starfield, tunnels, stars with their owner marks and names, fleets,
// the rubber band and the transfer icon. StarMap builds a Scene (plain data, viewport pixels) on every render; drawScene paints it and hitAt picks from it.

export type SceneStar = {
  id: number;
  label: string; // the translated name
  relic?: boolean;
  showLabel: boolean;
  px: number;
  py: number;
  near: number; // 0 far .. 1 near: brightness and stacking
  img: string; // STGL picture
  dim: number; // star picture opacity
  color: string; // owner colour as drawn
  owners: string[]; // colours of the "*" marks (races whose planets no fleet guards)
  selected: boolean;
  hover: boolean;
  home: boolean;
  unexplored: boolean;
};
export type SceneLane = {
  a: number;
  b: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  known: boolean;
  route: boolean;
  risky?: boolean; // a leg of the previewed route that ends at a star of a race at war with the player: dashed red
  color: string;
  width: number;
  reach: number; // fraction of the lane (0..0.5) drawn in each end star's owner colours
  ownersA: string[]; // owner colours of star a: one solid, several as alternating dashes
  ownersB: string[];
};
export type SceneFleet = {
  id: number;
  title: string;
  px: number;
  py: number;
  near: number;
  color: string;
  glyph: 3 | 4 | 5;
  rot: number; // degrees, 0 = up
  selected: boolean;
  moving: boolean;
};
export type SceneBg = {
  src: string;
  w: number; // drawn size (0 until the picture has loaded)
  h: number;
  dx: number; // offset of its centre from the viewport centre
  dy: number;
  shade: number; // black over it, 0..1
};
export type SceneSky = { sx: number; sy: number; alpha: number };
export type Scene = {
  w: number;
  h: number;
  bg: SceneBg | null;
  sky: SceneSky;
  lanes: SceneLane[];
  stars: SceneStar[]; // in drawing order: far first
  fleets: SceneFleet[]; // in drawing order: far first
  box: { x: number; y: number; w: number; h: number } | null;
  transfer: { x: number; y: number; glyph: 3 | 4 | 5; color: string } | null;
};

// The stretch of a lane next to an owned star, from (x1, y1) towards (x2, y2): one owner solid, several owners
// as dashes of their colours in turn (each colour is a dash, then a gap as long as the others' dashes).
const OWNER_DASH = 6;
const ownedEnd = (
  g: CanvasRenderingContext2D,
  l: SceneLane,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  owners: string[],
) => {
  if (!owners.length || l.reach <= 0) {
    return;
  }
  const ex = x1 + (x2 - x1) * l.reach,
    ey = y1 + (y2 - y1) * l.reach;
  g.lineWidth = l.width + 0.5;
  owners.forEach((c, i) => {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(ex, ey);
    g.strokeStyle = c;
    g.setLineDash(owners.length > 1 ? [OWNER_DASH, OWNER_DASH * (owners.length - 1)] : []);
    g.lineDashOffset = -i * OWNER_DASH;
    g.stroke();
  });
};

// The scene last drawn on each canvas (tests read it; the canvas itself has no DOM to query).
const scenes = new WeakMap<Element, Scene>();
export const sceneOf = (canvas: Element | null): Scene | undefined => (canvas ? scenes.get(canvas) : undefined);

// ---- images: decoded once, shared by every map; a load repaints the maps that wait for it
export const images = new Map<string, HTMLImageElement>();
const loadListeners = new Set<(src: string) => void>();
export const onImageLoad = (f: (src: string) => void) => {
  loadListeners.add(f);
  return () => void loadListeners.delete(f);
};
export const image = (src: string): HTMLImageElement => {
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.addEventListener("load", () => loadListeners.forEach((f) => f(src)));
    img.src = src;
    images.set(src, img);
  }
  return img;
};
const ready = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;
// Every depth step of every star picture, decoded up front: a tilt sweeps stars through all 10 steps.
let starsPreloaded = false;
export const preloadStars = () => {
  if (starsPreloaded) {
    return;
  }
  starsPreloaded = true;
  for (let i = 0; i < 240; i++) {
    image(assetUrl(`/ui/starmap/stars/STGL${String(i).padStart(3, "0")}.png`));
  }
};
const glyphSrc = (g: number) => assetUrl(`/ui/starmap/font/G${String(g).padStart(3, "0")}.png`);
// Cache recoloured glyphs and gold stars by source and colour.
const tinted = new Map<string, HTMLCanvasElement>();
const tint = (g: number | string, color: string): HTMLCanvasElement | null => {
  const key = `${g}|${color}`;
  const hit = tinted.get(key);
  if (hit) {
    return hit;
  }
  const img = image(typeof g === "string" ? g : glyphSrc(g));
  if (!ready(img)) {
    return null;
  }
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext("2d");
  if (!x) {
    return null;
  }
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = typeof g === "string" ? "source-atop" : "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  tinted.set(key, c);
  return c;
};
// The vanilla starfield (Starfield.tsx), rendered once per size: 1 px per star.
const SKY_DENSITY = 15;
let skyCache: { w: number; h: number; c: HTMLCanvasElement } | null = null;
const skyLayer = (w: number, h: number): HTMLCanvasElement | null => {
  if (skyCache && skyCache.w === w && skyCache.h === h) {
    return skyCache.c;
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g || typeof g.fillRect !== "function") {
    return null;
  }
  for (const s of skyStars(1, w, h, 0.1, SKY_DENSITY)) {
    g.fillStyle = `rgb(${s.r},${s.g},${s.b})`;
    g.fillRect(s.x, s.y, 1, 1);
  }
  skyCache = { w, h, c };
  return c;
};
export const SKY_OVER = 0.08; // the starfield layer overhangs the map by 8 % on every side

// ---- picking: the nearest fleet mark within its 8 x 12 box, else the nearest star node within 24 x 24; a tie goes to the one in front
export type Hit = { kind: "fleet"; id: number } | { kind: "star"; id: number } | null;
const nearest = <T extends { px: number; py: number }>(
  list: T[],
  x: number,
  y: number,
  rx: number,
  ry: number,
): T | null => {
  let best: T | null = null,
    bd = Infinity;
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    const dx = x - o.px,
      dy = y - o.py;
    const d = dx * dx + dy * dy;
    if (Math.abs(dx) <= rx && Math.abs(dy) <= ry && d < bd) {
      best = o;
      bd = d;
    }
  }
  return best;
};
export const hitAt = (s: Scene | undefined, x: number, y: number, preferStar = false): Hit => {
  if (!s) {
    return null;
  }
  const f = nearest(s.fleets, x, y, 4, 6);
  const star = !f || preferStar ? nearest(s.stars, x, y, 12, 12) : null;
  if (f && !star) {
    return { kind: "fleet", id: f.id };
  }
  return star ? { kind: "star", id: star.id } : null;
};

// white 1 px corner brackets with 5 px arms round the box
const brackets = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
  g.fillStyle = "#fff";
  for (const [cx, cy, sx, sy] of [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ]) {
    g.fillRect(sx > 0 ? cx : cx - 5, sy > 0 ? cy : cy - 1, 5, 1);
    g.fillRect(sx > 0 ? cx : cx - 1, sy > 0 ? cy : cy - 5, 1, 5);
  }
};

export const LABEL_FONT = "13px PTN77F, sans-serif";

export const drawScene = (canvas: HTMLCanvasElement, s: Scene) => {
  scenes.set(canvas, s);
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.round(s.w * dpr),
    ch = Math.round(s.h * dpr);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const g = canvas.getContext("2d");
  if (!g || typeof g.setTransform !== "function") {
    return; // no canvas (tests)
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = 1;
  g.fillStyle = "#000";
  g.fillRect(0, 0, s.w, s.h);
  // backdrop picture, darkened
  if (s.bg) {
    const img = image(s.bg.src);
    if (ready(img) && s.bg.w > 0) {
      g.imageSmoothingEnabled = true;
      g.drawImage(img, s.w / 2 - s.bg.w / 2 + s.bg.dx, s.h / 2 - s.bg.h / 2 + s.bg.dy, s.bg.w, s.bg.h);
      g.imageSmoothingEnabled = false;
    }
    g.fillStyle = `rgba(0,0,0,${s.bg.shade})`;
    g.fillRect(0, 0, s.w, s.h);
  }
  // starfield, overhanging the map, slid like the far layer
  const sw = Math.max(1, Math.round(s.w * (1 + 2 * SKY_OVER))),
    sh = Math.max(1, Math.round(s.h * (1 + 2 * SKY_OVER)));
  const sky = skyLayer(sw, sh);
  if (sky) {
    g.globalAlpha = s.sky.alpha;
    g.drawImage(sky, Math.round(-SKY_OVER * s.w + s.sky.sx), Math.round(-SKY_OVER * s.h + s.sky.sy));
    g.globalAlpha = 1;
  }
  // tunnels: dashed while one end is unexplored, solid when both are known; the previewed route on top, its legs into stars of races at war with the player dashed red
  for (const pass of [false, true]) {
    for (const l of s.lanes) {
      if (l.route !== pass) {
        continue;
      }
      g.beginPath();
      g.moveTo(l.x1, l.y1);
      g.lineTo(l.x2, l.y2);
      const color = l.route ? "#80c8a0" : l.color;
      g.strokeStyle = l.risky ? "#ff4040" : color;
      g.lineWidth = l.route ? 2 : l.width;
      if (l.risky) {
        g.setLineDash([6, 4]);
      } else {
        g.setLineDash(l.known || l.route ? [] : [3, 3]);
      }
      g.stroke();
      if (!l.route) {
        ownedEnd(g, l, l.x1, l.y1, l.x2, l.y2, l.ownersA);
        ownedEnd(g, l, l.x2, l.y2, l.x1, l.y1, l.ownersB);
      }
    }
  }
  g.setLineDash([]);
  g.lineDashOffset = 0;
  // stars, far first: picture, "*" marks, selection brackets, name below
  g.font = LABEL_FONT;
  g.textAlign = "center";
  g.textBaseline = "top";
  for (const y of s.stars) {
    const img = image(y.img);
    if (ready(img)) {
      const sprite = y.relic ? tint(y.img, "rgba(255, 196, 0, 0.74)") ?? img : img;
      g.globalAlpha = y.relic ? 1 : y.dim;
      g.drawImage(sprite, Math.round(y.px - img.naturalWidth / 2), Math.round(y.py - img.naturalHeight / 2));
      g.globalAlpha = 1;
    }
    y.owners.forEach((c, i) => {
      const m = tint(42, c);
      if (m) {
        g.drawImage(m, Math.round(y.px + 5), Math.round(y.py - 6 * y.owners.length + 12 * i));
      }
    });
    if (y.selected) {
      brackets(g, Math.round(y.px) - 10, Math.round(y.py) - 10, 20, 20);
    }
    if (y.showLabel) {
      g.fillStyle = y.relic ? "#ffd700" : "#fff";
      g.fillText(y.label, Math.round(y.px), Math.round(y.py) + 12);
    }
  }
  // fleets over every star and name
  for (const f of s.fleets) {
    const m = tint(f.glyph, f.color);
    if (m) {
      g.save();
      g.translate(Math.round(f.px), Math.round(f.py));
      g.rotate((f.rot * Math.PI) / 180);
      g.shadowColor = "#000";
      g.shadowBlur = 1;
      g.drawImage(m, -4, -6);
      g.restore();
    }
    if (f.selected) {
      brackets(g, Math.round(f.px) - 6, Math.round(f.py) - 8, 12, 16);
    }
  }
  if (s.box) {
    g.fillStyle = "rgba(125, 255, 216, 0.12)";
    g.fillRect(s.box.x, s.box.y, s.box.w, s.box.h);
    g.strokeStyle = "#7dffd8";
    g.lineWidth = 1;
    g.strokeRect(s.box.x + 0.5, s.box.y + 0.5, Math.max(0, s.box.w - 1), Math.max(0, s.box.h - 1));
  }
  if (s.transfer) {
    const m = tint(s.transfer.glyph, s.transfer.color);
    if (m) {
      g.drawImage(m, Math.round(s.transfer.x), Math.round(s.transfer.y));
    }
  }
};
