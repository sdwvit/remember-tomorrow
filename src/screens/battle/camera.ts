// Star map camera math (pure). Same projection as modules/camera/camera.c: orthographic, the map is turned about the viewport centre.
//   P = scale * (x - cx, y - cy), depth axis Pz = scale * z (screen pixels, scale = pixels per map unit)
//   x1 = Px cos(yaw) + Pz sin(yaw), z1 = -Px sin(yaw) + Pz cos(yaw), screen = centre + (x1, Py cos(pitch) - z1 sin(pitch))
// Both angles 0 is the flat map. Right-drag: dx -> yaw, dy -> pitch, 0.4 degree per pixel; pitch clamped to +-80 degrees (the z = 0 plane is singular beyond).
export type Cam = {
  cx: number;
  cy: number;
  zoom: number;
  yaw: number;
  pitch: number;
}; // cx, cy: map point at the viewport centre; angles in radians
export const HOME: Cam = { cx: 0.5, cy: 0.5, zoom: 1, yaw: 0, pitch: 0 };
export const PITCH_MAX = (80 * Math.PI) / 180;
export const DEG_PER_PX = 0.4;
const EDGE_ON = 1e-3;

export const clampPitch = (p: number) =>
  Math.max(-PITCH_MAX, Math.min(PITCH_MAX, p));
export const wrapYaw = (y: number) => {
  const t = 2 * Math.PI;
  return ((((y + Math.PI) % t) + t) % t) - Math.PI;
};

/** World point (x, y, z) to a screen offset from the viewport centre, plus a depth (positive = towards the viewer). */
export const project = (c: Cam, scale: number, x: number, y: number, z = 0) => {
  const px = (x - c.cx) * scale,
    py = (y - c.cy) * scale,
    pz = z * scale;
  const cy = Math.cos(c.yaw),
    sy = Math.sin(c.yaw),
    cp = Math.cos(c.pitch),
    sp = Math.sin(c.pitch);
  const x1 = px * cy + pz * sy,
    z1 = -px * sy + pz * cy;
  return { sx: x1, sy: py * cp - z1 * sp, depth: py * sp + z1 * cp };
};

/** Screen offset from the centre to the z = 0 plane point (map units); null when the plane is edge-on at that yaw. */
export const unproject = (
  c: Cam,
  scale: number,
  sx: number,
  sy: number,
): { x: number; y: number } | null => {
  const cy = Math.cos(c.yaw),
    sy_ = Math.sin(c.yaw),
    cp = Math.cos(c.pitch),
    sp = Math.sin(c.pitch);
  if (Math.abs(cy) < EDGE_ON || Math.abs(cp) < EDGE_ON) return null;
  const px = sx / cy;
  const py = (sy - px * sy_ * sp) / cp;
  return { x: c.cx + px / scale, y: c.cy + py / scale };
};

/** The camera after a right-drag of (dx, dy) pixels from `from`. */
export const rotate = (from: Cam, dx: number, dy: number): Cam => ({
  ...from,
  yaw: wrapYaw(from.yaw + (dx * DEG_PER_PX * Math.PI) / 180),
  pitch: clampPitch(from.pitch + (dy * DEG_PER_PX * Math.PI) / 180),
});

/** The camera after dragging the map by (dx, dy) screen pixels from `from` (the point under the pointer follows it, in the z = 0 plane). */
export const pan = (from: Cam, scale: number, dx: number, dy: number): Cam => {
  const a = unproject(from, scale, 0, 0),
    b = unproject(from, scale, -dx, -dy);
  if (!a || !b) return from;
  return { ...from, cx: from.cx + (b.x - a.x), cy: from.cy + (b.y - a.y) };
};

export const ZMIN = 0.5,
  ZMAX = 6; // zoom limits of the star map (the battle field uses the same)

/** Wheel / key zoom by `factor` around the viewport point (mx, my) of a w x h viewport: the z = 0 point under it stays under it. `base` = pixels per map unit at zoom 1. */
export const zoomAround = (
  v: Cam,
  base: number,
  w: number,
  h: number,
  factor: number,
  mx: number,
  my: number,
): Cam => {
  const z = Math.max(ZMIN, Math.min(ZMAX, v.zoom * factor));
  const at = unproject(v, base * v.zoom, mx - w / 2, my - h / 2);
  if (!at) return { ...v, zoom: z };
  const after = unproject({ ...v, zoom: z }, base * z, mx - w / 2, my - h / 2)!;
  return {
    ...v,
    zoom: z,
    cx: v.cx + at.x - after.x,
    cy: v.cy + at.y - after.y,
  };
};
