import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Equip } from "../../../src/game/ships/equip";
import { findEquip, type Design } from "../../../src/game/ships/designs";

const file = (p: string) => readFileSync(resolve(__dirname, "../../../", p));
const json = <T>(p: string) => JSON.parse(file(p).toString("utf8")) as T;
const equip = json<Equip[]>("public/json/design/equip.json");

describe("default designs (public/json/design/default.json, from DEFAULT.DS)", () => {
  const designs = json<Design[]>("public/json/design/default.json");
  it("reads all 24 stock designs to the last byte", () => {
    expect(designs).toHaveLength(24);
  });
  it("first design is the fighter: name, body id, hull armour and a turret with a weapon", () => {
    const d = designs[0];
    expect(d).toMatchObject({ bodyId: 96, type: 111, name: "Fighter" });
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
        expect(findEquip(equip, it.ref), `${d.name} ${it.ref.tech}`).toBeDefined();
        if (it.turret) {
          expect(findEquip(equip, it.turret.ref), `${d.name} ${it.turret.ref.tech}`).toBeDefined();
        }
      }
    }
  });
});
