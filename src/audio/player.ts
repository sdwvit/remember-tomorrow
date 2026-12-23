// Music and sound effects on WebAudio, after the original's song player (0x004896a0): a new track replaces the old at once (stop, then start: no fade), a sequence leaves `gapSeconds` of silence after a track that ended by itself (user request; native has none),
// a single track loops, a sequence (Chooser) picks its next track when one ends. The AudioContext is created on the first user gesture (browsers refuse to
// start audio before one); tracks are fetched and decoded once, and the next pick of a sequence is decoded in the background. The context is injectable.
export type AudioCtxLike = {
  currentTime: number;
  destination: unknown;
  state: string;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  createGain(): {
    gain: { value: number };
    connect(n: unknown): void;
    disconnect(): void;
  };
  createBufferSource(): {
    buffer: unknown;
    loop: boolean;
    connect(n: unknown): void;
    start(when?: number): void;
    stop(when?: number): void;
    onended: (() => void) | null;
  };
  decodeAudioData(data: ArrayBuffer): Promise<unknown>;
  /** Absent in contexts without stereo panning: a panned effect plays centred. */
  createStereoPanner?(): {
    pan: { value: number };
    connect(n: unknown): void;
  };
};

/** A sounding effect that can be moved and stopped (a native sample instance: al_set_sample_instance_gain / _pan, al_stop_sample_instance). */
export type SfxVoice = {
  setGain(gain: number): void;
  setPan(pan: number): void;
  stop(): void;
  /** Loading or sounding: not yet ended or stopped. */
  playing(): boolean;
};

/** Effects sounding at once at most (the native mixer's 30 voice slots, 0046a380); more are dropped. */
export const SFX_VOICES = 30;

/** A sequence of tracks (urls). `current()` is the track to play now, `upcoming()` the one after it (already decided, so it can be preloaded),
 *  `advance()` moves on when a track ended. Its state outlives interruptions: asked for again, it plays its current track from the start. */
export type Chooser = {
  key: string;
  current(): string;
  upcoming(): string;
  advance(): void;
};

/** `schedule(fn, ms)` runs fn after ms and returns its canceller (setTimeout by default; tests inject their own). `gapSeconds`: the silence after a track that ended by itself. */
export type PlayerDeps = {
  createContext: () => AudioCtxLike;
  fetchBytes: (url: string) => Promise<ArrayBuffer>;
  schedule?: (fn: () => void, ms: number) => () => void;
  gapSeconds?: number;
};

