import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findEquip } from "../../../src/game/designs";
import type { Equip } from "../../../src/game/equip";
import { parseAiState } from "./aistate";
import { decryptNative } from "../../../src/game/designs";
import { parseNativeDesigns } from "./designs";

const fx = (slot: string, f: string) => new Uint8Array(readFileSync(resolve(__dirname, "../fixtures", slot, f)));
const equip = JSON.parse(readFileSync(resolve(__dirname, "../../../public/json/design/equip.json"), "utf8")) as Equip[];

describe("designs.dat of native saves", () => {
  it("native_save1: the 4 stock designs, ids 0..3", () => {
    const { designs, byId } = parseNativeDesigns(fx("native_save1", "designs.dat"), equip);
    expect(designs.map((d) => d.name)).toEqual(["Истребитель", "Колониальный", "Боевой корвет", "Авианосец"]);
    expect([...byId.keys()]).toEqual([0, 1, 2, 3]);
    expect(designs[0]).toMatchObject({ bodyId: 96, type: 0x6f });
  });
  it("native_save8: 87 designs with unique ids, every item reference resolves", () => {
    const { designs, byId } = parseNativeDesigns(fx("native_save8", "designs.dat"), equip);
    expect(designs).toHaveLength(87);
    expect(byId.size).toBe(87);
    expect(designs[4]).toMatchObject({ name: "Рысь-AG0", bodyId: 4, type: 5 });
    for (const d of designs) {
      for (const l of d.layers) {
        for (const i of l) {
          expect(findEquip(equip, i.ref), `${d.name} ${i.ref.tech}`).toBeTruthy();
        }
      }
    }
  });
  it("native_save8: every design id in aistate.dat resolves", () => {
    const { byId } = parseNativeDesigns(fx("native_save8", "designs.dat"), equip);
    const ai = parseAiState(decryptNative(fx("native_save8", "aistate.dat")));
    for (const r of ai.races) {
      for (const row of r.designs) {
        for (const id of row) {
          if (id !== -1) {
            expect(byId.has(id), `design id ${id}`).toBe(true);
          }
        }
      }
    }
  });
  it("rejects a truncated file", () => {
    const b = fx("native_save1", "designs.dat");
    expect(() => parseNativeDesigns(b.slice(0, b.length - 3), equip)).toThrow();
  });
});
