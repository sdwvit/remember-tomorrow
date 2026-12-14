import { walkLine } from "./walks.js";
import { HEIGHT, THRESHOLD, WIDTH } from "./consts.js";
import sharp from "sharp";

/**
 * @param {Star[]} stars
 * @param {Bitmap} bitmap
 * @returns Uint8Array
 */
export function bitmapToRaw(bitmap, stars) {
  stars.forEach((p) => {
    p.tunnels.forEach((otherStar) => {
      walkLine(p, otherStar, (yy, xx) => {
        bitmap[yy][xx] = 1;
      });
    });
  });
  return Uint8Array.from(
    bitmap.reduce(
      /**
       * @param {number[]} mem
       * @param {Star[]} row
       * @returns {number[]}
       */
      (mem, row) => {
        row.forEach((p) => {
          mem.push(p ? 255 : 0);
        });
        return mem;
      },
      [],
    ),
  );
}

/**
 * @param {sharp.Sharp} sharpInstance
 * @returns {Promise<Bitmap>}
 */
export async function toBitmap(sharpInstance) {
  return (await sharpInstance.clone().toBuffer()).reduce((bmp, pixel, i) => {
    const y = Math.floor(i / WIDTH);
    bmp[y] = bmp[y] || [];
    bmp[y][i % WIDTH] = +!!pixel;
    return bmp;
  }, []);
}

/**
 * @param {string} filename
 * @returns {sharp.Sharp}
 */
export function toRaw(filename) {
  return sharp(filename)
    .resize({ width: WIDTH, height: HEIGHT, fit: "contain" })
    .greyscale()
    .threshold(THRESHOLD)
    .negate()
    .toFormat("raw");
}

/**
 * @param {string} name
 * @param {sharp.Sharp} sharpInstance
 * @returns {Promise<sharp.OutputInfo>}
 */
export function saveAsPng(name, sharpInstance) {
  return sharpInstance.clone().toFormat("png").toFile(name);
}
