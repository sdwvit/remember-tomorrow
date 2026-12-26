// Builds src/game/engine/battle/hullMasks.json: for each battle body, a coarse silhouette of its sprite at each of the 64 headings, so shots hit the drawn hull
// and not its selection box. Reads the lowest-res sheet of each body at least MIN_W pixels wide (public/json/battle/ships/manifest.json), at most
// MAX_W cells across (a big sheet is shrunk): a cell is solid when a quarter of its pixels are opaque. Run: cd tools && node hull-masks.mjs
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(`${root}public/json/battle/ships/manifest.json`, "utf8"));
const MIN_W = 16,
  MAX_W = 16;
// Optional body IDs update just those entries after rendering individual ships.
const requested = new Set(process.argv.slice(2));
const target = `${root}src/game/engine/battle/hullMasks.json`;
const out = requested.size ? JSON.parse(readFileSync(target, "utf8")) : {};
for (const [body, cols] of Object.entries(manifest.bodies)) {
  if (requested.size && !requested.has(body)) continue;
  let set;
  for (const name of Object.values(cols)) {
    const s = manifest.sets[name];
    if (s && (!set || (set.w < MIN_W ? s.w > set.w : s.w >= MIN_W && s.w < set.w))) {
      set = s;
    }
  }
  if (!set) {
    continue;
  }
  const { data, info } = await sharp(`${root}public/ui/battle/ships/${set.file}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const gw = Math.min(MAX_W, set.w),
    gh = Math.max(1, Math.round((gw * set.h) / set.w)),
    bits = new Uint8Array(Math.ceil((set.frames * gw * gh) / 8));
  let bit = 0;
  for (let f = 0; f < set.frames; f++) {
    const fx = (f % set.cols) * set.w,
      fy = Math.floor(f / set.cols) * set.h;
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++, bit++) {
        const x0 = Math.floor((gx * set.w) / gw),
          x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * set.w) / gw)),
          y0 = Math.floor((gy * set.h) / gh),
          y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * set.h) / gh));
        let solid = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            solid += data[((fy + y) * info.width + fx + x) * 4 + 3] > 64 ? 1 : 0;
          }
        }
        if (solid * 4 >= (x1 - x0) * (y1 - y0)) {
          bits[bit >> 3] |= 1 << (bit & 7);
        }
      }
    }
  }
  out[body] = { w: gw, h: gh, frames: set.frames, aspect: set.h / set.w, bits: Buffer.from(bits).toString("base64") };
}
writeFileSync(target, JSON.stringify(out));
console.log(Object.keys(out).length, "bodies");
