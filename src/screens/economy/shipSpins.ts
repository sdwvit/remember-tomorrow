import { assetUrl } from "../../resources/assetUrl";

// The economy screen's turning hull previews (tools/assets/web_ship_spins.py -> public/json/economy/ships.json + public/ui/economy/ships/<set>.png),
// not the battle sprites: the native table at 0x4e1690 is 9 races x 11 hull types, drawn as DAT_0050a778[race * 11 + type] by the design window (004290c0).
// A set is a strip of 64 frames side by side, cropped to one common w x h box.
type Spins = {
  table: string[];
  sets: Record<string, { w: number; h: number; frames: number }>;
};
export type ShipSpin = { url: string; w: number; h: number; frames: number };

const RACES = 9;
const TYPES = 11;
let spins: Spins | null = null;
let loading: Promise<void> | null = null;
export const shipSpinsReady = (): Promise<void> =>
  (loading ??= fetch(assetUrl("/json/economy/ships.json"))
    .then((r) => r.json())
    .then(
      (s: Spins) => {
        spins = s && Array.isArray(s.table) ? s : { table: [], sets: {} };
      },
      () => {
        spins = { table: [], sets: {} };
      },
    ));

/** The preview of a body (race * 16 + hull type), null while loading or when there is none. A race past the table (the platform body 152 = race 9) takes race 0's row: types 9 and 10 are the same in every row. */
export const shipSpinOf = (bodyId: number): ShipSpin | null => {
  if (!spins) {
    void shipSpinsReady();
    return null;
  }
  const race = Math.floor(bodyId / 16);
  const type = bodyId % 16;
  if (type >= TYPES) {
    return null;
  }
  const name = spins.table[(race < RACES ? race : 0) * TYPES + type];
  const set = name ? spins.sets[name] : undefined;
  return name && set ? { url: assetUrl(`/ui/economy/ships/${name}.png`), w: set.w, h: set.h, frames: set.frames } : null;
};
