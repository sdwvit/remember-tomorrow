import { HEIGHT, WIDTH } from "./consts.js";
import { arrayOfSize, distance } from "./scenario-template.js";

/**
 * @param {number} y
 * @param {number} x
 * @param {number} R
 * @param {(y: number, x: number) => void} cb
 * @param {number} [maxHeight]
 * @param {number} [maxWidth]
 * @param {() => boolean} shouldExitEarly
 */
export function walkInRadius(
  y,
  x,
  R,
  cb,
  maxHeight = HEIGHT,
  maxWidth = WIDTH,
  shouldExitEarly = () => false
) {
  for (let r = 0; r < R; r++) {
    for (
      let xx = Math.max(0, x - r);
      xx <= Math.min(maxWidth - 1, x + r);
      xx++
    ) {
      for (
        let yy = Math.max(0, y - r);
        yy <= Math.min(maxHeight - 1, y + r);
        yy++
      ) {
        if (shouldExitEarly()) {
          return;
        }
        if (distance([y, x], [yy, xx]) <= r) {
          cb(yy, xx);
        }
      }
    }
  }
}

function walkInRadiusTest() {
  let map = arrayOfSize(10).map((_) => arrayOfSize(10).map((_) => 0));
  walkInRadius(5, 5, 5, (y, x) => (map[y][x] = 1), 10, 10);
  console.log(map);
  map = arrayOfSize(10).map((_) => []);
}
//walkInRadiusTest();
/**
 * @param {Bitmap} bitmap
 * @param {(bmp: Bitmap, y: number, x: number) => void} cb
 */
export function walkBitmap(bitmap, cb) {
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      cb(bitmap, y, x);
    }
  }
}
/**
 * @param {Star} p1
 * @param {Star} p2
 * @param {(y: number, x: number) => void} cb
 */
export function walkLine(p1, p2, cb) {
  // y1 = ax1 + b |
  // y2 = ax2 + b |
  // y1 - y2 = ax1 - ax2
  // a = (y1 - y2) / (x1 - x2)
  const a = (p1.y - p2.y) / (p1.x - p2.x);
  const b = p2.y - a * p2.x;
  let yy = 0;
  for (
    let xx = Math.min(p1.x, p2.x);
    xx < Math.max(p1.x, p2.x);
    xx += 0.1 / Math.abs(a)
  ) {
    yy = a * xx + b;
    cb(Math.round(yy), Math.round(xx));
  }
}
