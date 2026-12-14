import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { decryptNative } from "../../game/designs";
import { parseEquip } from "../../game/equip";
import { parseAiState } from "../../game/native/aistate";
import { parseNativeDesigns } from "../../game/native/designs";
import {
  danglingDesignIds,
  installNativeDesigns,
  shipDesignOf,
} from "./nativeDesigns";
import type { Galaxy } from "./model";

const fx = (f: string) =>
  new Uint8Array(
    readFileSync(resolve(__dirname, "../../game/fixtures/native_save8", f)),
  );
const equip = parseEquip(
  new Uint8Array(
    readFileSync(resolve(__dirname, "../../../../game/equip.all")),
  ),
);

describe("every native save fixture: designs read finite", () => {
  for (const dir of ["native_save1", "native_save3a", "native_save8"]) {
    it(`${dir}: all stored designs convert to finite numbers`, () => {
      const read = (f: string) =>
        new Uint8Array(
          readFileSync(resolve(__dirname, "../../game/fixtures", dir, f)),
        );
      const { designs } = parseNativeDesigns(read("designs.dat"), equip);
      const skill = parseAiState(decryptNative(read("aistate.dat"))).aiSkill;
      expect(designs.length).toBeGreaterThan(0);
      for (const d of designs) {
        const bad = Object.entries(shipDesignOf(d, skill))
          .filter(([, v]) => typeof v === "number" && !Number.isFinite(v))
          .map(([k]) => k);
        expect(bad, `${dir} ${d.name}`).toEqual([]);
      }
    });
  }
});

describe("native designs -> ShipDesign table", () => {
  const { designs } = parseNativeDesigns(fx("designs.dat"), equip);
  const ai = parseAiState(decryptNative(fx("aistate.dat")));
  it("converts every stored design with sane stats", () => {
    for (const d of designs) {
      const s = shipDesignOf(d, ai.aiSkill);
      expect(s.health, d.name).toBeGreaterThan(0);
      expect(s.capacity, d.name).toBeGreaterThanOrEqual(1);
      expect(
        s.costs.every((c) => c >= 0),
        d.name,
      ).toBe(true);
    }
  });
  it("fills the race table from the id table of aistate.dat", () => {
    const g = { aiSkill: ai.aiSkill, designs: [] } as unknown as Galaxy;
    installNativeDesigns(g, ai, designs);
    const filled = ai.races.reduce(
      (n, r) => n + r.designs.flat().filter((id) => id !== -1).length,
      0,
    );
    expect(g.designs.filter((x) => x !== null)).toHaveLength(filled);
  });
  it("a design id missing from designs.dat leaves the slot empty instead of failing the load", () => {
    const missing = ai.races[0].designs.flat().find((id) => id !== -1)!;
    const rest = designs.filter((d) => d.body[0] !== missing);
    expect(danglingDesignIds(ai, designs)).toEqual([]);
    expect(danglingDesignIds(ai, rest).every((x) => x.id === missing)).toBe(
      true,
    );
    const g = { aiSkill: ai.aiSkill, designs: [] } as unknown as Galaxy;
    expect(() => installNativeDesigns(g, ai, rest)).not.toThrow();
  });
});
