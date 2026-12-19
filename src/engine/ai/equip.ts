// Equipment catalogue read by the AI design generator (00406240 and helpers).
// Data: src/engine/data/equip.json, generated from game/equip.all by src/engine/fixtures/gen_equip.py (a 1:1 reading of the native loader 0041b290
// and the per-class parsers 0041bc90 / 0041f200 / 0041feb0 / 004200c0 / 00420420 / 00420af0; every field carries its native record offset there).
import equipJson from "../data/equip.json";

/** Record class, +0x80 (factory 0041acd0). */
export const EQUIP_WEAPON = 1;
export const EQUIP_ENGINE = 2;
export const EQUIP_GENERATOR = 3;
export const EQUIP_ARMOUR = 4;
export const EQUIP_SHIELD = 5;
export const EQUIP_SPECIAL = 6;

/** Weapon kind, +0xdc (constants defined by 0041af00). */
export const WEAPON_LASER = 0;
export const WEAPON_IMPULSE = 1;
export const WEAPON_ROCKET = 100;
export const WEAPON_TURRET = 200;

/** Special kind, +0xb0. */
export const SPECIAL_HANGAR = 0;
export const SPECIAL_SCANNER = 1;
export const SPECIAL_FUEL = 2;
export const SPECIAL_COLONY = 3;
export const SPECIAL_DESCENT = 4;

export interface EquipItem {
  /** +0x80 */
  class: number;
  /** +0x04 */
  name: string;
  /** +0x68 (negative = consumes) */
  powerCons: number;
  /** +0x70 */
  weight: number;
  /** +0x78: hull class it fits */
  forClass: number;
  /** +0x60: name of the tech that unlocks it */
  tech: string;
  /** +0xa8: index into None, Standart, Engine, Weapons360, WeaponsLug0, WeaponsLeft90, WeaponsRight90 */
  cellsType: number;
  /** +0x28..+0x50 */
  resReq: number[];
  /** +0x58 / +0x5c: pixel size of the SHADOW picture */
  shadowPx: [number, number];
  /** +0x10 / +0x14: size in cells */
  cellsWH: [number, number];
  // weapon
  kind?: number;
  range?: number;
  damage?: number;
  reload?: number;
  speed?: number;
  range2?: number;
  damage2?: number;
  angleRange?: number | null;
  rangeEnhancement?: number | null;
  speedEnhancement?: number | null;
  weightCapacity?: number | null;
  behType?: number;
  components?: number;
  acaf?: number | null;
  /** A loadout's mount class: the class of the smallest turret or pylon of its hull class that takes it (gen_equip.py add_mount_classes; not native) */
  mountClass?: number;
  // engine
  output?: number;
  // armour / shield
  damageCapacity?: number;
  reloadInterval?: number;
  reloadValue?: number;
  rocketsPass?: number | null;
  // special: Range (scanner) or Capacity (hangar, fuel)
  value?: number | null;
}

export const EQUIPMENT = equipJson as unknown as EquipItem[];

/** The fuel the fitted tanks hold (the Constructor's "Fuel tank volume"): the sum of the fuel specials' value. */
export const fuelOf = (items: readonly { tech: string; forClass: number }[]): number => {
  let sum = 0;
  for (const it of items) {
    const e = EQUIPMENT.find((q) => q.class === EQUIP_SPECIAL && q.tech === it.tech && q.forClass === it.forClass);
    if (e?.kind === SPECIAL_FUEL) {
      sum += e.value as number;
    }
  }
  return sum;
};

/** The fuel the tanks in an item list hold (fuelOf for the items themselves, as a design record keeps them). */
export const fuelOfItems = (items: readonly EquipItem[]): number =>
  items.reduce((sum, e) => sum + (e.class === EQUIP_SPECIAL && e.kind === SPECIAL_FUEL ? (e.value as number) : 0), 0);

export const equipOfClass = (cls: number): EquipItem[] => EQUIPMENT.filter((e) => e.class === cls);

/** 0041ac00 style lookup by name for a hull class (the file lists one record per class under the same name). */
export const findEquip = (cls: number, name: string, forClass: number): EquipItem | undefined =>
  EQUIPMENT.find((e) => e.class === cls && e.name === name && e.forClass === forClass);
