import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import manifest from "../../../public/json/battle/ships/manifest.json";
import masks from "../../../src/game/engine/battle/hullMasks.json";
import { ownHulls } from "../../../src/game/engine/ai/designeditor";
import { muzzleOffset } from "../../../src/game/engine/battle/muzzle";
import { setFor } from "../../../src/screens/battle/hullSprites";

it.each([7, 8, 9])("connects Logan L%i to its constructor, battle sheets and collision mask", (step) => {
  const body = 4 * 16 + step - 1;
  expect(ownHulls(4).find((h) => h.id === body)?.typeNo).toBe(step - 1);
  expect(muzzleOffset(body, 0, 0)).not.toBeNull();
  expect(masks[String(body) as keyof typeof masks].frames).toBe(64);
  for (const [zoom, suffix, width] of [
    [0.5, "01", 800],
    [2.5, "44", 400], // 960 native units across a 384px report canvas
    [4.4, "44", 400],
    [8.8, "88", 200],
  ] as const) {
    const key = setFor(manifest, body, zoom);
    expect(key).toBe(`L${step}${suffix}`);
    const sheet = manifest.sets[key as keyof typeof manifest.sets];
    expect(sheet.w).toBe(width);
    const png = readFileSync(new URL(`../../../public/ui/battle/ships/${sheet.file}`, import.meta.url));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
      sheet.w * sheet.cols,
      (sheet.h * sheet.frames) / sheet.cols,
    ]);
  }
});
