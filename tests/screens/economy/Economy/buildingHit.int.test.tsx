import { expect, it, vi } from "vitest";
import { buildingHit } from "../../../../src/screens/economy/Economy/buildingHit";

it("picks the top visible pixel through scaled, overlapping buildings", () => {
  const scene = document.createElement("div");
  for (const kind of [10, 5]) {
    const image = new Image();
    image.dataset.kind = String(kind);
    Object.defineProperties(image, {
      naturalWidth: { value: 2 },
      naturalHeight: { value: 2 },
      complete: { value: true },
    });
    image.getBoundingClientRect = () => new DOMRect(10, 20, 100, 60);
    scene.append(image);
  }
  const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
    const data = new Uint8ClampedArray(16);
    return {
      drawImage(image: HTMLImageElement) {
        data[3] = 255;
        if (image.dataset.kind === "10") {
          data[15] = 255;
        }
      },
      getImageData: () => ({ width: 2, height: 2, data }),
    } as unknown as CanvasRenderingContext2D;
  });
  try {
    expect(buildingHit(scene, 20, 25)).toBe(5);
    expect(buildingHit(scene, 80, 70)).toBe(10);
    expect(buildingHit(scene, 20, 70)).toBeNull();
    expect(buildingHit(scene, 110, 70)).toBeNull();
  } finally {
    context.mockRestore();
  }
});
