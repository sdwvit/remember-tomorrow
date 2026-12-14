/* The star map's background star layer of the original exe (FUN_004ae720 generates, FUN_004ae890 draws); same math as tools/assets/starmap_stars.c.
   The original seeds MSVCRT rand() with srand(time) at start-up (a different sky each launch); here a seeded PRNG (mulberry32) stands in, so the same seed gives the same sky. */

export interface StarPixel {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
}

const BASE_STARS = 5000;

function prng(seed: number): () => number {
  // uniform [0, 1)
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 5x5 sprites (0x4dd620): value = palette step 1..8, 0 = no pixel */
const SHAPES: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 7, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0],
  [0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 1, 2, 8, 2, 1, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0],
];
/* colour classes: yellow, red, white, cyan (palette 0x4dc300 bases 190/20/10/80, steps 1..8, already x4) */
const PAL: number[][][] = [
  [
    [0, 0, 0],
    [108, 92, 24],
    [124, 108, 32],
    [144, 124, 36],
    [160, 140, 40],
    [180, 156, 44],
    [200, 172, 48],
    [216, 188, 52],
    [236, 204, 60],
  ],
  [
    [0, 0, 0],
    [108, 0, 0],
    [124, 0, 0],
    [144, 0, 0],
    [160, 0, 0],
    [180, 0, 0],
    [200, 0, 0],
    [216, 0, 0],
    [236, 0, 0],
  ],
  [
    [0, 0, 0],
    [108, 108, 108],
    [124, 124, 124],
    [144, 144, 144],
    [160, 160, 160],
    [180, 180, 180],
    [200, 200, 200],
    [216, 216, 216],
    [236, 236, 236],
  ],
  [
    [0, 0, 0],
    [24, 108, 108],
    [28, 124, 124],
    [36, 144, 144],
    [40, 160, 160],
    [44, 180, 180],
    [48, 200, 200],
    [52, 216, 216],
    [56, 236, 236],
  ],
];
const TAIL = [8, 2, 1];

/** Lit pixels of the sky for a w x h area. scale: world -> pixel (exe default 0.1, 0.04..0.35). density: multiplier on the star count (1 = exe, ~0.03 % of pixels lit). */
export function stars(seed: number, w: number, h: number, scale = 0.1, density = 1): StarPixel[] {
  const rnd = prng(seed),
    n = Math.round(BASE_STARS * density),
    ox = Math.trunc(w / 2),
    oy = Math.trunc(h / 2);
  const out = new Map<number, StarPixel>();
  for (let i = 0; i < n; i++) {
    const r = Math.cbrt(rnd() * 7833625000000 + 166375000000); // uniform in volume, 5500..20000
    const u = 1 - 2 * rnd(); // cos(polar angle): even sphere
    const z = r * u,
      rho = Math.sin(Math.acos(u)) * r,
      phi = rnd() * Math.PI * 2;
    rnd(); // the exe's (unused) brightness draw
    const cls = Math.floor(rnd() * 4);
    let k = Math.floor(rnd() * 46) - 35,
      shape = 0;
    while (k > 0 && shape < 3) {
      k -= TAIL[shape++];
    }
    if (!(z > 5000)) {
      continue;
    } // only the half facing the viewer
    const sx = ox + Math.trunc(Math.cos(phi) * rho * scale),
      sy = oy + Math.trunc(Math.sin(phi) * rho * scale);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) {
      continue;
    }
    const sh = SHAPES[shape];
    for (let yy = 0; yy < 5; yy++) {
      for (let xx = 0; xx < 5; xx++) {
        const v = sh[yy * 5 + xx],
          px = sx + xx,
          py = sy + yy;
        if (!v || px >= w || py >= h) {
          continue;
        }
        const c = PAL[cls][v];
        out.set(py * w + px, { x: px, y: py, r: c[0], g: c[1], b: c[2] });
      }
    }
  }
  return [...out.values()];
}
