import {
  HEIGHT,
  MAX_PLANETS_PRE_STAR,
  NEUTRAL,
  PLANET_COLORS,
  PLANET_QUALITY,
  PLANET_TYPES,
  PREFIXES,
  RACES,
  SCALING_FACTOR,
  SCENARIO_NAME,
  SUFFIXES,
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
 * @param {string} name
 * @param {string} engName
 * @returns {string}
 * @constructor
 */
export const Scenario = (name, engName) => `[Scenario]
Description "${name}" "${engName}"
Time 0 0 0 0 0
${RACES.map((race) => `allow ${race}`).join("\n")}`;

/**
 * @param {Star[]} stars
 * @returns {string}
 */
export const Stars = (stars) => `Rename [Stars]
${stars
  .map((star) => {
    const planets = arrayOfSize(
      Math.ceil(Math.random() * MAX_PLANETS_PRE_STAR),
    );
    return `star "${star.name}"
  ${getPlanetType()}
  coord ${scaleCoords([star.x, star.y]).join(", 0, ")}

  visited "${star.owner}"
  ${planets
    .map(
      (_, i) =>
        `planet "${
          i === 0 && star.owner !== NEUTRAL
            ? "Богатая"
            : PLANET_QUALITY[Math.floor(Math.random() * PLANET_QUALITY.length)]
        }", ${(i % 4) + 1}, "${i ? NEUTRAL : star.owner}"`,
    )
    .join("\n  ")}
end`;
  })
  .join("\n\n")}`;

/**
 * @param {Star[]} stars
 * @returns {string}
 */
export const Tonnels = (stars) => `
[Tonnels]
${stars
  .map((star) =>
    [...star.tunnels]
      .map(
        (otherStar) =>
          `connect "${star.name}", "${otherStar.name}", ${distance(
            scaleCoords([star.y, star.x]),
            scaleCoords([otherStar.y, otherStar.x]),
          ).toFixed(0)}`,
      )
      .join("\n"),
  )
  .join("\n")}
`;

export const Relations = `[Relations]${RACES.map(
  (race) => `
race "${race}"
  enemies
  allies "${race}"
  partners "${race}"
end`,
).join("\n")}

[Globals]
PlayerRace "${RACES[Math.floor(Math.random() * RACES.length)]}"

[Settings]
Settings 2
Scale 0.100000
Offset 256 256
Select NULL
FixMin 0
Luck 0 0 0 0 0 0 0 0 0
`;

/**
 * @returns {string}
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
    name = `${prefix} ${suffix}`;
  } while (namesUsed.has(name));
  namesUsed.add(name);
  return name;
}

/**
 * @returns {string}
 */
export function getPlanetType() {
  const type = PLANET_TYPES[Math.floor(Math.random() * PLANET_TYPES.length)];
  const color = PLANET_COLORS[Math.floor(Math.random() * PLANET_COLORS.length)];

  return `type "${color} ${type}"`;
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
 * @param {Star[]} stars
 * @returns {string}
 */
export function generateScenario(stars) {
  return (
    Scenario(SCENARIO_NAME, SCENARIO_NAME) +
    "\n\n" +
    Stars(stars) +
    "\n\n" +
    Tonnels(stars) +
    "\n\n" +
    Relations
  );
}
