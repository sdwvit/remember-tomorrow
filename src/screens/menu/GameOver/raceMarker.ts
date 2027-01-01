import type { Race } from "../../../game/engine/races";

const cache = new Map<string, Promise<string | undefined>>();

// AG Charts shares the marker fill between a line and its legend entry.
async function renderMarker({ photo }: Race) {
  const image = new Image();
  image.src = photo;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 72;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(3, 3);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) * 0.3, side, side, 0, 0, 24, 24);
  // AG Charts serializes the fill URL in every point's style cache key.
  // Keep one short URL per race for the lifetime of the page.
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  return blob ? URL.createObjectURL(blob) : undefined;
}

export function raceMarker(race: Race) {
  const key = race.code;
  let marker = cache.get(key);
  if (!marker) {
    marker = renderMarker(race).catch(() => undefined);
    cache.set(key, marker);
  }
  return marker;
}
