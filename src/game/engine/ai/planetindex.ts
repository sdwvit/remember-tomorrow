// The first planet record of a star in g.planets: what g.planets.findIndex((p) => p.star === star) gives, without scanning the array on every call
// (the AI asks per star while it loops over the stars, which made those loops stars x planets).
import type { Galaxy, PlanetMods, Star } from "./model";

type Index = { length: number; first: Map<Star, number> };

// Built per planet array (the engine sets g.planets once). A length change rebuilds it, and every hit is checked against the array, so a stale entry is never returned.
const indexes = new WeakMap<readonly PlanetMods[], Index>();

const build = (planets: readonly PlanetMods[]): Index => {
  const first = new Map<Star, number>();
  for (let i = 0; i < planets.length; i++) {
    const s = planets[i].star;
    if (!first.has(s)) {
      first.set(s, i);
    }
  }
  const index = { length: planets.length, first };
  indexes.set(planets, index);
  return index;
};

/** g.planets.findIndex((p) => p.star === star): -1 when no planet record points at the star. */
export const firstPlanetIndex = (g: Galaxy, star: Star): number => {
  const planets = g.planets;
  let index = indexes.get(planets);
  if (index === undefined || index.length !== planets.length) {
    index = build(planets);
  }
  const i = index.first.get(star);
  if (i === undefined) {
    return -1; // no record of the star (records do not change stars after the engine set them up)
  }
  if (planets[i].star === star && (i === 0 || !earlier(planets, star, i))) {
    return i;
  }
  // the array changed under the index (a record's star moved): rebuild once and answer from the fresh index
  index = build(planets);
  return index.first.get(star) ?? -1;
};

// is there a record of the star before i? Only the one before is looked at: a star's records are contiguous (model.ts), so a record of the star at i - 1
// means i is not its first one; the full answer comes from the rebuild that follows
const earlier = (planets: readonly PlanetMods[], star: Star, i: number): boolean => planets[i - 1].star === star;
