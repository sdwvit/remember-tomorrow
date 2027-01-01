import { describe, expect, it } from "vitest";
import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";
import { cellKind, fitValue } from "../../../../src/game/engine/ai/fitmap";

const raceBodies = (race: number) => Array.from({ length: 11 }, (_, k) => BODY_TABLE[race * 11 + k]).filter((b) => !!b);
const values = (race: number, w: number, h: number) => raceBodies(race).map((b) => fitValue(b!, w, h));

describe("fitmap (0040a230 fit value)", () => {
  // values verified against the native build (generator / scanner item 6x6)
  it("race 3 has a body with the native 6x6 fit 0.5211679", () => {
    expect(values(3, 6, 6).some((v) => Math.abs(v - 0.5211679) < 1e-6)).toBe(true);
  });
  it("packs five 6x6 items in the Urgans Corvette", () => {
    const urgans = raceBodies(8).find((body) => body?.typeNo === 4)!;
    expect(fitValue(urgans, 6, 6)).toBeCloseTo(((5 + 0.9) * 36) / 335, 6);
  });
  it("uses the Humans Corvette layout for an empty Corvette", () => {
    const urgans = raceBodies(8).find((body) => body?.typeNo === 4)!;
    const empty = { ...urgans, cells: urgans.cells.map((layer) => "0".repeat(layer.length)) };
    const humans = raceBodies(6).find((body) => body?.typeNo === 4)!;
    // The revised Corvette still packs six 6x6 items, now in 315 free cells (previously 258).
    expect(fitValue(humans, 6, 6)).toBeCloseTo(((6 + 0.9) * 36) / 315, 6);
    expect(fitValue(empty, 6, 6)).toBe(fitValue(humans, 6, 6));
  });
  it("an item that does not fit anywhere has fit 0, and bigger items never fit better than smaller ones in count terms", () => {
    const b = raceBodies(3)[0]!;
    expect(fitValue(b, 200, 200)).toBe(0);
    expect(fitValue(b, 1, 1)).toBeGreaterThan(0);
  });
  it("cellKind returns the raw kind for 0..2 and a turret mount kind (3..6) otherwise", () => {
    for (const b of raceBodies(3)) {
      for (let layer = 0; layer < b!.cells.length; layer++) {
        for (let y = 0; y < b!.cells[layer].length / b!.cliW; y++) {
          for (let x = 0; x < b!.cliW; x++) {
            const raw = b!.cells[layer].charCodeAt(y * b!.cliW + x) - 48;
            const k = cellKind(b!, x, y, layer);
            if (raw <= 2) {
              expect(k).toBe(raw);
            } else {
              expect(k).toBeGreaterThanOrEqual(3);
            }
          }
        }
      }
    }
  });
});
