import { describe, expect, it } from "vitest";
import { designTraitsOfCode, weaponTraitsOfFlags } from "../../../../src/game/engine/ai/designFlags";

describe("native flag words", () => {
  it("map to named design traits", () => {
    expect([...designTraitsOfCode(0x214)].sort()).toEqual([
      "bigBudget",
      "damage2",
      "shield",
    ]);
    expect([...designTraitsOfCode(0xe0)].sort()).toEqual([
      "pierce",
      "reload",
      "scanner",
    ]);
    expect(designTraitsOfCode(0).size).toBe(0);
  });
  it("map to named weapon traits", () => {
    expect([...weaponTraitsOfFlags(0x88)].sort()).toEqual(["acaf", "rangePow"]);
    expect([...weaponTraitsOfFlags(5)].sort()).toEqual(["rocket", "speed"]);
  });
});
