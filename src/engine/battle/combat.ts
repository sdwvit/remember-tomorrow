// What a ship design contributes to a tactical battle: the numbers 0045bcc0 copies from the design record into the ship record.
// It is filled from a freshly made DesignRecord (ai/createDesign, toShipDesign).
import type { Design } from "../../game/designs";
import type { DesignRecord } from "../ai/createDesign";
import { EQUIP_WEAPON, EQUIPMENT } from "../ai/equip";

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
  /** Weapons in the turret (1..5). */
  count: number;
  arcA: number;
  arcB: number;
  /** Weapon kind byte (design slot +0x13). */
  weaponKind: number;
  /** The weapon's catalogue name (the fleet info card lists it); absent when the catalogue has no match. */
  weaponName?: string;
  /** The hull class the weapon is made for (its catalogue forClass: its look differs by class); absent when unknown. */
  weaponClass?: number;
  /** The weapon's shot sound (equip CWReg Sound, played at each shot: 00471f50 / 00465090); absent = silent. */
  sound?: string;
};

export type DesignCombat = {
  /** Design +0x44: the hit points before the /10 of 0045bcc0. */
  hullPoints: number;
  /** Design +0x48: armour value (health in the AI's design record). */
  armour: number;
  /** Design +0x4c: shield strength, +0x50: ticks between shield recharges, +0x58: share of damage that passes the shield (0..1). */
  shield: number;
  shieldInterval: number;
  shieldPass: number;
  /** Design +0x30: ship speed (3 * the equipment value). */
  speed: number;
  mounts: WeaponMount[];
};

export const combatOfRecord = (r: DesignRecord): DesignCombat => ({
  hullPoints: r.f44,
  armour: r.health,
  shield: r.shields,
  shieldInterval: r.shieldInterval,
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
    ...(s.weapon.sound ? { sound: s.weapon.sound } : {}),
  })),
});

const weaponOf = (tech: string, forClass: number) =>
  EQUIPMENT.find((e) => e.class === EQUIP_WEAPON && e.tech === tech && e.forClass === forClass);

/** The slot letters of game/designs.ts follow the read order of the record: a closest, b damage, c damage2, d range, e range2, f speed, g arcA, h kind byte, i reload, j count, k arcB. */
export const combatOfNativeDesign = (d: Design): DesignCombat => ({
  hullPoints: d.body[1],
  armour: d.body[2],
  shield: d.body[3],
  shieldInterval: d.s50,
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
    ...(w?.sound ? { sound: w.sound } : {}),
    };
  }),
});
