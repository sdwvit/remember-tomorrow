// Map drawing rules driven by the F10 settings; ports of modules/maphires/depth.c (depth shade) and src/runtime/mapcontrast.c (map contrast).

/** Brightness multiplier 0.15..1: 1 at depth index 0 (nearest) or shade 0, 1 - 0.85 * shade/100 at index 9 (maphires_dim_factor). */
export const dimFactor = (idx: number, shade: number) => {
  if (idx <= 0 || shade <= 0) {
    return 1;
  }
  return Math.min(1, 1 - 0.85 * (Math.min(100, shade) / 100) * (Math.min(9, idx) / 9));
};
/** The depth index 0..9 of a point from the web's near value (1 = nearest .. 0 = farthest). */
export const depthIndex = (near: number) => Math.max(0, Math.min(9, Math.round((1 - near) * 9)));

// ---- contrast: lift the lightness of a colour until it reaches a contrast ratio against the dark map (Medium 3:1, High 4.5:1; background luminance 0.04)
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const rgb2hsl = (r: number, g: number, b: number) => {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn,
    l = (mx + mn) / 2;
  const s = d < 1e-6 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = (r - g) / d + 4;
  if (d < 1e-6) {
    h = 0;
  } else if (mx === r) {
    h = ((((g - b) / d) % 6) + 6) % 6;
  } else if (mx === g) {
    h = (b - r) / d + 2;
  }
  return { h, s, l };
};
const hsl2rgb = (h: number, s: number, l: number): [number, number, number] => {
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs((h % 2) - 1)),
    m = l - c / 2;
  const k = Math.floor(h) % 6;
  const [R, G, B] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][k];
  return [R + m, G + m, B + m];
};
const OKABE = [
  [0.9, 0.62, 0],
  [0.34, 0.71, 0.91],
  [0, 0.62, 0.45],
  [0.94, 0.89, 0.26],
  [0, 0.45, 0.7],
  [0.84, 0.37, 0],
  [0.8, 0.47, 0.65],
];
const toHex = (c: number[]) =>
  "#" +
  c
    .map((v) =>
      Math.round(Math.max(0, Math.min(1, v)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

/** rt_mc_lift: keep hue and saturation, raise only the lightness to the level's ratio. Level 0 = untouched. */
export const liftColor = (hex: string, level: number): string => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m || level <= 0) {
    return hex;
  }
  const v = parseInt(m[1], 16);
  const r = (v >> 16) / 255,
    g = ((v >> 8) & 255) / 255,
    b = (v & 255) / 255;
  const need = (level > 1 ? 4.5 : 3.0) * (0.04 + 0.05) - 0.05;
  if (lum(r, g, b) >= need) {
    return hex;
  }
  const { h, s, l } = rgb2hsl(r, g, b);
  let lo = l,
    hi = 0.92;
  if (lum(...hsl2rgb(h, s, hi)) < need) {
    return toHex(OKABE[Math.floor((h / 6) * 7) % 7]);
  }
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (lum(...hsl2rgb(h, s, mid)) >= need) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return toHex(hsl2rgb(h, s, hi));
};
const scaleHex = (hex: string, f: number) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) {
    return hex;
  }
  const v = parseInt(m[1], 16);
  return toHex([((v >> 16) / 255) * f, (((v >> 8) & 255) / 255) * f, ((v & 255) / 255) * f]);
};
/** The colour as finally drawn: base colour dimmed by `factor` (depth shade, unexplored), THEN lifted to the level's ratio (so dim far things get lifted, which is what the setting is for). */
export const shadeColor = (hex: string, factor: number, level: number): string => {
  const key = `${hex}|${factor}|${level}`;
  let c = shaded.get(key);
  if (c === undefined) {
    if (shaded.size >= SHADED_MAX) {
      shaded.clear();
    }
    c = liftColor(scaleHex(hex, factor), level);
    shaded.set(key, c);
  }
  return c;
};
/** shadeColor results: the map asks for a few colours at ten depth factors on every frame, and the lift is a 20-step search. */
const shaded = new Map<string, string>();
const SHADED_MAX = 4096;
/** Backdrop darkening: the native default 60 % is raised by 10 per level (Medium 70, High 80; display.c rtd_bg_draw). */
export const bgDim = (level: number) => 0.6 + 0.1 * Math.max(0, Math.min(2, level));
/** Lane thickness in px: Medium 1, High 1.5 (draw_starfield_line.c); Off keeps the original 1. */
export const laneWidth = (level: number) => (level > 1 ? 1.5 : 1);
