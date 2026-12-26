// node render.mjs OUTPUT HULL.png DECK_0.svg [DECK_1.svg ...]
import sharp from "sharp";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, parse, resolve } from "node:path";

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , out, input, ...files] = process.argv;

  if (!out || !/\.png$/i.test(input) || !files.length || files.some((f) => !/\.svg$/i.test(f))) {
    throw new Error("Usage: node render.mjs OUTPUT HULL.png DECK_0.svg [DECK_1.svg ...]");
  }
  await renderDecks(
    out,
    input,
    files.map((label) => ({ label })),
  );
}

export async function renderDecks(out, input, decks) {
  mkdirSync(out, { recursive: true });
  const ship = readFileSync(input);
  const { width, height } = await sharp(ship).metadata();
  const tileWidth = 5,
    tileHeight = 3;
  const grain = await sharp(
    await sharp(fileURLToPath(new URL("grain.png", import.meta.url)))
      .resize(tileWidth, tileHeight, { fit: "fill" })
      .greyscale()
      .linear(12, -1604)
      .png()
      .toBuffer(),
  )
    .greyscale()
    .linear(0.85, 8)
    .png()
    .toBuffer();
  const wear = readFileSync(new URL("wear.png", import.meta.url));
  // Seeded brightness differences between plates and fine noise within each plate.
  let seed = 91;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const noise = Buffer.alloc(width * height);
  for (let y = 0; y < height; y += tileHeight) {
    for (let x = 0; x < width; x += tileWidth) {
      const shade = 73 + random() * 110;
      for (let j = y; j < Math.min(y + tileHeight, height); j++) {
        for (let i = x; i < Math.min(x + tileWidth, width); i++) {
          noise[j * width + i] = shade + (random() - 0.5) * 140;
        }
      }
    }
  }
  const variation = await sharp(noise, { raw: { width, height, channels: 1 } })
    .greyscale()
    .png()
    .toBuffer();
  const uri = (buffer) => "data:image/png;base64," + buffer.toString("base64");

  // A linear opacity ramp in distance from the contour, including concave corners.
  async function contourShadow(mask, radius) {
    // Find the nearest exterior pixel in each row, then minimize Euclidean
    // distance over nearby rows. More distant rows cannot affect the fade.
    const horizontal = new Float32Array(mask.length);
    for (let row = 0; row < mask.length; row += width) {
      for (const step of [1, -1]) {
        let distance = radius + 1;
        let i = step === 1 ? row : row + width - 1;
        for (let x = 0; x < width; x++, i += step) {
          distance = mask[i] < 128 ? 0 : distance + 1;
          horizontal[i] = step === 1 ? distance : Math.min(horizontal[i], distance);
        }
      }
    }
    const pixels = Buffer.alloc(mask.length * 4);
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const y = Math.floor(i / width);
      const x = i % width;
      let nearest = Math.min(radius + 1, x + 1, width - x, y + 1, height - y);
      for (let dy = Math.max(-radius, -y); dy <= Math.min(radius, height - 1 - y); dy++) {
        const dx = horizontal[i + dy * width];
        if (dx < nearest) nearest = Math.min(nearest, Math.sqrt(dx * dx + dy * dy));
      }
      pixels[4 * i + 3] = Math.round(255 * 0.8 * (1 - Math.max(0, nearest - 1) / radius));
    }
    return sharp(pixels, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer();
  }
  const svg = (
    outline,
    tint,
    shadow,
  ) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>
<clipPath id="deck">${outline}</clipPath>
<pattern id="grain" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse"><image width="${tileWidth}" height="${tileHeight}" xlink:href="${uri(grain)}"/></pattern>
</defs>
<g clip-path="url(#deck)">
<image width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" xlink:href="${uri(wear)}" opacity=".50"/>
<g fill="url(#grain)" opacity=".23">${outline}</g>
<image width="${width}" height="${height}" xlink:href="${uri(variation)}" opacity=".075"/>
<g fill="${tint}" opacity="0.46">${outline}</g>
<image width="${width}" height="${height}" xlink:href="${uri(shadow)}"/>
</g></svg>`;
  await renderStack();

  // Average the middle half by brightness to avoid highlights and deep shadows.
  function hullTint(pixels, mask) {
    const bins = Array.from({ length: 256 }, () => [0, 0, 0, 0]);
    let count = 0;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] < 128 || pixels[4 * i + 3] < 128) continue;
      const j = 4 * i;
      const bin = bins[Math.round((pixels[j] + 2 * pixels[j + 1] + pixels[j + 2]) / 4)];
      for (let c = 0; c < 3; c++) bin[c] += pixels[j + c];
      bin[3]++;
      count++;
    }
    const rgb = [0, 0, 0];
    let start = 0;
    for (const bin of bins) {
      const end = start + bin[3];
      const n = Math.min(end, count * 0.75) - Math.max(start, count * 0.25);
      if (n > 0) for (let c = 0; c < 3; c++) rgb[c] += (bin[c] * n) / bin[3];
      start = end;
    }
    return (
      "#" +
      rgb
        .map((v) =>
          Math.round((v * 2) / count)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  }

  async function renderStack() {
    const hull = await sharp(ship).toColourspace("srgb").ensureAlpha().raw().toBuffer();
    const masks = [];
    for (const { label: file, mask: generated } of decks) {
      let mask = generated;
      if (!mask) {
        // Rasterize the entire Inkscape page so transforms, holes and viewBox survive.
        const page = sharp(readFileSync(file));
        const meta = await page.metadata();
        if (meta.format !== "svg" || meta.width !== width || meta.height !== height)
          throw new Error(`${file}: expected a ${width} × ${height} px SVG page, got ${meta.width} × ${meta.height}`);
        mask = await page.ensureAlpha().extractChannel("alpha").raw().toBuffer();
      }
      if (mask.every((a) => a === 255)) throw new Error(`${file}: remove the opaque page background`);
      let visible = false;
      for (let i = 0; i < mask.length; i++) {
        if (hull[4 * i + 3] === 0) mask[i] = 0;
        if (mask[i] >= 128 && hull[4 * i + 3] >= 128) {
          visible = true;
        }
      }
      if (!visible) throw new Error(`${file}: no filled deck overlaps the hull`);
      if (masks.length >= 2) {
        const outer = masks.at(-1);
        for (let i = 0; i < mask.length; i++) {
          if (!mask[i]) continue;
          if (
            i % width === 0 ||
            i % width === width - 1 ||
            ![-width, 0, width].every(
              (d) => outer[i + d - 1] === 255 && outer[i + d] === 255 && outer[i + d + 1] === 255,
            )
          )
            throw Error(
              `${file}: leave a visible inset inside ${decks[masks.length - 1].label} at pixel (${i % width}, ${Math.floor(i / width)})`,
            );
        }
      }
      masks.push(mask);
    }
    const tint = hullTint(hull, masks[0]);
    console.log("Hull tint", tint);
    const rect = `<rect width="${width}" height="${height}"/>`;
    for (const [index, mask] of masks.entries()) {
      // Deck zero is standalone. Start the cumulative stack on the untouched hull.
      const pixels = index === 0 ? Buffer.from(hull) : hull;
      const dest = join(out, `${parse(input).name}_${index}.png`);
      if (resolve(dest) === resolve(input)) throw new Error("Choose a separate output directory");
      const shadow = await contourShadow(mask, 26);
      const layer = await sharp(Buffer.from(svg(rect, tint, shadow)))
        .ensureAlpha()
        .raw()
        .toBuffer();
      // Only blend RGB. Keep hull alpha and all pixels outside this deck intact.
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue;
        const j = 4 * i;
        const alpha = (mask[i] * layer[j + 3]) / (255 * 255);
        for (let c = j; c < j + 3; c++) pixels[c] = Math.round(pixels[c] + alpha * (layer[c] - pixels[c]));
      }
      await sharp(pixels, { raw: { width, height, channels: 4 } })
        .png()
        .toFile(dest);
      console.log(decks[index].label, "→", dest);
    }
  }
}
