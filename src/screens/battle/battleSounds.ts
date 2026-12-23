// Battle sounds, mixed as the native mixer mixes them (sound module: 0046a380 start, 0046a850 make the instance, 0046a5f0 follow each frame, 0046a190 place).
//  - place (0046a190): distance = |dx| + |dy| in screen pixels (Manhattan) from the screen's centre, the nearest copy of the wrapping field; gain = 0.75 V up to a
//    quarter of the screen width, then falling linearly to 0.375 V at half the width, 0 beyond (V = the sound volume byte); zoomed out (more than one native
//    unit a pixel) divided by the square root of the zoom; whole numbers, at most 0.75 V. pan = (W/2 * 255 + dx) / W as native has it (dx moves it by under
//    one step, so a sound in view is centred), 1 left of the screen, 255 right of it.
//  - start (0046a380): 30 slots; the sound takes the first free slot, or the first slot with the same sample within 1 of its gain and pan (that one is
//    stopped and started again), else the slot sounding farthest away if farther than the new one; else it is not played. A slot that ended keeps its
//    place and distance (only a slot dropped by the follow is free again).
//  - follow (0046a5f0, every frame): a slot still sounding is placed again from the camera; below gain 3 or panned outside 2..249 it is stopped and freed.
import { assetUrl } from "../../resources/assetUrl";
import { delta } from "../../game/engine/battle/ship";
import type { BattleSound } from "../../game/engine/battle/types";
import type { SfxVoice } from "../../audio/player";
import { toScreen, type Proj } from "./battleField";

export const battleSoundUrl = (name: string): string => assetUrl(`/audio/sfx/battle/${name.toLowerCase()}.ogg`);

/** Native voice slots (005b4b90, 30 records of 0x24 bytes). */
export const SLOTS = 30;

export type Placed = { gain: number; pan: number; dist: number };

/** 0046a190: gain 0..0.75 V and pan 1..255 (whole numbers) of a sound at `pos`, and its distance in pixels. `volume`: V, the sound volume byte 0..255. */
export const place = (pr: Proj, fieldScale: number, pos: BattleSound["pos"], volume: number): Placed => {
  const d = delta({ x: pr.cam.cx, y: pr.cam.cy }, pos);
  const p = toScreen(pr, pr.cam.cx + d.x, pr.cam.cy + d.y);
  const dx = Math.trunc(p.sx - pr.w / 2),
    dist = Math.abs(p.sx - pr.w / 2) + Math.abs(p.sy - pr.h / 2),
    w = Math.trunc(pr.w),
    half = Math.trunc(w / 2),
    quarter = Math.trunc(w / 4);
  let gain = 0;
  if (dist <= half) {
    gain = Math.trunc(dist < quarter ? volume * 0.75 : (volume * (half - (dist - quarter)) * 0.75) / half);
  }
  const zoom = 1 / Math.max(1e-9, pr.scale * fieldScale); // native units a pixel
  if (zoom > 1) {
    gain = Math.trunc(gain / Math.sqrt(zoom));
  }
  gain = Math.max(0, Math.min(gain, Math.trunc(volume * 0.75)));
  let pan: number;
  if (dx < -half) {
    pan = 1;
  } else if (dx >= half) {
    pan = 255;
  } else {
    pan = Math.trunc((half * 255 + dx) / w);
  }
  return { gain, pan, dist };
};

type Slot = { free: boolean; name: string; pos: BattleSound["pos"]; at: Placed; voice: SfxVoice | null };

export type MixerAudio = {
  /** The effects volume 0..1. */
  soundVolume(): number;
  voice(url: string, gain: number, pan: number): SfxVoice;
};

/** The battle's 30 voice slots. `start` the step's sounds, then `follow` once a frame. */
export const createBattleMixer = (audio: MixerAudio) => {
  const slots: Slot[] = Array.from({ length: SLOTS }, () => ({
    free: true,
    name: "",
    pos: { x: 0, y: 0 },
    at: { gain: 0, pan: 128, dist: 0 },
    voice: null,
  }));
  const vByte = () => Math.round(audio.soundVolume() * 255);
  // our effects bus already scales by the volume: the voice gets the native gain over V
  const out = (gain: number) => {
    const v = vByte();
    return v > 0 ? gain / v : 0;
  };
  const panOf = (pan: number) => (pan - 128) / 128; // al_set_sample_instance_pan((pan - 0x80) / 128)

  /** 0046a380 + 0046a850: a sound at `pos`. Returns the slot it took, or -1. */
  const start = (pr: Proj, fieldScale: number, s: BattleSound): number => {
    const at = place(pr, fieldScale, s.pos, vByte());
    let pick = -1,
      far = 0;
    for (let i = 0; i < SLOTS; i++) {
      const o = slots[i];
      if (o.free || (o.name === s.name && Math.abs(o.at.pan - at.pan) < 2 && Math.abs(o.at.gain - at.gain) < 2)) {
        pick = i;
        break;
      }
      if (o.at.dist > at.dist && far < o.at.dist) {
        far = o.at.dist;
        pick = i;
      }
    }
    if (pick < 0) {
      return -1;
    }
    const o = slots[pick];
    o.voice?.stop();
    o.free = false;
    o.name = s.name;
    o.pos = { ...s.pos };
    o.at = at;
    o.voice = audio.voice(battleSoundUrl(s.name), out(at.gain), panOf(at.pan));
    return pick;
  };

  /** 0046a5f0: every sounding slot placed again; one too quiet or off to a side is stopped and freed. */
  const follow = (pr: Proj, fieldScale: number): void => {
    const v = vByte();
    for (const o of slots) {
      if (o.free || !o.voice?.playing()) {
        continue;
      }
      o.at = place(pr, fieldScale, o.pos, v);
      if (o.at.gain < 3 || o.at.pan < 2 || o.at.pan > 249) {
        o.voice.stop();
        o.voice = null;
        o.free = true;
      } else {
        o.voice.setPan(panOf(o.at.pan));
        o.voice.setGain(out(o.at.gain));
      }
    }
  };

  /** The battle closes (0046a090): every voice stopped, every slot free. */
  const stop = (): void => {
    for (const o of slots) {
      o.voice?.stop();
      o.voice = null;
      o.free = true;
    }
  };

  return { start, follow, stop, slots: slots as readonly Readonly<Slot>[] };
};