export const createPlayer = (deps: PlayerDeps) => {
  let ctx: AudioCtxLike | null = null;
  let musicBus: ReturnType<AudioCtxLike["createGain"]> | null = null;
  let sfxBus: ReturnType<AudioCtxLike["createGain"]> | null = null;
  let musicVolume = 1,
    soundVolume = 1; // 0..1
  let wanted: string | null = null; // the url asked for (played once the context exists)
  let active: Chooser | null = null; // the sequence asked for; null: a single looped track or silence
  const lists = new Map<string, Chooser>(); // plain url lists, kept by key so an interrupted list goes on where it was
  const listChooser = (urls: string[]): Chooser => {
    const key = urls.join("|");
    let c = lists.get(key);
    if (!c) {
      let i = 0;
      c = {
        key,
        current: () => urls[i],
        upcoming: () => urls[(i + 1) % urls.length],
        advance: () => {
          i = (i + 1) % urls.length;
        },
      };
      lists.set(key, c);
    }
    return c;
  };
  let current: {
    url: string;
    source: ReturnType<AudioCtxLike["createBufferSource"]>;
    owner: Chooser | null;
  } | null = null;
  const decoded = new Map<string, Promise<unknown>>();
  let voices = 0; // one-shot effects sounding now
  const schedule =
    deps.schedule ??
    ((fn, ms) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    });
  let cancelGap: (() => void) | null = null; // set while the silence after a finished track runs
  const stopGap = () => {
    cancelGap?.();
    cancelGap = null;
  };

  const decode = (url: string) => {
    let p = decoded.get(url);
    if (!p) {
      p = deps.fetchBytes(url).then((b) => ctx!.decodeAudioData(b));
      p.catch(() => decoded.delete(url));
      decoded.set(url, p);
    }
    return p;
  };
  const applyVolumes = () => {
    if (musicBus) {
      musicBus.gain.value = musicVolume;
    }
    if (sfxBus) {
      sfxBus.gain.value = soundVolume;
    }
  };

  /** Play `wanted` (nothing: silence). Called when the context exists and whenever the wanted track changes. */
  const sync = async () => {
    if (!ctx || !musicBus || cancelGap) {
      return;
    } // during the gap nothing starts; the timer does
    const url = wanted;
    if (current?.url === url && current.owner === active) {
      return;
    }
    if (current) {
      const old = current;
      current = null;
      old.source.onended = null;
      old.source.stop();
    } // the old song stops at once
    if (url === null) {
      return;
    }
    let buffer: unknown;
    try {
      buffer = await decode(url);
    } catch (e) {
      console.warn("music: cannot load", url, e);
      return;
    } // a missing file: silence, not a crash
    if (wanted !== url || !ctx || !musicBus) {
      return;
    } // the wish changed while decoding
    const started = current as { url: string; owner: Chooser | null } | null; // set by a concurrent sync while we were decoding
    if (started?.url === url && started.owner === active) {
      return;
    } // another sync (a second click) already started it
    const owner = active,
      source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = owner === null;
    if (owner) {
      source.onended = () => {
        // the original's end-of-song callback: the next pick starts at once
        if (current?.source !== source) {
          return;
        }
        owner.advance();
        wanted = owner.current();
        current = null;
        const gap = deps.gapSeconds ?? 0;
        if (gap > 0) {
          cancelGap = schedule(() => {
            cancelGap = null;
            void sync();
          }, gap * 1000);
        } else {
          void sync();
        }
      };
    }
    source.connect(musicBus);
    source.start();
    current = { url, source, owner };
    if (owner) {
      decode(owner.upcoming()).catch(() => {});
    } // the next pick is ready when this one ends
  };

  return {
    /** Start the context; call from a user gesture (pointer / key). Safe to call again. */
    unlock: () => {
      if (!ctx) {
        ctx = deps.createContext();
        musicBus = ctx.createGain();
        musicBus.connect(ctx.destination);
        sfxBus = ctx.createGain();
        sfxBus.connect(ctx.destination);
        applyVolumes();
      }
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      void sync();
    },
    isUnlocked: () => ctx !== null,
    /** What to play: one url (looped), a list of urls or a Chooser (one track after the other), null = silence. Takes effect at once when unlocked, else on unlock. */
    play: (what: string | string[] | Chooser | null) => {
      let next: Chooser | null;
      if (what === null || typeof what === "string") {
        next = null;
      } else if (Array.isArray(what)) {
        next = listChooser(what);
      } else {
        next = what;
      }
      if (next && active?.key === next.key) {
        return;
      } // the same sequence goes on
      stopGap(); // a mode change plays at once
      active = next;
      wanted = next ? next.current() : (what as string | null);
      void sync();
    },
    nowPlaying: () => current?.url ?? null,
    setMusicVolume: (v: number) => {
      musicVolume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
      applyVolumes();
    }, // NaN (a settings object without the key) must not mute
    setSoundVolume: (v: number) => {
      soundVolume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
      applyVolumes();
    },
    /** One-shot effect (not looped). `gain` 0..1 scales it, `pan` -1 (left) .. 1 (right) places it; at most SFX_VOICES sound at once. */
    sfx: async (url: string, opts: { gain?: number; pan?: number } = {}) => {
      if (!ctx || !sfxBus || soundVolume === 0 || voices >= SFX_VOICES || opts.gain === 0) {
        return;
      }
      voices++;
      const done = () => {
        voices--;
      };
      let buffer: unknown;
      try {
        buffer = await decode(url);
      } catch (e) {
        console.warn("sfx: cannot load", url, e);
        done();
        return;
      }
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = false;
      let out: { connect(n: unknown): void } = s;
      if (opts.gain !== undefined) {
        const g = ctx.createGain();
        g.gain.value = Math.max(0, Math.min(1, opts.gain));
        out.connect(g);
        out = g;
      }
      if (opts.pan !== undefined && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, opts.pan));
        out.connect(p);
        out = p;
      }
      out.connect(sfxBus);
      s.onended = done;
      s.start();
    },
    /** The effects volume 0..1 (the native sound volume byte DAT_004dda87 over 255). */
    soundVolume: () => soundVolume,
    /** An effect whose gain (0..1) and pan (-1..1) can change while it sounds; starts once its sound is decoded. The caller keeps the count of voices. */
    voice: (url: string, gain: number, pan: number): SfxVoice => {
      let on = !!ctx && !!sfxBus && soundVolume > 0;
      let src: ReturnType<AudioCtxLike["createBufferSource"]> | null = null;
      let g: ReturnType<AudioCtxLike["createGain"]> | null = null;
      let p: { pan: { value: number } } | null = null;
      const clampG = (v: number) => Math.max(0, Math.min(1, v)),
        clampP = (v: number) => Math.max(-1, Math.min(1, v));
      const v: SfxVoice = {
        setGain: (x) => {
          gain = x;
          if (g) {
            g.gain.value = clampG(x);
          }
        },
        setPan: (x) => {
          pan = x;
          if (p) {
            p.pan.value = clampP(x);
          }
        },
        stop: () => {
          on = false;
          src?.stop();
        },
        playing: () => on,
      };
      if (!on) {
        return v;
      }
      const c = ctx!,
        bus = sfxBus!;
      decode(url).then(
        (buffer) => {
          if (!on) {
            return;
          }
          const s = c.createBufferSource();
          s.buffer = buffer;
          s.loop = false;
          g = c.createGain();
          g.gain.value = clampG(gain);
          s.connect(g);
          let out: { connect(n: unknown): void } = g;
          if (c.createStereoPanner) {
            const sp = c.createStereoPanner();
            sp.pan.value = clampP(pan);
            out.connect(sp);
            out = sp;
            p = sp;
          }
          out.connect(bus);
          s.onended = () => {
            on = false;
          };
          src = s;
          s.start();
        },
        (e) => {
          console.warn("sfx: cannot load", url, e);
          on = false;
        },
      );
      return v;
    },
    pause: () => ctx?.suspend(),
    resume: () => ctx?.resume(),
  };
};
