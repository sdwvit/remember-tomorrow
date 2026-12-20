import { describe, expect, it } from "vitest";
import { homeCam, projection } from "./battleField";
import { shotVoice, shotVoices } from "./battleSounds";

const arena = { width: 768, height: 576 };
const pr = projection(homeCam(arena, 4), 800, 600, arena); // ~5 px a field unit
const fs = 1; // one native unit a field unit: zoomed in, no zoom fall-off

describe("battle shot sounds (native 0046a190)", () => {
  it("full volume near the centre, falling off to silence at half the width, centred", () => {
    const c = shotVoice(pr, fs, { x: 384, y: 288 })!;
    expect(c.gain).toBeCloseTo(0.75);
    expect(Math.abs(c.pan)).toBeLessThan(0.01);
    const px = 1 / pr.scale; // field units a pixel
    const mid = shotVoice(pr, fs, { x: 384 + 300 * px, y: 288 })!;
    expect(mid.gain).toBeLessThan(0.75);
    expect(mid.gain).toBeGreaterThan(0.375);
    // native pan = (W/2*255 + dx) / W: dx moves it by under one step, so every placed shot sounds centred
    expect(Math.abs(mid.pan)).toBeLessThan(0.01);
    expect(Math.abs(shotVoice(pr, fs, { x: 384 - 300 * px, y: 288 })!.pan)).toBeLessThan(0.01);
    expect(shotVoice(pr, fs, { x: 384 + 250 * px, y: 288 + 200 * px })).toBeNull(); // Manhattan 450 > 400
  });
  it("zoomed out it is quieter by the square root of the zoom", () => {
    const far = shotVoice(pr, (1 / pr.scale) / 4, { x: 384, y: 288 })!; // 4 native units a pixel
    expect(far.gain).toBeCloseTo(0.375);
  });
  it("one voice per sample and place in a batch", () => {
    const v = shotVoices(pr, fs, [
      { name: "LASER", pos: { x: 384, y: 288 } },
      { name: "LASER", pos: { x: 384, y: 288 } },
      { name: "NUKE", pos: { x: 384, y: 288 } },
    ]);
    expect(v.map((x) => x.url.replace(/^.*\//, ""))).toEqual(["laser.ogg", "nuke.ogg"]);
  });
});
