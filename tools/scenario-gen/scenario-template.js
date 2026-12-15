import {
  HEIGHT,
  MAX_PLANETS_PRE_STAR,
  NEUTRAL,
  PLANET_COLORS,
  PLANET_QUALITY,
  PLANET_TYPES,
  PREFIXES,
  PREFIXES_EN,
  RACES,
  SCALING_FACTOR,
  SCENARIO_NAME,
  SUFFIXES,
  SUFFIXES_EN,
  WIDTH,
} from "./consts.js";

const namesUsed = new Set();

/**
 * @param {number} y
 * @param {number} x
 * @returns {number[]}
 */
export function scaleCoords([y, x]) {
  return [
    SCALING_FACTOR * y - (SCALING_FACTOR * HEIGHT) / 2,
    SCALING_FACTOR * x - (SCALING_FACTOR * WIDTH) / 2,
  ];
}

/**
 * @param {number} n
 * @returns {undefined[]}
 */
export function arrayOfSize(n) {
  return Array.from({ length: n }, () => undefined);
}

/**
 * @param {Star[]} stars
 * @returns {object[]}
 */
export const Stars = (stars) =>
  stars.map((star) => {
    const planets = arrayOfSize(Math.ceil(Math.random() * MAX_PLANETS_PRE_STAR));
    const [c0, c1] = scaleCoords([star.x, star.y]);
    return {
      name: star.name,
      type: getPlanetType(),
      coord: [c0, 0, c1],
      visited: [],
      planets: planets.map((_, i) => ({
        type:
          i === 0 && star.owner !== NEUTRAL
            ? "Rich"
            : PLANET_QUALITY[Math.floor(Math.random() * PLANET_QUALITY.length)],
        n: (i % 4) + 1,
        owner: i ? NEUTRAL : star.owner,
      })),
    };
  });

/**
 * @param {Star[]} stars
 * @returns {object[]}
 */
export const Tonnels = (stars) =>
  stars.flatMap((star) =>
    [...star.tunnels].map((otherStar) => ({
      a: star.name.en,
      b: otherStar.name.en,
      cost: Number(
        distance(
          scaleCoords([star.y, star.x]),
          scaleCoords([otherStar.y, otherStar.x]),
        ).toFixed(0),
      ),
    })),
  );

export const Relations = () =>
  RACES.map((race) => ({
    race,
    enemies: [],
    allies: [race],
    partners: [{ race }],
  }));

/**
 * A custom star name, { en, uk } (a stock name would be a plain English key).
 * @returns {{ en: string, uk: string }}
 */
export function getStarName() {
  let name;
  const p = namesUsed.size % PREFIXES.length;
  const s = Math.floor(namesUsed.size / PREFIXES.length);
  if (s >= SUFFIXES.length) {
    throw new Error(
      "Too many stars. Try reducing density, map size, increase RADIUS, or add more names to PREFIXES.",
    );
  }
  do {
    const prefix = PREFIXES[p];
    const suffix = SUFFIXES[s];
    name = { en: `${PREFIXES_EN[p]} ${SUFFIXES_EN[s]}`, uk: `${prefix} ${suffix}` };
  } while (namesUsed.has(name.en));
  namesUsed.add(name.en);
  return name;
}

/**
 * @returns {string}
 */
export function getPlanetType() {
  const type = PLANET_TYPES[Math.floor(Math.random() * PLANET_TYPES.length)];
  const color = PLANET_COLORS[Math.floor(Math.random() * PLANET_COLORS.length)];

  return `${color} ${type}`;
}

/**
 * @param {number[]} v1
 * @param {number[]} v2
 * @returns {number}
 */
export function distance(v1, v2) {
  return Math.sqrt(v1.reduce((sum, xyz, i) => sum + (xyz - v2[i]) ** 2, 0));
}

/**
 * The scenario as a .scn.json object (same shape tools/scenario-gen/scn-to-json.js writes for the original .SCN files).
 * @param {Star[]} stars
 */
export function generateScenario(stars) {
  return {
    description: { en: SCENARIO_NAME, uk: SCENARIO_NAME },
    time: [0, 0, 0, 0, 0],
    allow: [...RACES],
    stars: Stars(stars),
    tunnels: Tonnels(stars),
    relations: Relations(),
    globals: { playerRace: RACES[Math.floor(Math.random() * RACES.length)] },
    settings: {
      Settings: "2",
      Scale: "0.100000",
      Offset: "256 256",
      Select: "NULL",
      FixMin: "0",
      Luck: "0 0 0 0 0 0 0 0 0",
    },
  };
}
