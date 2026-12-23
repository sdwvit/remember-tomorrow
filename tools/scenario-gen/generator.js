import sharp from "sharp";
import fs from "fs";
import {
  DENSITY,
  HEIGHT,
  MIN_TUNNELS_PER_STAR,
  NEUTRAL,
  RACES,
  RADIUS,
  SCENARIO_NAME,
  WIDTH,
} from "./consts.js";
import { generateScenario, getStarName } from "./scenario-template.js";
import { walkBitmap, walkInRadius } from "./walks.js";
import { bitmapToRaw, saveAsPng, toBitmap, toRaw } from "./bitmap.js";

/** @type {Record<string, Set<Star>>} */
let cliqueCache = {};
const randomStars = [];
let tunnelCount = 0;

/**
 * @returns {string}
 */
function coordsToString() {
  return `${this.y},${this.x}`;
}

/**
 * @param {Bitmap} bitmap
 * @param {number} y
 * @param {number} x
 */
function markRandomStars(bitmap, y, x) {
  if (Math.random() > DENSITY || bitmap[y][x] !== 1) {
    return;
  }
  // global stars index hash map uniq names
  bitmap[y][x] = {
    isStar: true,
    name: getStarName(),
    tunnels: new Set(),
    owner: NEUTRAL,
    x,
    y,
    toString: coordsToString,
  }; // mark as star
  randomStars.push(bitmap[y][x]);
  walkInRadius(y, x, RADIUS, (yy, xx) => {
    if (yy === y && xx === x) {
      return;
    }
    bitmap[yy][xx] = null; // mark as void
  });
}

/**
 * @param {Star} star
 * @param {Set<Star>} clique
 * @returns {Set<Star>}
 */
