// What a ship design contributes to a tactical battle: the numbers 0045bcc0 copies from the design record into the ship record.
// It is filled from a freshly made DesignRecord (ai/createDesign, toShipDesign).
import type { Design } from "../../ships/designs";
import type { DesignRecord } from "../ai/createDesign";
import { EQUIP_WEAPON, EQUIPMENT, WEAPON_IMPULSE, WEAPON_ROCKET, type EquipItem } from "../ai/equip";

/** One turret of a design (the 0x18-byte slot record at design +0x80). */
export type WeaponMount = {
  /** Index of the nearest hull turret slot of the same layer (where on the hull the turret sits). */
  hullSlot: number;
  damage: number;
  damage2: number;
  range: number;
  range2: number;
  /** Projectile speed. */
  speed: number;
  /** Ticks between shots. */
  reload: number;
  /** Rounds per launcher for rockets, otherwise weapons in the turret (1..5). */
  count: number;
  arcA: number;
  arcB: number;
  /** Weapon kind byte (design slot +0x13). */
  weaponKind: number;
  bolts?: number;
  boltOffset?: EquipItem["boltOffset"];
  scatter?: boolean;
  multiply?: boolean;
  homing?: boolean;
  /** The weapon's catalogue name (the fleet info card lists it); absent when the catalogue has no match. */
  weaponName?: string;
  /** The hull class the weapon is made for (its catalogue forClass: its look differs by class); absent when unknown. */
  weaponClass?: number;
  /** The weapon's shot sound (equip CWReg Sound, played at each shot: 00471f50 / 00465090); absent = silent. */
  sound?: string;
  /** The weapon's second sound (CWReg Sound1: a rocket's flight end / MIRV split 00465450, a bolt's stage end 0047fb10); absent = silent. */
  sound1?: string;
  /** Warheads a rocket splits into at the end of its flight (weapon type +0xec, Components; 00465450 -> 00465170); absent = 1. */
  warheads?: number;
  /** The projectile's half size in native units (CWReg HalfX / HalfY, bolt +0x3c / +0x40); absent = 0. */
  halfX?: number;
  halfY?: number;
};

export type DesignCombat = {
  /** Design +0x44: the engine speed before the /10 of 0045bcc0. */
  hullPoints: number;
  /** Design +0x48: armour value (health in the AI's design record). */
  armour: number;
  /** Design +0x4c: shield strength, +0x50: frames between shield recharges, +0x54: shield points one recharge returns, +0x58: chance a rocket bypasses the shield (0..1). */
  shield: number;
  shieldInterval: number;
  shieldReload: number;
  shieldPass: number;
  /** Design +0x30: ship speed (3 * the equipment value). */
  speed: number;
  mounts: WeaponMount[];
};

/** The catalogue numbers a mount carries besides the slot record: sounds, warheads, projectile size. */
export const weaponExtras = (w: EquipItem): Partial<WeaponMount> => ({
  ...(w.homing ? { homing: true } : {}),
  ...(w.sound ? { sound: w.sound } : {}),
  ...(w.sound1 ? { sound1: w.sound1 } : {}),
  ...(w.kind === WEAPON_IMPULSE ? {
    bolts: w.components ?? 1,
    boltOffset: w.boltOffset,
    scatter: w.behType2 === 3,
    multiply: w.behType === 5,
  } : {}),
  ...(w.kind === WEAPON_ROCKET && (w.components ?? 1) > 1 ? { warheads: w.components } : {}),
  ...(w.halfX === undefined ? {} : { halfX: w.halfX }),
  ...(w.halfY === undefined ? {} : { halfY: w.halfY }),
});

export const combatOfRecord = (r: DesignRecord): DesignCombat => ({
  hullPoints: r.f44,
  armour: r.health,
  shield: r.shields,
  shieldInterval: r.shieldInterval,
  shieldReload: r.shieldReload,
  shieldPass: r.shieldPass,
  speed: r.f30,
  mounts: r.slots.map((s) => ({
    hullSlot: s.closest,
    damage: s.damage,
    damage2: s.damage2,
    range: s.range,
    range2: s.range2,
    speed: s.speed,
    reload: s.reload,
    count: s.count,
    arcA: s.arcA,
    arcB: s.arcB,
    weaponKind: s.kindByte,
    weaponName: s.weapon.name,
    weaponClass: s.weapon.forClass,
    ...weaponExtras(s.weapon),
  })),
});

const weaponOf = (tech: string, forClass: number) =>
  EQUIPMENT.find((e) => e.class === EQUIP_WEAPON && e.tech === tech && e.forClass === forClass);

/** The slot letters of game/ships/designs.ts follow the read order of the record: a closest, b damage, c damage2, d range, e range2, f speed, g arcA, h kind byte, i reload, j count, k arcB. */
export const combatOfNativeDesign = (d: Design): DesignCombat => ({
  hullPoints: d.body[1],
  armour: d.body[2],
  shield: d.body[3],
  shieldInterval: d.s50,
  shieldReload: d.s54,
  shieldPass: d.s58,
  speed: d.tail.w30,
  mounts: d.slots.map((s) => {
    const w = s.ref ? weaponOf(s.ref.tech, s.ref.forClass) : undefined;
    return {
    hullSlot: s.a,
    damage: s.b,
    damage2: s.c,
    range: s.d,
    range2: s.e,
    speed: s.f,
    reload: s.i,
    count: s.j,
    arcA: s.g,
    arcB: s.k,
    weaponKind: s.h,
    weaponName: w?.name,
    weaponClass: s.ref?.forClass,
    ...(w ? weaponExtras(w) : {}),
    };
  }),
});
