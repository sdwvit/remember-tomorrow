// The hull table of Remember.exe (94 original records plus generated hulls) as exported by tools/assets/design_data.py to public/json/design/hulls.json, and hull lookups.
// A body id is `raceNibble*16 + size step`: the design files and the hull table both use it. Race letters: D, E, G, L, M, S, U, V, Z (the nine races), SP = special bodies, PL = planet bases.
export interface Hull {
  /** body id as the design files write it */
  id: number;
  /** cells file name (lower case), e.g. "d1.json" */
  cells: string;
  /** race letter of the file name */
  race: string;
  /** size step 1..9 (file name digit; "p" / "" for the special and planet bodies) */
  step: string;
  raceIndex: number;
  layers: number;
  gridW: number;
  gridH: number;
  /** PICTURE.PKG names, one per layer */
  pictures: string[];
  /** picture size in pixels */
  pic: [number, number];
  cost: number;
}

export const parseHulls = (json: string): Hull[] => JSON.parse(json) as Hull[];
export const hullById = (hulls: Hull[], id: number) => hulls.find((h) => h.id === id);

/** The native ship class (body type number 0..10) names, in native order (see WIDTH_OF_TYPE in screens/battle/hullSprites.ts). */
export const BODY_TYPE_NAMES = [
  "Fighter",
  "Interceptor",
  "Heavy Fighter",
  "Assault Shuttle",
  "Corvette",
  "Light Cruiser",
  "Heavy Cruiser",
  "Battlecruiser",
  "Dreadnought",
  "Combat Satellite",
  "Orbital Platform",
] as const;

/** Ship size classes by ship class index (0 = smallest hull class), the words the game uses for them. */
export const SHIP_CLASSES = ["satellite", "platform", "small", "large", "very large", "gigantic"] as const;
export type ShipClass = (typeof SHIP_CLASSES)[number];