function getClique(star, clique = cliqueCache[star]) {
  if (!clique) {
    clique = new Set();
    clique.toString = function () {
      return this.entries().next().toString();
    };
  }
  clique.add(star);
  cliqueCache[star] = clique;
  star.tunnels.forEach((anotherStar) => {
    if (!clique.has(anotherStar)) {
      getClique(anotherStar, clique);
    }
  });
  return clique;
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

function link(a, b) {
  if (a === b || a.tunnels.has(b)) {
    return false;
  }
  a.tunnels.add(b);
  b.tunnels.add(a);
  tunnelCount++;
  return true;
}

/**
 * Uniform grid for nearest-star queries.
 * @param {Star[]} stars
 */
function buildGrid(stars) {
  const cell = Math.max(1, Math.sqrt((WIDTH * HEIGHT) / stars.length));
  const cols = Math.ceil(WIDTH / cell);
  const rows = Math.ceil(HEIGHT / cell);
  const cells = new Map();
  stars.forEach((s) => {
    const key = Math.floor(s.y / cell) * cols + Math.floor(s.x / cell);
    (cells.get(key) ?? cells.set(key, []).get(key)).push(s);
  });

  /** k nearest stars to `star` that pass `accept`, scanning rings of cells outwards. */
  return function nearest(star, k, accept = () => true) {
    const cx = Math.floor(star.x / cell);
    const cy = Math.floor(star.y / cell);
    let best = [];
    for (let r = 0; r <= Math.max(cols, rows); r++) {
      for (let gy = cy - r; gy <= cy + r; gy++) {
        if (gy < 0 || gy >= rows) {
          continue;
        }
        const edgeRow = gy === cy - r || gy === cy + r;
        for (let gx = cx - r; gx <= cx + r; gx += edgeRow ? 1 : 2 * r || 1) {
          if (gx < 0 || gx >= cols) {
            continue;
          }
          for (const s of cells.get(gy * cols + gx) ?? []) {
            if (s !== star && accept(s)) {
              best.push(s);
            }
          }
        }
      }
      best = best.sort((a, b) => dist2(star, a) - dist2(star, b)).slice(0, k);
      // anything in an unscanned ring is farther than r * cell
      if (best.length === k && dist2(star, best[k - 1]) <= (r * cell) ** 2) {
        break;
      }
    }
    return best;
  };
}

/** Connect every star to its nearest neighbours. @param {Star[]} stars */
function createTunnels(stars) {
  const nearest = buildGrid(stars);
  stars.forEach((star) =>
    nearest(star, MIN_TUNNELS_PER_STAR + 1).forEach((near) => link(star, near)),
  );
}

/**
 * Join disconnected groups (Boruvka): each round, every group links to the
 * closest star outside it. Groups at least halve per round.
 * @param {Star[]} stars
 */
function ensureTunnels(stars) {
  const nearest = buildGrid(stars);
  for (;;) {
    const group = new Map();
    let id = 0;
    stars.forEach((s) => {
      if (group.has(s)) {
        return;
      }
      const stack = [s];
      group.set(s, id);
      while (stack.length) {
        stack.pop().tunnels.forEach((t) => {
          if (!group.has(t)) {
            group.set(t, id);
            stack.push(t);
          }
        });
      }
      id++;
    });
    if (id === 1) {
      return;
    }

    const bestPerGroup = new Map();
    stars.forEach((s) => {
      const [t] = nearest(s, 1, (o) => group.get(o) !== group.get(s));
      if (!t) {
        return;
      }
      const cur = bestPerGroup.get(group.get(s));
      if (!cur || dist2(s, t) < cur.d) {
        bestPerGroup.set(group.get(s), { a: s, b: t, d: dist2(s, t) });
      }
    });
    bestPerGroup.forEach(({ a, b }) => link(a, b));
  }
}

/**
 * @param {Star[]} stars
 */
function pickRacesStar(stars) {
  const starsToPick = [...stars];
  RACES.forEach((race) => {
    const randomStarIndex = Math.floor(Math.random() * starsToPick.length);
    const randomStar = starsToPick.splice(randomStarIndex, 1)[0];
    randomStar.owner = race;
  });
}

console.log("Starting up...");
console.log("Loading image, setting thresholds...");
const grayscaleRaw = toRaw(`${SCENARIO_NAME}.jpg`);
console.log("Loaded!");
await saveAsPng("1.png", grayscaleRaw);
console.log("Converting to bitmap...");
const bitmap = await toBitmap(grayscaleRaw);
console.log("Converted!");
console.log("Marking random stars...");
walkBitmap(bitmap, markRandomStars);
// land pixels that never got a star are not part of the map: drop them
bitmap.forEach((row) =>
  row.forEach((v, x) => {
    if (v === 1) {
      row[x] = null;
    }
  }),
);
await saveAsPng(
  "2.png",
  sharp(bitmapToRaw(bitmap, randomStars), {
    raw: {
      width: WIDTH,
      height: HEIGHT,
      channels: 1,
    },
  }),
);
console.log(`Marked ${randomStars.length} stars!`);
console.log("Creating tunnels...");
createTunnels(randomStars);
ensureTunnels(randomStars);
console.log(`Created ${tunnelCount} tunnels!`);
cliqueCache = {};
randomStars.forEach((star) => getClique(star)); // build cache
const groups = new Set(randomStars.map((s) => getClique(s))).size;
console.log(
  `Groups: ${groups}, isolated: ${randomStars.filter((s) => !s.tunnels.size).length}`,
);
const resultingRaw = bitmapToRaw(bitmap, randomStars);
await saveAsPng(
  "3.png",
  sharp(resultingRaw, {
    raw: {
      width: WIDTH,
      height: HEIGHT,
      channels: 1,
    },
  }),
);
console.log("Picking homes for each race...");
pickRacesStar(randomStars);
console.log("Picked!");
console.log("Generating scn.json file...");
const scenario = generateScenario(randomStars);
fs.writeFileSync(`${SCENARIO_NAME}.scn.json`, JSON.stringify(scenario, null, 1) + "\n", "utf-8");
console.log("Generated!");
console.log("Done!");
