import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEquip } from "./equip";
import { decryptNative, findEquip, parseDesigns } from "./designs";

const file = (p: string) => readFileSync(resolve(__dirname, "../../../", p));
const equip = parseEquip(file("game/equip.all"));

describe("DEFAULT.DS", () => {
  const designs = parseDesigns(file("game/DEFAULT.DS"), equip);
  it("reads all 24 stock designs to the last byte", () => {
    expect(designs).toHaveLength(24);
  });
  it("first design is the fighter: name, body id, hull armour and a turret with a weapon", () => {
    const d = designs[0];
    expect(d).toMatchObject({ bodyId: 96, type: 111, name: "Истребитель" });
    expect(d.base[0]).toBeCloseTo(0.3);
    expect(d.layers).toHaveLength(1);
    expect(d.layers[0]).toHaveLength(8);
    expect(d.layers[0][0]).toMatchObject({
      x: 19,
      y: 0,
      ref: { tech: "SCLLUG", forClass: 1 },
      turret: { ref: { tech: "SCWBST" } },
    });
  });
  it("every reference resolves to an equipment item", () => {
    for (const d of designs) {
      for (const it of d.layers.flat()) {
        expect(
          findEquip(equip, it.ref),
          `${d.name} ${it.ref.tech}`,
        ).toBeDefined();
        if (it.turret)
          expect(
            findEquip(equip, it.turret.ref),
            `${d.name} ${it.turret.ref.tech}`,
          ).toBeDefined();
      }
    }
  });
});

describe("DATA/designs.dat (a saved game's designs, encrypted)", () => {
  // the live file changes whenever the native game saves designs: assert structure only
  it("decrypts and reads as designs of the same record, every reference resolving", () => {
    const designs = parseDesigns(
      decryptNative(file("game/DATA/designs.dat")),
      equip,
    );
    expect(designs.length).toBeGreaterThanOrEqual(1);
    for (const d of designs) {
      expect(d.name).not.toBe("");
      for (const l of d.layers)
        for (const i of l) expect(findEquip(equip, i.ref)).toBeTruthy();
    }
  });
});
