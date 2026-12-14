import { useEffect, useRef } from "react";
import { stars } from "./starmap_stars";

// The vanilla star-map sky (starmap_stars.ts, ported from the exe's generator), drawn 1 real pixel per star on a canvas
// that fills the frame. DENSITY multiplies the exe's 5000 stars; the exe itself only lights about 0.03% of the pixels.
const DENSITY = 15;
const SEED = 1;
export const Starfield = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const draw = () => {
      const w = Math.max(1, c.clientWidth),
        h = Math.max(1, c.clientHeight);
      c.width = w;
      c.height = h;
      const g = c.getContext("2d")!;
      for (const s of stars(SEED, w, h, 0.1, DENSITY)) {
        g.fillStyle = `rgb(${s.r},${s.g},${s.b})`;
        g.fillRect(s.x, s.y, 1, 1);
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  return (
    <canvas ref={ref} className="starfield" />
  );
};
