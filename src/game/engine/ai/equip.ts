// Equipment catalogue read by the AI design generator (00406240 and helpers).
// Data: public/json/design/equip.json (game/equip.all), the file the Constructor shows, read the way the native loader 0041b290 and the per-class
// parsers 0041bc90 / 0041f200 / 0041feb0 / 004200c0 / 00420420 / 00420af0 read it (equipFromJson). The file also carries what the text does not
// say: the SHADOW picture size, the size in cells where it is not the picture's in tens, the native behType / acaf words and the mount class.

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
export const SPECIAL_SATELLITE_BAY = 5;
export const equipmentResearch = (tech: string) => tech === "SCSATBAY" ? "SCCOLONY" : tech;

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
  /** the SHADOW picture */
  shadow: string;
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
  /** The shot sound's name (CWReg Sound; public/audio/sfx/weapons/<sound>.ogg); absent = silent. */
  sound?: string;
  /** CWReg Sound1: played when a rocket's flight ends (a MIRV splits, 00465450) or a bolt's first stage ends (0047fb10); absent = silent. */
  sound1?: string;
  /** CWReg HalfX / HalfY: the projectile's half size in native units (a bolt's box, 0047f9f0). */
  halfX?: number;
  halfY?: number;
  weightCapacity?: number | null;
  behType?: number;
  components?: number;
  homing?: boolean;
  behType2?: number;
  /** CWReg OffY Form: initial forward offset, step and repeat period. */
  boltOffset?: [number, number, number];
  acaf?: number | null;
  /** A loadout's mount class: the class of the smallest turret or pylon of its hull class that takes it (computed by the equip.json generator; not native) */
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

/** One record of public/json/design/equip.json (the fields the engine reads). */
export interface EquipJson {
  kind: "WEAPON" | "ENGINE" | "GENERATOR" | "ARMOUR" | "SHIELD" | "SPECIAL";
  name: string;
  power: number;
  weight: number;
  forClass: number;
  tech: string;
  cells: string;
  resReq: number[];
  shadow: string;
  flags: string[];
  stats?: Record<string, number | null>;
  shadowPx: [number, number];
  /** only where it is not the SHADOW size in tens, rounded up */
  cellsWH?: [number, number];
  behType?: number;
  acaf?: number;
  mountClass?: number;
  /** CWReg Sound: the weapon's shot sound (game/SOUND/<sound>.wav, played at each shot: weapon type +0x184, 00450710). */
  sound?: string;
  /** CWReg Sound1: the second sound (weapon type +0x186: 00465450 rocket end / MIRV split, 0047fb10 bolt stage end). */
  sound1?: string;
}

const CLASS_OF = { WEAPON: 1, ENGINE: 2, GENERATOR: 3, ARMOUR: 4, SHIELD: 5, SPECIAL: 6 } as const;
const CELLS_TYPES = ["None", "Standart", "Engine", "Weapons360", "WeaponsLug0", "WeaponsLeft90", "WeaponsRight90"];
const WEAPON_KINDS: Record<string, number> = { LASER: WEAPON_LASER, IMPULSE: WEAPON_IMPULSE, ROCKET: WEAPON_ROCKET, TURRET: WEAPON_TURRET };
const SPECIAL_KINDS: Record<string, number> = {
  HANGAR: SPECIAL_HANGAR,
  SCANNER: SPECIAL_SCANNER,
  FUEL: SPECIAL_FUEL,
  COLONY: SPECIAL_COLONY,
  SATELLITE_BAY: SPECIAL_SATELLITE_BAY,
  DESCENT: SPECIAL_DESCENT,
};

/** The native record of one equip.json item: floats as the loader stores them (float32), absent stats as its defaults. */
export const equipFromJson = (j: EquipJson): EquipItem => {
  const s = j.stats ?? {};
  const stat = (k: string): number | null => s[k] ?? null;
  const f32 = (v: number | null) => (v === null ? null : Math.fround(v));
  const [w, h] = j.shadowPx;
  const cls = CLASS_OF[j.kind];
  const item: EquipItem = {
    class: cls,
    name: j.name,
    powerCons: Math.fround(j.power),
    weight: Math.fround(j.weight),
    forClass: j.forClass,
    tech: j.tech,
    cellsType: CELLS_TYPES.indexOf(j.cells),
    resReq: j.resReq.map(Math.fround),
    shadow: j.shadow,
    shadowPx: j.shadowPx,
    cellsWH: j.cellsWH ?? [Math.ceil(w / 10), Math.ceil(h / 10)],
  };
  const kindOf = (kinds: Record<string, number>) => kinds[j.flags.find((f) => f in kinds) ?? ""];
  if (cls === EQUIP_WEAPON) {
    const kind = kindOf(WEAPON_KINDS);
    Object.assign(item, {
      kind,
      range: stat("Range") ?? 0,
      damage: stat("Damage") ?? 0,
      reload: stat("ReloadTime") ?? 0,
      speed: stat("Speed") ?? 0,
      range2: stat("Range2") ?? 0,
      damage2: stat("Damage2") ?? 0,
      angleRange: stat("AngleRange"),
      rangeEnhancement: stat("RangeEnhancement"),
      speedEnhancement: stat("SpeedEnhancement"),
      weightCapacity: f32(stat("WeightCapacity")),
      behType: j.behType ?? 0,
      ...(stat("BehType2") ? { behType2: stat("BehType2") } : {}),
      ...(j.flags.includes("IMPULSE") ? {
        boltOffset: [stat("OffY") ?? 0, stat("OffYStep") ?? 0, stat("OffYPeriod") ?? 1],
      } : {}),
      // equip.all encodes guidance in BehType: Homing (1) or MultiplyHoming (5).
      ...(j.behType === 1 || (kind === WEAPON_IMPULSE && j.behType === 5) ? { homing: true } : {}),
      components: stat("Components") ?? 1,
      acaf: j.acaf ?? null,
      ...(j.mountClass === undefined ? {} : { mountClass: j.mountClass }),
      ...(j.sound ? { sound: j.sound } : {}),
      ...(j.sound1 ? { sound1: j.sound1 } : {}),
      ...(stat("HalfX") === null ? {} : { halfX: stat("HalfX") as number }),
      ...(stat("HalfY") === null ? {} : { halfY: stat("HalfY") as number }),
    });
  } else if (cls === EQUIP_ENGINE) {
    item.output = stat("Output") ?? undefined;
  } else if (cls === EQUIP_ARMOUR || cls === EQUIP_SHIELD) {
    const pass = stat("RocketsPass") ?? stat("RocketsPassOld");
    Object.assign(item, {
      damageCapacity: f32(stat("DamageCapacity")),
      ...(cls === EQUIP_SHIELD ? { reloadInterval: stat("ReloadInterval"), reloadValue: stat("ReloadValue") } : {}),
      ...("RocketsPass" in s || "RocketsPassOld" in s ? { rocketsPass: f32(pass) } : {}),
    });
  } else if (cls === EQUIP_SPECIAL) {
    Object.assign(item, { kind: kindOf(SPECIAL_KINDS), value: stat("Capacity") ?? stat("Range") });
  }
  return item;
};

/** The equipment, filled from equip.json by setEngineData (engine/data.ts). */
export const EQUIPMENT: EquipItem[] = [];
export const setEquipment = (items: readonly EquipJson[]): void => {
  EQUIPMENT.splice(0, EQUIPMENT.length, ...items.map(equipFromJson));
};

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
