import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { decryptNative } from "../../game/designs";
import type { Equip } from "../../game/equip";
import { parseAiState } from "../../../tools/native-save/native/aistate";
import { parseNativeDesigns } from "../../../tools/native-save/native/designs";
import { shipDesignOf } from "../ai/nativeDesigns";
import { weaponsOf } from "./ship";

const fx = (f: string) => new Uint8Array(readFileSync(resolve(__dirname, "../../../tools/native-save/fixtures/native_save8", f)));
const equip = JSON.parse(readFileSync(resolve(__dirname, "../../../public/json/design/equip.json"), "utf8")) as Equip[];

describe("fleet info weapons", () => {
  const { designs } = parseNativeDesigns(fx("designs.dat"), equip);
  const skill = parseAiState(decryptNative(fx("aistate.dat"))).aiSkill;
  it("every stored design with turrets lists named weapons whose counts add up to its barrels", () => {
    let armed = 0;
    for (const d of designs) {
      const combat = shipDesignOf(d, skill).combat!;
      const barrels = combat.mounts.reduce((n, m) => n + m.count, 0);
      const weapons = weaponsOf(combat);
      expect(
        weapons.reduce((n, w) => n + w.count, 0),
        d.name,
      ).toBe(barrels);
      expect(
        weapons.every((w) => w.name !== ""),
        d.name,
      ).toBe(true);
      if (barrels > 0) {
        armed++;
      }
    }
    expect(armed).toBeGreaterThan(0);
  });
  it("groups the barrels of equal weapons", () => {
    const m = (name: string, count: number) => ({
      hullSlot: 0,
      damage: 1,
      damage2: 0,
      range: 1,
      range2: 0,
      speed: 1,
      reload: 1,
      count,
      arcA: 0,
      arcB: 0,
      weaponKind: 0,
      weaponName: name,
    });
    const combat = {
      hullPoints: 1,
      armour: 1,
      shield: 0,
      shieldInterval: 0,
      shieldPass: 1,
      speed: 1,
      mounts: [m("Laser", 2), m("Ion cannon", 4), m("Laser", 3)],
    };
    expect(weaponsOf(combat)).toEqual([
      { name: "Laser", count: 5 },
      { name: "Ion cannon", count: 4 },
    ]);
  });
});
