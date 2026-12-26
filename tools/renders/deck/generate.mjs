// node generate.mjs CONFIG.json INPUT_DIRECTORY OUTPUT_DIRECTORY
import { renderDecks } from "./render.mjs";
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const [config, source, out] = process.argv.slice(2);
if (!out) throw Error("Expected CONFIG.json INPUT_DIRECTORY OUTPUT_DIRECTORY");
if (resolve(source) === resolve(out)) throw Error("Choose a separate output directory");
mkdirSync(out, { recursive: true });
const save = (name, obj) => writeFileSync(join(out, name), JSON.stringify(obj, null, 2) + "\n");

async function prepare(file, w, h, key) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // Logan HD exports have a nearly uniform blue-black matte, including inside the trusses.
  if (key)
    for (let i = 0; i < data.length; i += 4) {
      const d = Math.max(...key.map((v, c) => Math.abs(data[i + c] - v)));
      data[i + 3] = Math.round(data[i + 3] * Math.min(1, Math.max(0, (d - 4) / 6)));
    }
  const cropped = await sharp(data, { raw: info }).trim({ threshold: 3 }).png().toBuffer();
  return sharp(cropped)
    .resize(w * 10, h * 10, { fit: "contain", background: "#00000000" })
    .png()
    .toBuffer();
}
for (const [id, { width: w, height: h, decks, matte }] of Object.entries(JSON.parse(readFileSync(config)))) {
  if (!/^[A-Za-z0-9_-]+$/.test(id) || !decks.length) throw Error("Invalid hull name or missing decks");
  const hull = await prepare(join(source, id + ".png"), w, h, matte);
  writeFileSync(join(out, id + ".png"), hull);
  const alpha = await sharp(hull).extractChannel("alpha").raw().toBuffer();
  const hullCells = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let ok = true;
      for (let j = 0; j < 10; j++)
        for (let i = 0; i < 10; i++) if (alpha[(10 * y + j) * 10 * w + 10 * x + i] < 128) ok = false;
      if (ok) hullCells.push(y * w + x);
    }

  const adjacent = (i) => [i - w, i + w, ...(i % w ? [i - 1] : []), ...(i % w < w - 1 ? [i + 1] : [])];
  // Peel one cell at a time to prefer the interiors of solid compartments.
  const depth = new Map();
  let interior = hullCells;
  for (let d = 1; interior.length; d++) {
    const remaining = new Set(interior);
    for (const i of interior) depth.set(i, d);
    interior = interior.filter((i) => adjacent(i).length === 4 && adjacent(i).every((j) => remaining.has(j)));
  }
  const layers = [],
    turrets = [],
    tallies = [0, 0, 0, 0, 0, 0, 0],
    masks = [];
  const y = (i) => Math.floor(i / w);
  let previous;
  for (const [level, { totalCells: requested, engineCells = 0, turrets: counts }] of decks.entries()) {
    const label = id + "_" + level;
    // Level zero is standalone. Every later inset needs an occupied ring on
    // all eight sides, including the diagonal cells behind beveled corners.
    const cells =
      level < 2
        ? hullCells
        : hullCells.filter(
            (i) =>
              i % w > 0 &&
              i % w < w - 1 &&
              [-w, 0, w].every((d) => previous[i + d - 1] && previous[i + d] && previous[i + d + 1]),
          );
    const eligible = new Set(cells);
    const grid = new Uint8Array(w * h);
    const mounts = [];
    const sizes = Object.entries(counts)
      .flatMap(([c, n]) => {
        if (![1, 2, 3, 4].includes(+c) || !Number.isInteger(n) || n < 0)
          throw Error(label + " invalid mount class/count");
        return Array(n).fill(+c + 2);
      })
      .sort((a, b) => b - a);
    const weapons = sizes.reduce((n, s) => n + s * s, 0);
    const totalCells = requested ?? (level === 0 ? weapons + engineCells : undefined);
    if (
      !Number.isInteger(totalCells) ||
      !Number.isInteger(engineCells) ||
      engineCells < 0 ||
      weapons + engineCells > totalCells ||
      totalCells > cells.length
    )
      throw Error(`${label}: requested ${totalCells}, available ${cells.length}, minimum ${weapons + engineCells}`);
    // Spread mounts across broad compartments. Change the bias per deck.
    for (const size of sizes) {
      let best = -Infinity,
        chosen;
      for (const i of cells) {
        if ((i % w) + size > w || grid[i]) continue;
        let clearance = Infinity;
        for (let r = 0; r < size && clearance; r++)
          for (let c = 0; c < size; c++) {
            const j = i + r * w + c;
            if (grid[j] || !eligible.has(j)) {
              clearance = 0;
              break;
            }
            clearance = Math.min(clearance, depth.get(j));
          }
        if (!clearance) continue;
        const x = (i % w) + (size - 1) / 2,
          cy = y(i) + (size - 1) / 2;
        const spacing = Math.min(20, ...mounts.map((m) => Math.hypot(m.x - x, m.y - cy)));
        const score =
          Math.min(clearance, 4) * 3 +
          spacing +
          3 * Math.cos(x * 0.23 + cy * 0.12 + level * 2) -
          Math.max(0, cy / h - 0.75) * 30;
        if (score > best) {
          best = score;
          chosen = i;
        }
      }
      if (chosen === undefined) throw Error(label + " cannot fit " + size + "x" + size);
      const x = chosen % w,
        top = y(chosen);
      mounts.push({ x: x + (size - 1) / 2, y: top + (size - 1) / 2 });
      turrets.push({ x, y: top, a: level, b: [3, 1, 2, 0][size - 3], arc: [] });
      for (let r = 0; r < size; r++) grid.fill(3, chosen + r * w, chosen + r * w + size);
    }
    // Bias engine space toward the stern; fill standard cells from deep interiors.
    function allocate(kind, count, priority) {
      const ordered = cells
        .filter((i) => !grid[i])
        .map((i) => [i, priority(i)])
        .sort((a, b) => b[1] - a[1]);
      for (const [i] of ordered.slice(0, count)) grid[i] = kind;
    }

    // Erode the solid hull by rectangular bands so thin trusses never outrank rooms.
    const distance = new Map();
    let band = cells;
    for (let n = 1; band.length; n++) {
      const set = new Set(band);
      for (const i of band) distance.set(i, n);
      const step = (n + level) % 3;
      band = band.filter((i) => {
        if (step !== 0 && (i % w === 0 || i % w === w - 1 || !set.has(i - 1) || !set.has(i + 1))) return false;
        return step === 1 || (set.has(i - w) && set.has(i + w));
      });
    }
    allocate(2, engineCells, (i) => y(i) + Math.min(distance.get(i), 5) * 1.3);
    allocate(
      1,
      totalCells - engineCells - weapons,
      (i) => distance.get(i) + 0.3 * depth.get(i) + 0.8 * adjacent(i).filter((j) => grid[j]).length,
    );
    // Move tiny islands onto existing compartment boundaries, preserving type counts.
    const neighbors = (i) => adjacent(i).filter((j) => grid[j]).length;
    const visited = new Set();
    for (const start of cells) {
      if (!grid[start] || visited.has(start)) continue;
      const island = new Set([start]);
      for (const i of island) {
        visited.add(i);
        for (const next of adjacent(i)) if (grid[next]) island.add(next);
      }
      if (island.size >= 16 || [...island].some((i) => grid[i] === 3)) continue;
      for (const i of island) {
        const kind = grid[i];
        const target = cells
          .filter((j) => !grid[j] && !island.has(j) && neighbors(j) >= 2)
          .sort((a, b) => neighbors(b) - neighbors(a) || (kind === 2 ? y(b) - y(a) : depth.get(b) - depth.get(a)))[0];
        if (target === undefined) break;
        grid[i] = 0;
        grid[target] = kind;
      }
    }
    // Trade protrusions for recesses while preserving area and fixed equipment.
    // Favor long edges by rewarding both direct and diagonal contact.
    const contact = (i) => {
      let score = 3 * neighbors(i);
      for (const j of [i - w, i + w]) {
        if (i % w && grid[j - 1]) score++;
        if (i % w < w - 1 && grid[j + 1]) score++;
      }
      return score;
    };
    for (;;) {
      let src,
        dst,
        low = 10,
        high = 5;
      for (const i of cells) {
        if (grid[i] > 1) continue;
        const n = contact(i);
        if (grid[i] && n < low) {
          low = n;
          src = i;
        }
        if (!grid[i] && n > high) {
          high = n;
          dst = i;
        }
      }
      if (src === undefined || dst === undefined) break;
      grid[src] = 0;
      if (contact(dst) <= low) {
        grid[src] = 1;
        break;
      }
      grid[dst] = 1;
    }
    previous = grid;
    tallies[0] += totalCells;
    tallies[1] += totalCells - engineCells - weapons;
    tallies[2] += engineCells;
    // Reserve the first weapon tally for the top deck and split inner capacity across banks.
    if (!level) tallies[3] = weapons;
    else {
      const inner = tallies[4] + tallies[5] + weapons;
      tallies[4] = Math.ceil(inner / 2);
      tallies[5] = Math.floor(inner / 2);
    }
    layers.push(
      Array.from({ length: h }, (_, r) => Array.from(grid.slice(r * w, r * w + w), (v) => " 123"[v]).join("")),
    );
    const svg = trace(grid, w, h);
    const mask = await sharp(Buffer.from(svg)).extractChannel("alpha").raw().toBuffer();
    for (let i = 0; i < grid.length; i++)
      if (Boolean(grid[i]) !== mask[(10 * y(i) + 5) * 10 * w + 10 * (i % w) + 5] >= 128)
        throw Error(label + " inconsistent contour");
    for (const i of cells) {
      if (grid[i] !== 3) continue;
      const start = 10 * y(i) * 10 * w + 10 * (i % w);
      for (let row = 0; row < 10; row++) {
        const offset = start + row * 10 * w;
        if (mask.subarray(offset, offset + 10).some((a) => a !== 255)) throw Error(label + " clipped turret slot");
      }
    }
    masks.push({ label, mask });
  }
  save(id.toLowerCase() + ".json", { w, h, layers, tallies, turrets });
  console.log(id, tallies);
  await renderDecks(out, join(out, id + ".png"), masks);
}

