import type { BattleHullClass, BattleShip } from "../../game/engine/battle/types";
import { assetUrl } from "../../resources/assetUrl";

// The game's isometric battle sprites (tools/assets/web_battle_ships.py -> public/json/battle/ships/manifest.json + one sheet per set).
// A sheet is 8 x 8 frames, row-major, 64 headings (frame 0 faces +y, 16 right, 32 up, 48 left), anchor = frame centre; a set is one body at one zoom column.
type Set = {
  file: string;
  w: number;
  h: number;
  frames: number;
  cols: number;
  zoom: number;
};
type Manifest = {
  bodies: Record<string, Record<string, string>>;
  sets: Record<string, Set>;
  zoomOfColumn: number[];
};
export type Sprite = {
  img: CanvasImageSource;
  w: number;
  h: number;
  cols: number;
  frames: number;
  zoom: number;
}; // w x h = one frame; zoom = the battle zoom the frame was drawn for

let manifest: Manifest | null = null;
let loading: Promise<void> | null = null;
const load = () =>
  (loading ??= fetch(assetUrl("/json/battle/ships/manifest.json"))
    .then((r) => r.json())
    .then(
      (m: Manifest) => {
        manifest = m && m.bodies ? m : { bodies: {}, sets: {}, zoomOfColumn: [] };
      },
      () => {
        manifest = { bodies: {}, sets: {}, zoomOfColumn: [] };
      },
    ));

// Until every battle ship carries its design's bodyId: the type number a hull class usually is (a guess, not native).
const GUESS_TYPE: Record<BattleHullClass, number> = {
  fighter: 0,
  frigate: 1,
  defender: 4,
  cruiser: 5,
  carrier: 7,
  base: 8,
};
/** The body to draw: the design's own, else race * 16 + a guessed type. Types 9 (combat satellite) and 10 (orbital platform) have one sheet for every
 * race, filed under race 9: S94xx (body 148) and S98xx (body 152). */
export const SATELLITE_BODY = 9 * 16 + 4;
export const PLATFORM_BODY = 9 * 16 + 8;
export const bodyOf = (s: Pick<BattleShip, "race" | "hullClass" | "bodyId">): number => {
  const id = s.bodyId ?? s.race * 16 + GUESS_TYPE[s.hullClass];
  const type = id % 16;
  if (type === 9) {
    return SATELLITE_BODY;
  }
  if (type === 10) {
    return PLATFORM_BODY;
  }
  return id;
};

/** The set of a body for a native zoom `nz` (native units per device pixel, as zoomOfColumn: 0.5 = the finest frames): the column nearest on a log scale among the ones that exist. */
export const setFor = (m: Pick<Manifest, "bodies" | "zoomOfColumn">, body: number, nz: number): string | null => {
  const cols = m.bodies[String(body)];
  if (!cols) {
    return null;
  }
  let best: string | null = null,
    bestD = Infinity;
  for (const c of Object.keys(cols)) {
    const d = Math.abs(Math.log(nz / (m.zoomOfColumn[Number(c)] ?? 1)));
    if (d < bestD) {
      bestD = d;
      best = cols[c];
    }
  }
  return best;
};

const images = new Map<string, HTMLImageElement>();
const wrapped = new Map<string, Sprite>();
/** The sprite of a loaded sheet; `fetch` starts loading it when it has not started. Null while it loads. */
const ready = (name: string, set: Set, fetch: boolean): Sprite | null => {
  const hit = wrapped.get(name);
  if (hit) {
    return hit;
  }
  let img = images.get(name);
  if (!img) {
    if (!fetch || typeof Image === "undefined") {
      return null;
    }
    img = new Image();
    img.src = assetUrl(`/ui/battle/ships/${set.file}`);
    images.set(name, img);
    return null;
  }
  if (!img.complete || img.naturalWidth <= 0) {
    return null;
  }
  const sp = {
    img,
    w: set.w,
    h: set.h,
    cols: set.cols,
    frames: set.frames,
    zoom: set.zoom,
  };
  wrapped.set(name, sp);
  return sp;
};
/** The sprite of a ship at a native zoom `nz` (setFor). While that sheet loads, the body's loaded sheet nearest in zoom stands in (scaled), so a fast
 * zoom never flashes plain dots; null only while the manifest loads, before any sheet of the body has loaded, or when the body has no sheet.
 * `exact`: no stand-in, null until that sheet has loaded (a picture drawn once, as the fleet card's, must not keep a coarser sheet). */
export const spriteOf = (s: BattleShip, nz: number, exact = false): Sprite | null => {
  if (!manifest) {
    void load();
    return null;
  }
  const body = bodyOf(s),
    name = setFor(manifest, body, nz);
  const set = name ? manifest.sets[name] : undefined;
  if (!name || !set) {
    return null;
  }
  const own = ready(name, set, true);
  if (own || exact) {
    return own;
  }
  let best: Sprite | null = null,
    bestD = Infinity;
  for (const [c, other] of Object.entries(manifest.bodies[String(body)] ?? {})) {
    const os = manifest.sets[other];
    const sp = other !== name && os ? ready(other, os, false) : null;
    if (sp) {
      const d = Math.abs(Math.log(nz / (manifest.zoomOfColumn[Number(c)] ?? 1)));
      if (d < bestD) {
        bestD = d;
        best = sp;
      }
    }
  }
  return best;
};

// Native ship widths by body type number (00464470): fighter, interceptor, heavy fighter, assault shuttle, corvette, light cruiser, heavy cruiser, battlecruiser, dreadnought, combat satellite (= corvette), orbital platform (= dreadnought).
const WIDTH_OF_TYPE = [32, 35, 38, 50, 640, 800, 960, 1200, 1760, 640, 1760];
/** A ship's native width (00464470) by its body type. */
export const nativeWidthOf = (s: Pick<BattleShip, "race" | "hullClass" | "bodyId">): number =>
  WIDTH_OF_TYPE[(s.bodyId ?? s.race * 16 + GUESS_TYPE[s.hullClass]) % 16];
/** A ship's radius in field units: the engine's own when it sends one, else the native 2 + width / 64 of its body type (so the drawn size always keeps the class order). */
export const radiusOf = (s: Pick<BattleShip, "race" | "hullClass" | "bodyId" | "radius">): number =>
  s.radius ?? 2 + nativeWidthOf(s) / 64;

/** The biggest sheet of a body (a preview turns it frame by frame), null while the manifest loads or when the body has none; the body maps as in `bodyOf`. */
export const bodySheet = (bodyId: number): { file: string; w: number; h: number; cols: number; frames: number } | null => {
  if (!manifest) {
    void load();
    return null;
  }
  const type = bodyId % 16;
  let id = bodyId;
  if (type === 9) {
    id -= 5;
  } else if (type === 10) {
    id -= 3;
  }
  let best: Set | undefined;
  for (const name of Object.values(manifest.bodies[String(id)] ?? {})) {
    const set = manifest.sets[name];
    if (set && (!best || set.w > best.w)) {
      best = set;
    }
  }
  return best ?? null;
};
export const spritesReady = (): Promise<void> => load();
