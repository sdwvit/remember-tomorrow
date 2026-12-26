import { describe, expect, it } from "vitest";
import {
  EQUIPMENT,
  EQUIP_ARMOUR,
  EQUIP_ENGINE,
  EQUIP_GENERATOR,
  EQUIP_SHIELD,
  EQUIP_SPECIAL,
  EQUIP_WEAPON,
  equipOfClass,
  equipFromJson,
  findEquip,
  WEAPON_LASER,
} from "../../../../src/game/engine/ai/equip";

describe("equipment catalogue (generated from game/equip.all)", () => {
  it("has the record counts of the file", () => {
    expect(EQUIPMENT.length).toBe(235);
    expect(equipOfClass(EQUIP_WEAPON).length).toBe(108);
    expect(equipOfClass(EQUIP_ARMOUR).length).toBe(33);
    expect(equipOfClass(EQUIP_ENGINE).length).toBe(25);
    expect(equipOfClass(EQUIP_GENERATOR).length).toBe(24);
    expect(equipOfClass(EQUIP_SHIELD).length).toBe(20);
    expect(equipOfClass(EQUIP_SPECIAL).length).toBe(25);
  });

  it("uses behaviour 1 for rocket guidance and reserves MultiplyHoming for bolts", () => {
    const guided = (flag: string, behType: number) => equipFromJson({
      kind: "WEAPON", name: "Test", power: 0, weight: 0, forClass: 1, tech: "",
      cells: "Standart", resReq: [], shadow: "", shadowPx: [10, 10],
      flags: [flag], behType, stats: { Homing: 1 },
    }).homing;
    expect(guided("ROCKET", 0)).toBeFalsy();
    expect(guided("ROCKET", 1)).toBe(true);
    expect(guided("ROCKET", 5)).toBeFalsy();
    expect(guided("IMPULSE", 5)).toBe(true);
  });

  it("reads the first Laser as the parsers do", () => {
    const laser = findEquip(EQUIP_WEAPON, "Laser", 1)!;
    expect(laser.kind).toBe(WEAPON_LASER);
    expect([
      laser.powerCons,
      laser.weight,
      laser.range,
      laser.damage,
      laser.reload,
      laser.speed,
    ]).toEqual([-25, 7, 450, 1, 15, 3000]);
    expect(laser.resReq[1]).toBeCloseTo(0.08, 6);
    expect(Math.fround(laser.resReq[1])).toBe(laser.resReq[1]);
    expect(laser.acaf).toBe(0);
  });

  it("keeps the later of RocketsPass / RocketsPassOld", () => {
    const s = findEquip(EQUIP_SHIELD, "Nuclear shield", 1)!;
    expect(s.rocketsPass).toBe(Math.fround(0.8));
    expect([s.damageCapacity, s.reloadInterval, s.reloadValue]).toEqual([
      10, 25, 1,
    ]);
  });

  it("derives sizes in cells from the SHADOW sprite (px / 10, rounded half up)", () => {
    for (const e of EQUIPMENT) {
      expect(e.cellsWH[0]).toBe(Math.floor(e.shadowPx[0] / 10 + 0.5));
      expect(e.cellsWH[1]).toBe(Math.floor(e.shadowPx[1] / 10 + 0.5));
    }
  });
});
