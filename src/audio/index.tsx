// The game's audio: one player for the page; AudioHost drives it from the store (screen, volume settings) and the modes, copying the native game (see tracks.ts).
//   priority:  battle  >  game over  >  a screen's own request (useMusic: the diplomatic audience's empire theme)  >  the ordinary list (all screens)
import { useEffect } from "react";
import { createPlayer, type Chooser, type PlayerDeps } from "./player";
import {
  createNoRepeatPick,
  gameOverTrack,
  ORDINARY_TRACKS,
  pickBattleTrack,
  TRACK_GAP_SECONDS,
  trackUrl,
  type GameOver,
  type TrackKey,
} from "./tracks";
import { useGame } from "../app/state/store";
import { assetUrl } from "../resources/assetUrl";

const browserDeps = (): PlayerDeps => ({
  createContext: () =>
    new (
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    )() as never,
  gapSeconds: TRACK_GAP_SECONDS,
  fetchBytes: async (url) => {
    const r = await fetch(url);
    if (!r.ok) {
      throw new Error(`${url}: ${r.status}`);
    }
    return r.arrayBuffer();
  },
});

export let player = createPlayer(browserDeps());

// the ordinary list keeps its state for the whole page (one continuous list across screens); the random source is injectable
let random: () => number = Math.random;
const chooser = (key: string, seq: { current(): TrackKey; upcoming(): TrackKey; advance(): void }): Chooser => ({
  key,
  current: () => trackUrl(seq.current()),
  upcoming: () => trackUrl(seq.upcoming()),
  advance: seq.advance,
});
const createOrdinary = () =>
  chooser(
    "ordinary",
    createNoRepeatPick(ORDINARY_TRACKS, () => random()),
  );
let ordinary = createOrdinary();

// the modes: a game-over outcome and the requests of mounted screens (newest wins)
const modes = {
  battle: null as TrackKey | null,
  lastBattle: null as TrackKey | null,
  gameOver: null as GameOver | null,
  requests: [] as { id: symbol; key: TrackKey | null }[],
};
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Tests swap in a fake context and a fake random source, and start from a clean state. */
export const resetPlayer = (deps: PlayerDeps, rng: () => number = Math.random) => {
  random = rng;
  player = createPlayer(deps);
  ordinary = createOrdinary();
  Object.assign(modes, {
    battle: null,
    lastBattle: null,
    gameOver: null,
    requests: [],
  });
  return player;
};

/** A battle starts (on) or ends (off): one random track of BATTLE_TRACKS loops for the whole battle, never the previous battle's. Does nothing when already on. */
export const setBattleMusic = (on: boolean) => {
  if (on === (modes.battle !== null)) {
    return;
  }
  modes.battle = on ? (modes.lastBattle = pickBattleTrack(modes.lastBattle, () => random())) : null;
  changed();
};
/** Battle music while the calling component is mounted with `on`. */
export const useBattleMusic = (on: boolean) => {
  useEffect(() => {
    if (!on) {
      return;
    }
    setBattleMusic(true);
    return () => setBattleMusic(false);
  }, [on]);
};

export const setGameOverMusic = (outcome: GameOver | null) => {
  modes.gameOver = outcome;
  changed();
};

/** Play `key` while the calling component is mounted (null = silence, undefined = no request); the screen music returns on unmount. */
export const useMusic = (key: TrackKey | null | undefined) => {
  useEffect(() => {
    if (key === undefined) {
      return;
    }
    const id = Symbol("music");
    modes.requests.push({ id, key });
    changed();
    return () => {
      modes.requests.splice(
        modes.requests.findIndex((o) => o.id === id),
        1,
      );
      changed();
    };
  }, [key]);
};

/** The track to play now, by priority: a single url (looped), a list's chooser, or null = silence. */
export const currentTrack = (): TrackKey | Chooser | null => {
  if (modes.battle) {
    return modes.battle;
  }
  if (modes.gameOver) {
    return gameOverTrack(modes.gameOver);
  }
  const r = modes.requests[modes.requests.length - 1];
  if (r) {
    return r.key;
  }
  return ordinary;
};

// the settings are percent; the native REMEMBER.CFG SoundVolume / MusicVolume were 0..128 (124 and 128)

const SFX_PRESS = assetUrl("/audio/sfx/press.ogg"),
  SFX_RELEASE = assetUrl("/audio/sfx/release.ogg");
/** The clickable thing under an event target: a ui Button (div.button, so a PlateButton too), a real button, role=button or a checkbox; not a disabled one. */
const TOGGLE = "[data-toggle], input[type=checkbox]";
/** The button press sound, for a hotkey that presses an on-screen button (a click plays it by itself). */
export const playPress = () => void player.sfx(SFX_PRESS);
const buttonOf = (t: EventTarget | null): Element | null => {
  const el = t instanceof Element ? t.closest(".button, button, [role=button], input[type=checkbox], .plate") : null;
  return el && !el.closest(".is-disabled, :disabled") ? el : null;
};

/** Mount once next to the screen. Renders nothing. */
export const AudioHost = () => {
  const musicPercent = useGame((g) => g.settings.musicPercent);
  const soundPercent = useGame((g) => g.settings.soundPercent);

  useEffect(() => {
    player.setMusicVolume(musicPercent / 100);
  }, [musicPercent]);
  useEffect(() => {
    player.setSoundVolume(soundPercent / 100);
  }, [soundPercent]);

  useEffect(() => {
    const apply = () => {
      const t = currentTrack();
      let what: typeof t extends infer U ? (U extends string ? string : U) : never;
      if (t === null) {
        what = null;
      } else if (typeof t === "string") {
        what = trackUrl(t);
      } else {
        what = t;
      }
      player.play(what);
    };
    apply();
    listeners.add(apply);
    return () => {
      listeners.delete(apply);
    };
  }, []);

  // browsers start audio only after a gesture: the first pointer or key press unlocks it. A button plays PRESS when the pointer goes down on it and nothing on release.
  // Only a toggle (a tab or other plate with `selected`, a checkbox: it stays down) plays RELEASE, at the click.
  useEffect(() => {
    const unlock = () => player.unlock();
    const down = (e: Event) => {
      unlock();
      if (buttonOf(e.target)) {
        void player.sfx(SFX_PRESS);
      }
    };
    const click = (e: Event) => {
      const b = buttonOf(e.target);
      if (b && (b.closest(TOGGLE) || b.querySelector(TOGGLE))) {
        void player.sfx(SFX_RELEASE);
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("click", click, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("click", click, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, []);
  return null;
};
