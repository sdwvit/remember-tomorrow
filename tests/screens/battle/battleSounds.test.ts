import { describe, expect, it } from "vitest";
import { homeCam, projection } from "../../../src/screens/battle/battleField";
import { createBattleMixer, place, SLOTS } from "../../../src/screens/battle/battleSounds";
import type { SfxVoice } from "../../../src/audio/player";

const arena = { width: 768, height: 576 };
const pr = projection(homeCam(arena, 4), 800, 600, arena);
const px = 1 / pr.scale; // field units a pixel
const C = { x: 384, y: 288 };

const fakeAudio = () => {
  const voices: { url: string; gain: number; pan: number; on: boolean }[] = [];
  return {
    voices,
    soundVolume: () => 1,
    voice: (url: string, gain: number, pan: number): SfxVoice => {
      const v = { url, gain, pan, on: true };
      voices.push(v);
      return {
        setGain: (g) => (v.gain = g),
        setPan: (p) => (v.pan = p),
        stop: () => (v.on = false),
        playing: () => v.on,
      };
    },
  };
};

describe("battle sound mixer (native 0046a190 / 0046a380 / 0046a5f0)", () => {
  it("places by Manhattan pixels: 0.75 V near the centre, falling to silence past half the width, centred pan; zoomed out quieter by sqrt(zoom)", () => {
    expect(place(pr, 1, C, 255)).toMatchObject({ gain: 191, pan: 127 });
    const mid = place(pr, 1, { x: C.x + 300 * px, y: C.y }, 255);
    expect(mid.gain).toBeLessThan(191);
    expect(mid.gain).toBeGreaterThan(95);
    expect(mid.pan).toBe(127);
    expect(place(pr, 1, { x: C.x + 250 * px, y: C.y + 200 * px }, 255).gain).toBe(0);
    expect(place(pr, px / 4, C, 255).gain).toBe(95); // 4 native units a pixel
  });
  it("the same sample at the same place restarts its slot; a full mixer steals the farthest slot only for a nearer sound", () => {
    const a = fakeAudio(),
      m = createBattleMixer(a);
    expect(m.start(pr, 1, { name: "LASER", pos: C })).toBe(0);
    expect(m.start(pr, 1, { name: "LASER", pos: C })).toBe(0);
    expect(a.voices[0].on).toBe(false);
    expect(a.voices[1].url).toMatch(/\/audio\/sfx\/battle\/laser\.ogg$/);
    for (let i = 1; i < SLOTS; i++) {
      m.start(pr, 1, { name: `s${i}`, pos: { x: C.x + i * px, y: C.y } });
    }
    expect(m.start(pr, 1, { name: "far", pos: { x: C.x + 100 * px, y: C.y } })).toBe(-1);
    expect(m.start(pr, 1, { name: "near", pos: C })).toBe(SLOTS - 1);
  });
  it("each frame a sounding slot follows the camera and is stopped and freed when it falls silent", () => {
    const a = fakeAudio(),
      m = createBattleMixer(a);
    m.start(pr, 1, { name: "NUKE", pos: C });
    const away = projection({ ...homeCam(arena, 4), cx: C.x + 300 * px, cy: C.y + 300 * px }, 800, 600, arena);
    m.follow(away, 1);
    expect(a.voices[0].on).toBe(false);
    expect(m.slots[0].free).toBe(true);
  });
});
