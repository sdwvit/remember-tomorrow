// Pack an ordered turntable into battle sheets at each supported resolution.
import sharp from "sharp";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [input, output, prefix] = process.argv.slice(2);
if (!input || !output || !/^[A-Za-z0-9_-]+$/.test(prefix ?? "")) {
  throw Error("Usage: node ship-sheets.mjs FRAME_DIR OUTPUT_DIR PREFIX");
}
const { sets } = JSON.parse(readFileSync(new URL("../../public/json/battle/ships/manifest.json", import.meta.url)));
const files = readdirSync(input)
  .filter((name) => /\.png$/i.test(name))
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
const { frames } = sets.S9844;
if (files.length !== frames) throw Error(`Expected ${frames} PNG frames, found ${files.length}`);
const images = files.map((name) => sharp(join(input, name)));
const metadata = await Promise.all(images.map((image) => image.metadata()));
for (const [i, m] of metadata.entries()) {
  if (m.width !== metadata[0].width || m.height !== metadata[0].height || !m.hasAlpha)
    throw Error(`${files[i]}: expected a matching frame size and alpha channel`);
}
mkdirSync(output, { recursive: true });
const layouts = { 44: sets.S9844, 88: sets.S9888 };
if (metadata[0].width >= 800 && metadata[0].height >= 600) {
  layouts["01"] = { w: 800, h: 600, cols: sets.S9844.cols };
}
for (const [suffix, { w, h, cols }] of Object.entries(layouts)) {
  const tiles = [];
  for (const [i, image] of images.entries()) {
    const input = await image.clone().resize(w, h, { fit: "contain", background: "#00000000" }).png().toBuffer();
    tiles.push({ input, left: (i % cols) * w, top: Math.floor(i / cols) * h });
  }
  const dest = join(output, prefix + suffix + ".png");
  await sharp({
    create: { width: w * cols, height: h * Math.ceil(frames / cols), channels: 4, background: "#00000000" },
  })
    .composite(tiles)
    .png()
    .toFile(dest);
  console.log(dest);
}
