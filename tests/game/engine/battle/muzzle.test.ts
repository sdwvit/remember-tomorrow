import { describe, expect, it } from "vitest";
import { BODY_TABLE, type BodyData } from "../../../../src/game/engine/ai/bodyTable";
import { headingIndex, muzzleOffset, turretTable } from "../../../../src/game/engine/battle/muzzle";
import { widthOf } from "../../../../src/game/engine/battle/sim";

const body = (cli: string): BodyData => BODY_TABLE.find((b): b is BodyData => b !== null && b.cli === cli)!;

describe("turret muzzles (0040a900 / 00453490)", () => {
  it("heading index follows 0044f790: +y is 1 (the +1 of a positive dx), +x 17, -x 48, -y 33", () => {
    expect([Math.PI / 2, 0, Math.PI, -Math.PI / 2].map(headingIndex)).toEqual([1, 17, 48, 33]);
  });

  it("every body file has its picture numbers, and every turret stays on the drawn hull (within half its width)", () => {
    for (const b of BODY_TABLE) {
      if (!b) {
        continue;
      }
      const t = turretTable(b);
      expect(t, b.cli).not.toBeNull();
      const half = (widthOf(b.typeNo) / 2) * 1.1; // a shuttle's outermost lugs sit a little past its hull box
      for (const row of t!) {
        for (const p of row) {
          expect(Math.abs(p.x), b.cli).toBeLessThanOrEqual(half);
          expect(Math.abs(p.y), b.cli).toBeLessThanOrEqual(half);
        }
      }
    }
  });

  it("a corvette's turrets turn with the ship: the bow turret leads, the stern one trails", () => {
    const b = body("s5.cli"); // slot 0 near the bow (y 12), slot 4 near the stern (y 48) of a 57-row grid
    const bowEast = muzzleOffset(b.id, 0, 0)!,
      sternEast = muzzleOffset(b.id, 4, 0)!;
    expect(bowEast.x).toBeGreaterThan(100);
    expect(sternEast.x).toBeLessThan(-150);
    const bowSouth = muzzleOffset(b.id, 0, Math.PI / 2)!;
    expect(bowSouth.y).toBeGreaterThan(50); // the y half: the view is foreshortened
    expect(bowSouth.y).toBeLessThan(bowEast.x);
  });

  it("an unknown body or slot fires from the centre (null)", () => {
    expect(muzzleOffset(undefined, 0, 0)).toBeNull();
    expect(muzzleOffset(body("s5.cli").id, 99, 0)).toBeNull();
  });
});
