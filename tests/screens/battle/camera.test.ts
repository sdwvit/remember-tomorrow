import { describe, expect, it } from "vitest";
import {
  HOME,
  PITCH_MAX,
  pan,
  project,
  rotate,
  unproject,
  wrapYaw,
  type Cam,
} from "../../../src/screens/battle/camera";

const cam = (o: Partial<Cam> = {}): Cam => ({ ...HOME, ...o });

describe("camera", () => {
  it("flat map: screen = scale * (x - cx, y - cy)", () => {
    const p = project(cam(), 100, 0.7, 0.2);
    expect(p.sx).toBeCloseTo(20);
    expect(p.sy).toBeCloseTo(-30);
  });

  it("project / unproject round trip at several angles (z = 0 plane)", () => {
    for (const [yaw, pitch] of [
      [0, 0],
      [0.5, 0.3],
      [-2, 1],
      [3, -1.2],
      [1.1, 0],
    ]) {
      const c = cam({ yaw, pitch, cx: 0.4, cy: 0.6, zoom: 2 });
      const { sx, sy } = project(c, 300, 0.25, 0.8);
      const u = unproject(c, 300, sx, sy)!;
      expect(u.x).toBeCloseTo(0.25, 6);
      expect(u.y).toBeCloseTo(0.8, 6);
    }
  });

  it("edge-on plane cannot be unprojected", () => {
    expect(unproject(cam({ yaw: Math.PI / 2 }), 100, 5, 5)).toBeNull();
  });

  it("a point with z moves with yaw (depth axis is real)", () => {
    const flat = project(cam(), 100, 0.5, 0.5, 1);
    expect(flat.sx).toBeCloseTo(0);
    const turned = project(cam({ yaw: Math.PI / 2 }), 100, 0.5, 0.5, 1);
    expect(turned.sx).toBeCloseTo(100);
  });

  it("pitch is clamped to +-80 degrees, yaw wraps into -180..180", () => {
    expect(rotate(cam(), 0, 10000).pitch).toBeCloseTo(PITCH_MAX);
    expect(rotate(cam(), 0, -10000).pitch).toBeCloseTo(-PITCH_MAX);
    expect(wrapYaw((3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2);
    expect(rotate(cam(), 450, 0).yaw).toBeCloseTo(
      wrapYaw((450 * 0.4 * Math.PI) / 180),
    );
  });

  it("0.4 degree per pixel", () => {
    const r = rotate(cam(), 100, -50);
    expect(r.yaw).toBeCloseTo((40 * Math.PI) / 180);
    expect(r.pitch).toBeCloseTo((-20 * Math.PI) / 180);
  });

  it("pan keeps the grabbed point under the pointer, rotated or not", () => {
    for (const c of [cam(), cam({ yaw: 0.7, pitch: 0.5 })]) {
      const before = project(c, 200, 0.3, 0.4);
      const c2 = pan(c, 200, 30, -12);
      const after = project(c2, 200, 0.3, 0.4);
      expect(after.sx - before.sx).toBeCloseTo(30);
      expect(after.sy - before.sy).toBeCloseTo(-12);
    }
  });
});
