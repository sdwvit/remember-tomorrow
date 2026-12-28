import { describe, expect, it } from "vitest";
import { EQUIP_WEAPON, equipOfClass, findEquip, WEAPON_TURRET } from "../../../../src/game/engine/ai/equip";
import results from "../../../../src/game/engine/battle/weaponDps.json";
import { hasGroupEffect, simulateDps, simulateGroupDps, testMount } from "../../../../src/game/engine/battle/weaponDps";

const table: Record<string, Record<number, number[]>> = results;
describe("constructor DPS simulations", () => {
  it("covers every weapon and hull class", () => {
    const guns = equipOfClass(EQUIP_WEAPON).filter((w) => w.kind !== WEAPON_TURRET);
    expect(guns).toHaveLength(96);
    for (const gun of guns) {
      expect(table[gun.tech][gun.forClass]).toHaveLength(hasGroupEffect(testMount(gun)) ? 3 : 2);
    }
  });

  it("counts Bozon chains and caps overkill at remaining hull HP", () => {
    const bozon = testMount(findEquip(EQUIP_WEAPON, "Bozon gun", 3)!);
    expect(simulateGroupDps(bozon)).toBe(56);
    expect(simulateGroupDps({ ...bozon, multiply: false })).toBe(8);
    expect(table.SCWBZN[3]).toEqual([12, 12, 56]);
  });

  it("uses the corrected heavy accelerator power costs", () => {
    expect(findEquip(EQUIP_WEAPON, "Heavy Neitrino accelerator", 3)?.powerCons).toBe(-120000);
    expect(findEquip(EQUIP_WEAPON, "Heavy Antineitrino accelerator", 3)?.powerCons).toBe(-150000);
  });

  it.each(["Laser", "Auto blaster", "Antimezon gun", "Nuclear torpedo", "MIRV6/Nuclear warheads"])(
    "%s matches the battle engine",
    (name) => {
      const gun = findEquip(EQUIP_WEAPON, name, 1)!;
      const mount = testMount(gun);
      const measured = ([2, 4] as const).map((type) => Number(simulateDps(mount, type).toFixed(3)));
      if (hasGroupEffect(mount)) {
        measured.push(Number(simulateGroupDps(mount).toFixed(3)));
      }
      expect(measured).toEqual(table[gun.tech][1]);
    },
  );
});