// Walk exposed cell edges clockwise, turning right at diagonal contacts.
// Join edge midpoints for 45-degree bevels, retaining exact turret corners.
function trace(grid, w, h) {
  const sharpVertices = new Set();
  const stride = w + 1,
    edges = new Map();
  function add(p, d) {
    if (!edges.has(p)) edges.set(p, new Set());
    edges.get(p).add(d);
  }
  for (let i = 0; i < grid.length; i++)
    if (grid[i]) {
      const x = i % w,
        p = i + Math.floor(i / w);
      // Keep both endpoints of every exposed turret edge on the cell grid.
      if (grid[i] === 3) for (const v of [p, p + 1, p + stride, p + stride + 1]) sharpVertices.add(v);
      if (!grid[i - w]) add(p, 1);
      if (x === w - 1 || !grid[i + 1]) add(p + 1, stride);
      if (!grid[i + w]) add(p + stride + 1, -1);
      if (x === 0 || !grid[i - 1]) add(p + stride, -stride);
    }
  const path = [],
    dirs = [1, stride, -1, -stride];
  const point = (p) => [(p % stride) * 10, Math.floor(p / stride) * 10];
  const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
  while (edges.size) {
    const start = edges.keys().next().value;
    let p = start,
      d = edges.get(p).values().next().value;
    const corners = [];
    const loop = [];
    do {
      corners.push(sharpVertices.has(p));
      loop.push(point(p));
      const options = edges.get(p);
      options.delete(d);
      if (!options.size) edges.delete(p);
      p += d;
      if (p !== start)
        d = [1, 0, 3].map((turn) => dirs[(dirs.indexOf(d) + turn) % 4]).find((next) => edges.get(p).has(next));
    } while (p !== start);
    const points = [];
    loop.forEach((a, i) => {
      if (corners[i]) points.push(a);
      points.push(mid(a, loop[(i + 1) % loop.length]));
    });
    const vertices = points.filter(([x, y], i) => {
      const [ax, ay] = points.at(i - 1),
        [bx, by] = points[(i + 1) % points.length];
      return (x - ax) * (by - y) !== (y - ay) * (bx - x);
    });
    path.push("M" + vertices.map((v) => v.join(" ")).join(" L"));
    path.push("Z");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${10 * w}" height="${10 * h}"><path fill="white" fill-rule="evenodd" d="${path.join(" ")}"/></svg>`;
}
