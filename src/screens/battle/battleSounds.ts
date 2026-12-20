// Shot sounds on the battle screen, placed as the native mixer places them (0046a380 -> 0046a190): by the shot's distance from the screen's centre.
//  - distance = |dx| + |dy| in screen pixels (Manhattan); full volume (0.75) up to a quarter of the screen width, then falling linearly to half that at
//    half the width; silent beyond half the width.
//  - zoomed out (more than one native unit a pixel) the volume is divided by the square root of the zoom.
//  - pan = (W/2*255 + dx) / W as native has it (dx moves it by under one step of 255, so shots sound centred); a sound too quiet (gain < 3/255) or panned to an edge (outside 2..249 of 0..255) is not played.
//  - a sound whose sample, gain and pan (within 1/255) is already sounding is not started again (the voice-slot check); here: within one frame's batch.
import { assetUrl } from "../../lib/assetUrl";
import { delta } from "../../engine/battle/ship";
import type { BattleSound } from "../../engine/battle/types";
import { toScreen, type Proj } from "./battleField";

export const weaponSoundUrl = (name: string): string => assetUrl(`/audio/sfx/weapons/${name.toLowerCase()}.ogg`);

/** Gain 0..1 and pan -1..1 of a sound at `pos`, or null when the native mixer would not play it. `fieldScale`: arena units per native unit. */
export const shotVoice = (
  pr: Proj,
  fieldScale: number,
  pos: BattleSound["pos"],
): { gain: number; pan: number } | null => {
  // the nearest copy of the wrapping field
  const d = delta({ x: pr.cam.cx, y: pr.cam.cy }, pos);
  const p = toScreen(pr, pr.cam.cx + d.x, pr.cam.cy + d.y);
  const dx = p.sx - pr.w / 2,
    dist = Math.abs(dx) + Math.abs(p.sy - pr.h / 2),
    half = pr.w / 2;
  if (half <= 0 || dist > half) {
    return null;
  }
  let gain = dist < half / 2 ? 0.75 : (0.75 * (half - (dist - half / 2))) / half;
  const zoom = 1 / Math.max(1e-9, pr.scale * fieldScale); // native units a pixel
  if (zoom > 1) {
    gain /= Math.sqrt(zoom);
  }
  const pan255 = Math.floor((half * 255 + dx) / pr.w);
  if (gain * 255 < 3 || pan255 < 2 || pan255 > 249) {
    return null;
  }
  return { gain, pan: (pan255 - 128) / 128 };
};

/** The sounds of one step's batch to play: placed, the silent ones dropped, the same sample at the same place played once. */
export const shotVoices = (
  pr: Proj,
  fieldScale: number,
  sounds: readonly BattleSound[],
): { url: string; gain: number; pan: number }[] => {
  const seen = new Set<string>(),
    out: { url: string; gain: number; pan: number }[] = [];
  for (const s of sounds) {
    const v = shotVoice(pr, fieldScale, s.pos);
    if (!v) {
      continue;
    }
    const key = `${s.name}|${Math.round(v.gain * 255)}|${Math.round(v.pan * 128)}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ url: weaponSoundUrl(s.name), ...v });
    }
  }
  return out;
};
