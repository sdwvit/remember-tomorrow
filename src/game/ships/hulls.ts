// The hull table of Remember.exe (94 original records plus generated hulls) as exported by tools/assets/design_data.py to public/json/design/hulls.json, and hull lookups.
// A body id is `raceNibble*16 + size step`: the design files and the hull table both use it. Race letters: D, E, G, L, M, S, U, V, Z (the nine races), SP = special bodies, PL = planet bases.
export interface HullAdjustment {
  x?: number;
  y?: number;
  scaleX?: number;
  scaleY?: number;
}

export interface Hull {
  /** Per deck, relative to the grid-sized image. Offsets in native pixels, scaling about the top left. */
  adjustments?: HullAdjustment[];
  /** body id as the design files write it */
  id: number;
  /** Cell map filename, e.g. "Drils-Fighter.json" */
  cells: string;
  /** Original CELLINFO race letter */
  race: string;
  /** size step 1..9 (original filename digit; "p" / "l" for the special and planet bodies) */
  step: string;
  raceIndex: number;
  layers: number;
  gridW: number;
  gridH: number;
  /** Designer sprite stems (Race-ShipClass-DeckNum, starting at 1), one per layer */
  pictures: string[];
  /** picture size in pixels */
  pic: [number, number];
  cost: number;
}

export const parseHulls = (json: string): Hull[] => JSON.parse(json) as Hull[];
export const hullById = (hulls: Hull[], id: number) => hulls.find((h) => h.id === id);

// Native ship widths by body type number (00464470): fighter, interceptor, heavy fighter, assault shuttle, corvette, light cruiser, heavy cruiser, battlecruiser, dreadnought, combat satellite (= corvette), orbital platform (= dreadnought).
export const WIDTH_OF_TYPE = [32, 35, 38, 50, 640, 800, 960, 1200, 1760, 640, 1760];

/** The native ship class (body type number 0..10) names, in native order (see WIDTH_OF_TYPE). */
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
