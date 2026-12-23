import { describe, expect, it } from "vitest";
import { growTowardTypeCaps } from "../../../../src/game/engine/economy/tick";
import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";

// g_00422dc0
describe("growth toward the planet type's caps", () => {
  const record = new DataView(new ArrayBuffer(0x70));
  for (let k = 0; k < 6; k++) {
    record.setFloat32(0x28 + 4 * k, 0.5, true);
    record.setFloat32(0x4c + 4 * k, 1 + k, true);
  }

  it("adds the step below the cap and stops growing at or over it", () => {
    const p = new EconPlanet();
    [0, 0.75, 2.5, 3, 5, 9].forEach((v, k) => p.setF(0x10 + 4 * k, v));
    growTowardTypeCaps(p, record);
    expect([0, 1, 2, 3, 4, 5].map((k) => p.getF(0x10 + 4 * k))).toEqual([
      0.5, 1.25, 3, 3.5, 5, 9,
    ]);
  });
});
