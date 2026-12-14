import sharp from "sharp";
import fs from "fs";
import * as Iconv from "iconv-lite";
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

/**
 *
 * @param {Bitmap} bitmap
 * @param {Star[]} stars
 */
function createTunnels(bitmap, stars) {
  stars.forEach((star) => {
    const { x, y } = star;

    walkInRadius(
      y,
      x,
      Math.max(WIDTH, HEIGHT),
      (yy, xx) => {
        if (x === xx && y === yy) {
          return;
        }
        const anotherStar = bitmap[yy][xx];
        if (isAStar(anotherStar)) {
          if (star !== anotherStar && !anotherStar.tunnels.has(star)) {
            star.tunnels.add(/** @type {Star} */ anotherStar);
            anotherStar.tunnels.add(/** @type {Star} */ star);
            tunnelCount++;
          }
        }
      },
      HEIGHT,
      WIDTH,
      () => star.tunnels.size > MIN_TUNNELS_PER_STAR
    );
  });
}

/**
 *
 * @param {Bitmap} bitmap
 * @param {Star[]} stars
 */
function ensureTunnels(bitmap, stars) {
  stars.forEach((star) => getClique(star)); // build cache
  const cliqueSet = new Set(Object.values(cliqueCache));

  while (cliqueSet.size) {
    const cluster = cliqueSet.entries().next().value[0];

    const star = cluster.entries().next().value[0];
    /** @type {Star} */
    let P2;
    /** @type {Star} */
    let P1;
    walkInRadius(
      star.y,
      star.x,
      Math.max(HEIGHT, WIDTH),
      (yy, xx) => {
        if (star.x === xx && star.y === yy) {
          return;
        }
        const anotherStar = bitmap[yy][xx];
        if (isAStar(anotherStar)) {
          if (
            star !== anotherStar &&
            !getClique(star).has(/** @type {Star} */ anotherStar)
          ) {
            P2 = /** @type {Star} */ anotherStar;
          }
        }
      },
      HEIGHT,
      WIDTH,
      () => !!P2
    );
    if (!P2) {
      return;
    }
    walkInRadius(
      P2.y,
      P2.x,
      Math.max(HEIGHT, WIDTH),
      (yy, xx) => {
        if (P2.x === xx && P2.y === yy) {
          return;
        }
        const anotherStar = bitmap[yy][xx];
        if (isAStar(anotherStar)) {
          if (
            star !== anotherStar &&
            getClique(star).has(/** @type {Star} */ anotherStar)
          ) {
            P1 = /** @type {Star} */ anotherStar;
          }
        }
      },
      HEIGHT,
      WIDTH,
      () => !!P1
    );
    P1.tunnels.add(P2);
    P2.tunnels.add(P1);
    getClique(P2).forEach((elem) => {
      cliqueCache[elem] = cluster;
      if (cluster.has(elem)) {
        return;
      }
      cluster.add(elem);
    });
    cliqueSet.delete(getClique(P2));
  }
}

/**
 * @param {number | Star} v
 * @returns {boolean}
 */
function isAStar(v) {
  return (v || 0).isStar;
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
await saveAsPng(
  "2.png",
  sharp(bitmapToRaw(bitmap, randomStars), {
    raw: {
      width: WIDTH,
      height: HEIGHT,
      channels: 1,
    },
  })
);
console.log(`Marked ${randomStars.length} stars!`);
console.log("Creating tunnels...");
createTunnels(bitmap, randomStars);
ensureTunnels(bitmap, randomStars);
console.log(`Created ${tunnelCount} tunnels!`);
cliqueCache = {}
randomStars.forEach((star) => getClique(star)); // build cache
let a = new Set(Object.values(cliqueCache))
const resultingRaw = bitmapToRaw(bitmap, randomStars);
await saveAsPng(
  "3.png",
  sharp(resultingRaw, {
    raw: {
      width: WIDTH,
      height: HEIGHT,
      channels: 1,
    },
  })
);
console.log("Picking homes for each race...");
pickRacesStar(randomStars);
console.log("Picked!");
console.log("Generating SCN file...");
const scenario = generateScenario(randomStars);
// noinspection JSUnresolvedVariable
fs.writeFileSync(
  `${SCENARIO_NAME}.scn`,

  Iconv.default.encode(scenario, "win1251")
);
console.log("Generated!");
console.log("Done!");
