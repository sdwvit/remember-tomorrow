const pixels = new WeakMap<HTMLImageElement, ImageData>();

function visibleAt(image: HTMLImageElement, x: number, y: number) {
  const rect = image.getBoundingClientRect();
  if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) {
    return false;
  }
  let data = pixels.get(image);
  if (!data) {
    if (!image.complete || !image.naturalWidth) {
      return false;
    }
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return false;
    }
    ctx.drawImage(image, 0, 0);
    data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    pixels.set(image, data);
  }
  const col = Math.floor(((x - rect.left) * data.width) / rect.width);
  const row = Math.floor(((y - rect.top) * data.height) / rect.height);
  return data.data[4 * (row * data.width + col) + 3] > 0;
}

// The scene renders buttons in paint order, back to front.
export function buildingHit(scene: Element, x: number, y: number) {
  const images = scene.querySelectorAll<HTMLImageElement>("img[data-kind]");
  for (let i = images.length - 1; i >= 0; i--) {
    if (visibleAt(images[i], x, y)) {
      return Number(images[i].dataset.kind);
    }
  }
  return null;
}
