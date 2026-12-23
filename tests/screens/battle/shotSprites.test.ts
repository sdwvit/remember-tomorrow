import { expect, it, vi } from "vitest";
import manifest from "../../../public/json/battle/shots/manifest.json";
import { drawEffects, drawShots, loadShots, lookOf } from "../../../src/screens/battle/shots";

it("draws every projectile resolution and shield impact from the battle catalogue", async () => {
  const drawImage = vi.fn();
  const ctx = {
    drawImage,
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
  const pr = { at: () => ({ sx: 100, sy: 100 }), onScreen: () => true, nz: 1, dpr: 2 };
  const pos = { x: 0, y: 0 };
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      complete = true;
      naturalWidth = 128;
    },
  );
  vi.stubGlobal("fetch", async () => ({ json: async () => manifest }));
  try {
    loadShots();
    await vi.waitFor(() => expect(lookOf(manifest.weapons[0])).toBeTruthy());
    const used = new Set<string>();
    for (const weapon of manifest.weapons) {
      for (const name of weapon.imageInfo ?? []) {
        if (used.has(name)) {
          continue;
        }
        const sheet = manifest.sets[name as keyof typeof manifest.sets];
        if (!("zoom" in sheet)) {
          throw new Error(name);
        }
        pr.nz = sheet.zoom;
        const kind = weapon.kind === "ROCKET" ? "rocket" : "bolt";
        drawShots(ctx, pr, [{ id: 1, side: "player", kind, pos, facing: 0, age: 17, to: null, weapon }]);
        const headingFrame = weapon.repeatAnimation === 2 ? 50 : 16;
        const frame = weapon.repeatAnimation === 1 ? 17 % sheet.frames : headingFrame;
        expect(drawImage).toHaveBeenLastCalledWith(
          expect.objectContaining({ src: expect.stringContaining("/battle/shots/" + sheet.file) }),
          (frame % sheet.cols) * sheet.w,
          Math.floor(frame / sheet.cols) * sheet.h,
          sheet.w,
          sheet.h,
          Math.round(100 - sheet.w / 2),
          Math.round(100 - sheet.h / 2),
          sheet.w,
          sheet.h,
        );
        used.add(name);
      }
    }
    expect(used.size).toBe(56);
    pr.nz = 1;
    for (const [half, name] of [
      [1, "03"],
      [2, "05"],
      [5, "10"],
      [7, "15"],
      [50, "20"],
    ] as const) {
      drawEffects(ctx, pr, [{ id: 2, kind: 2, pos, age: 9, half }]);
      const [img, x, y] = drawImage.mock.lastCall!;
      expect(img.src).toContain("/battle/shots/EXPB" + name + ".png");
      expect([x, y]).toEqual([0, Number(name)]);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
