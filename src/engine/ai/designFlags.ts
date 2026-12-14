/** The option sets of the design builder: what a design (00406240 `code`) is built for, and what a turret weapon is scored for (00405a90 `flags`). Native packs both into bit fields; here each flag has a name. */

export type DesignTrait =
  | "rocket"
  | "enginesFirst"
  | "shield"
  | "turretsFirst"
  | "damage2"
  | "reload"
  | "pierce"
  | "scanner"
  | "bigBudget";
export type DesignTraits = ReadonlySet<DesignTrait>;

export type WeaponTrait =
  | "rocket"
  | "laserOnly"
  | "speed"
  | "rangePow"
  | "damage2"
  | "reload2"
  | "pierce"
  | "acaf";
export type WeaponTraits = ReadonlySet<WeaponTrait>;

const DESIGN_BITS: readonly [number, DesignTrait][] = [
  [1, "rocket"],
  [2, "enginesFirst"],
  [4, "shield"],
  [8, "turretsFirst"],
  [0x10, "damage2"],
  [0x20, "reload"],
  [0x40, "pierce"],
  [0x80, "scanner"],
  [0x200, "bigBudget"],
];

const WEAPON_BITS: readonly [number, WeaponTrait][] = [
  [1, "rocket"],
  [2, "laserOnly"],
  [4, "speed"],
  [8, "rangePow"],
  [0x10, "damage2"],
  [0x20, "reload2"],
  [0x40, "pierce"],
  [0x80, "acaf"],
];

/** Native bit-field form -> traits (the native call table, golden traces and tests speak numbers). */
export const designTraitsOfCode = (code: number): Set<DesignTrait> =>
  new Set(DESIGN_BITS.filter(([bit]) => (code & bit) !== 0).map(([, t]) => t));
export const weaponTraitsOfFlags = (flags: number): Set<WeaponTrait> =>
  new Set(WEAPON_BITS.filter(([bit]) => (flags & bit) !== 0).map(([, t]) => t));

export const designTraits = (...names: DesignTrait[]): Set<DesignTrait> =>
  new Set(names);
export const weaponTraits = (...names: WeaponTrait[]): Set<WeaponTrait> =>
  new Set(names);
/** Traits -> native `code` word (golden-trace comparisons). */
export const designCodeOfTraits = (traits: DesignTraits): number =>
  DESIGN_BITS.reduce(
    (code, [bit, t]) => (traits.has(t) ? code | bit : code),
    0,
  );
