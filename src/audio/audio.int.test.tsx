// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createPlayer, type AudioCtxLike } from "./player";
import {
  AudioHost,
  resetPlayer,
  setBattleMusic,
  setGameOverMusic,
  useBattleMusic,
  useMusic,
} from "./index";
import {
  BATTLE_TRACKS,
  createNoRepeatPick,
  ORDINARY_TRACKS,
  pickBattleTrack,
  RACE_TRACK,
  TRACK_KEYS,
  trackUrl,
} from "./tracks";
import { useGame } from "../app/store";
import { useState } from "react";
import { PlateButton } from "../components/PlateButton/PlateButton";
import { Checkbox } from "../ui/Checkbox";

/** A tab-like toggle: pressing it re-keys the node, so the pointer-up lands on a new element. */
const Tab = () => {
  const [k, setK] = useState(0);
  return (
    <div
      key={k}
      data-tab=""
      role="button"
      onPointerDown={() => setK((x) => x + 1)}
    />
  );
};

// A fake AudioContext that records what is started and stopped.
const makeFake = () => {
  const log: string[] = [];
  const state = {
    ctxCreated: 0,
    state: "suspended",
    sources: [] as {
      end: () => void;
      url: unknown;
      loop: boolean;
      started: boolean;
      stopped: boolean;
    }[],
    decoded: [] as string[],
    busGains: [] as { gain: { value: number } }[],
  };
  const ctx: AudioCtxLike = {
    currentTime: 0,
    destination: "dest",
    get state() {
      return state.state;
    },
    resume: async () => {
      state.state = "running";
      log.push("resume");
    },
    suspend: async () => {
      state.state = "suspended";
      log.push("suspend");
    },
    createGain: () => {
      const g = { gain: { value: 1 }, connect() {}, disconnect() {} };
      state.busGains.push(g);
      return g;
    },
    createBufferSource: () => {
      const s = {
        buffer: null as unknown,
        loop: false,
        connect() {},
        start() {
          rec.started = true;
        },
        stop() {
          rec.stopped = true;
        },
        onended: null,
      };
      const rec = {
        end: () => (s.onended as (() => void) | null)?.(),
        get url() {
          return s.buffer;
        },
        get loop() {
          return s.loop;
        },
        started: false,
        stopped: false,
      };
      state.sources.push(rec);
      return s;
    },
    decodeAudioData: async (b) => `decoded:${new TextDecoder().decode(b)}`,
  };
  const deps = {
    createContext: () => {
      state.ctxCreated++;
      return ctx;
    },
    fetchBytes: async (url: string) => {
      state.decoded.push(url);
      return new TextEncoder().encode(url).buffer as ArrayBuffer;
    },
  };
  return { ctx, state, deps, log };
};
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const last = (f: ReturnType<typeof makeFake>) => f.state.sources.at(-1)!;

describe("track table", () => {
  it("every race has a theme, the urls follow the folder layout, and the lists are the native ones", () => {
    expect(
      Object.values(RACE_TRACK).every((k) =>
        (TRACK_KEYS as readonly string[]).includes(k),
      ),
    ).toBe(true);
    expect(trackUrl("intro2")).toBe("/audio/music/intro2.ogg");
    expect(ORDINARY_TRACKS).toEqual([
      "rif11",
      "rif12",
      "rif16",
      "rif18",
      "rif20",
    ]);
    expect(BATTLE_TRACKS).toEqual([
      "rif06",
      "earth",
      "intro2",
      "rif07",
      "rif09",
      "rif21",
    ]);
  });
});

describe("a battle's pick", () => {
  it("is a battle track, never the previous battle's, and follows the rng", () => {
    for (const prev of [null, ...BATTLE_TRACKS])
      for (const r of [0, 0.5, 0.999]) {
        const k = pickBattleTrack(prev, () => r);
        expect(BATTLE_TRACKS).toContain(k);
        expect(k).not.toBe(prev);
      }
    expect(pickBattleTrack(null, () => 0)).toBe("rif06");
    expect(pickBattleTrack("rif06", () => 0)).toBe("earth");
  });
});

describe("the ordinary list's pick (0x004aa0c0)", () => {
  it("is random and never the same track twice in a row", () => {
    const keys = ["a", "b", "c", "d", "e"] as const;
    for (const seed of [0, 0.3, 0.99]) {
      let n = 0;
      const p = createNoRepeatPick(keys, () => (seed + n++ * 0.13) % 1);
      const seq = [p.current()];
      for (let i = 0; i < 60; i++) {
        expect(p.upcoming()).toBe((p.advance(), p.current()));
        seq.push(p.current());
      }
      for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
    }
    // a constant rng cannot make it repeat
    const c = createNoRepeatPick(keys, () => 0);
    const cs = [c.current()];
    for (let i = 0; i < 6; i++) {
      c.advance();
      cs.push(c.current());
    }
    expect(cs).toEqual(["a", "b", "a", "b", "a", "b", "a"]);
    expect(createNoRepeatPick(keys, () => 0.999).current()).toBe("e");
  });
});

describe("player", () => {
  it("makes no context before a gesture; plays the wanted track after unlock, looped, once; a new track replaces the old at once", async () => {
    const f = makeFake();
    const p = createPlayer(f.deps);
    p.play("/a.ogg");
    await flush();
    expect(f.state.ctxCreated).toBe(0);
    expect(p.isUnlocked()).toBe(false);
    p.unlock();
    await flush();
    expect(f.state.ctxCreated).toBe(1);
    expect(f.log).toContain("resume");
    expect(p.nowPlaying()).toBe("/a.ogg");
    expect(f.state.sources).toHaveLength(1);
    expect(f.state.sources[0]).toMatchObject({
      url: "decoded:/a.ogg",
      loop: true,
      started: true,
    });
    p.unlock();
    p.play("/a.ogg");
    await flush();
    expect(f.state.sources).toHaveLength(1); // same track: nothing restarts
    p.play("/b.ogg");
    await flush();
    expect(f.state.sources).toHaveLength(2);
    expect(f.state.sources[0].stopped).toBe(true); // the old one stops (no fade)
    expect(p.nowPlaying()).toBe("/b.ogg");
    p.play(null);
    await flush();
    expect(p.nowPlaying()).toBeNull();
    expect(f.state.decoded).toEqual(["/a.ogg", "/b.ogg"]);
  });
  it("a track that changed while it was loading is dropped; a missing file is silence", async () => {
    const f = makeFake();
    const p = createPlayer({
      ...f.deps,
      fetchBytes: async (u) => {
        if (u === "/bad.ogg") throw new Error("404");
        await new Promise((r) => setTimeout(r, 5));
        return f.deps.fetchBytes(u);
      },
    });
    p.unlock();
    p.play("/a.ogg");
    p.play("/b.ogg");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(p.nowPlaying()).toBe("/b.ogg");
    expect(f.state.sources).toHaveLength(1);
    p.play("/bad.ogg");
    await flush();
    expect(p.nowPlaying()).toBeNull();
  });
  it("volumes scale the buses; effects play one-shot and not at volume 0", async () => {
    const f = makeFake();
    const p = createPlayer(f.deps);
    p.setMusicVolume(0.5);
    p.setSoundVolume(0.25);
    p.unlock();
    expect(f.state.busGains.slice(0, 2).map((g) => g.gain.value)).toEqual([
      0.5, 0.25,
    ]);
    await p.sfx("/s.ogg");
    expect(f.state.sources.at(-1)).toMatchObject({
      loop: false,
      started: true,
    });
    const n = f.state.sources.length;
    p.setSoundVolume(0);
    await p.sfx("/s.ogg");
    expect(f.state.sources).toHaveLength(n);
  });
  it("a gap of silence follows a list track that ended by itself; a mode change cancels it; looped tracks have none", async () => {
    const f = makeFake();
    const timers: { fn: () => void; ms: number; live: boolean }[] = [];
    const p = createPlayer({
      ...f.deps,
      gapSeconds: 5,
      schedule: (fn, ms) => {
        const t = { fn, ms, live: true };
        timers.push(t);
        return () => {
          t.live = false;
        };
      },
    });
    const fire = async () => {
      const t = timers.at(-1)!;
      if (t.live) {
        t.live = false;
        t.fn();
      }
      await flush();
    };
    p.unlock();
    p.play(["/a.ogg", "/b.ogg"]);
    await flush();
    last(f).end();
    await flush();
    expect(p.nowPlaying()).toBeNull();
    expect(timers.at(-1)!.ms).toBe(5000); // silence for 5 s
    p.unlock();
    p.play(["/a.ogg", "/b.ogg"]);
    await flush();
    expect(p.nowPlaying()).toBeNull(); // asking for the same list (or a second gesture) does not cut the gap
    await fire();
    expect(p.nowPlaying()).toBe("/b.ogg");
    last(f).end();
    await flush(); // a second gap, cancelled by a mode change
    expect(p.nowPlaying()).toBeNull();
    p.play("/loop.ogg");
    await flush();
    expect(p.nowPlaying()).toBe("/loop.ogg");
    expect(timers.at(-1)!.live).toBe(false);
    const n = f.state.sources.length;
    await fire();
    expect(f.state.sources).toHaveLength(n); // the cancelled timer does nothing
    last(f).end();
    await flush();
    expect(p.nowPlaying()).toBe("/loop.ogg"); // a looped track never ends by itself: no gap
    expect(timers.filter((t) => t.live)).toHaveLength(0);
  });

  it("a list plays its tracks once each in order and starts over; the next track starts at once when one ends, already decoded", async () => {
    const f = makeFake();
    const p = createPlayer(f.deps);
    p.unlock();
    p.play(["/a.ogg", "/b.ogg", "/c.ogg"]);
    await flush();
    expect(p.nowPlaying()).toBe("/a.ogg");
    expect(f.state.sources[0].loop).toBe(false);
    expect(f.state.decoded).toEqual(["/a.ogg", "/b.ogg"]); // the next one is fetched in the background
    p.play(["/a.ogg", "/b.ogg", "/c.ogg"]);
    await flush();
    expect(f.state.sources).toHaveLength(1); // the same list keeps going
    for (const url of ["/b.ogg", "/c.ogg", "/a.ogg"]) {
      last(f).end();
      await flush();
      expect(p.nowPlaying()).toBe(url);
    } // no pause
    p.play("/single.ogg");
    await flush();
    expect(p.nowPlaying()).toBe("/single.ogg");
    expect(last(f).loop).toBe(true);
  });
});

describe("AudioHost", () => {
  beforeEach(() => {
    cleanup();
    useGame.setState({
      screen: "menu",
      playerRace: "",
      settings: {
        ...useGame.getState().settings,
        musicPercent: 97,
        soundPercent: 100,
      },
    });
  });

  it("a menu opened without a gesture is silent; the first press anywhere starts a list track once; more presses do not stack a second copy", async () => {
    const f = makeFake();
    const p = resetPlayer(f.deps, () => 0);
    render(<AudioHost />);
    await flush();
    expect(f.state.ctxCreated).toBe(0);
    expect(f.state.state).toBe("suspended");
    expect(p.nowPlaying()).toBeNull();
    fireEvent.pointerDown(window);
    fireEvent.pointerDown(window);
    fireEvent.keyDown(window, { key: "a" });
    await flush();
    expect(f.state.state).toBe("running");
    expect(p.nowPlaying()).toBe(trackUrl("rif11")); // rng 0: the first of the list
    expect(f.state.sources.filter((x) => x.started)).toHaveLength(1);
    last(f).end();
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif12")); // the next pick follows at once
  });

  it("one list plays on across every screen, from the main menu on; changing screens does not restart it", async () => {
    const f = makeFake();
    const p = resetPlayer(f.deps, () => 0);
    render(<AudioHost />);
    fireEvent.pointerDown(window);
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif11"));
    last(f).end();
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif12"));
    for (const screen of [
      "starmap",
      "tech",
      "economy",
      "design",
      "diplomacy",
      "menu",
    ] as const) {
      act(() => useGame.setState({ screen }));
      await flush();
      expect(p.nowPlaying()).toBe(trackUrl("rif12"));
    }
    expect(f.state.sources).toHaveLength(2);
  });

  it("a battle loops one battle track for its whole length, a different one each battle, and beats game over and an audience; the list resumes after", async () => {
    const f = makeFake();
    const p = resetPlayer(f.deps, () => 0);
    render(<AudioHost />);
    fireEvent.pointerDown(window);
    await flush();
    const Fight = ({ on }: { on: boolean }) => {
      useBattleMusic(on);
      return null;
    };
    const r = render(<Fight on />);
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif06"));
    expect(last(f).loop).toBe(true);
    act(() => setGameOverMusic("victory"));
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif06")); // a battle beats game over
    r.unmount();
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("victory"));
    act(() => setGameOverMusic(null));
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif11")); // the list goes on
    act(() => setBattleMusic(true));
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("earth")); // not the previous battle's rif06
    act(() => setBattleMusic(true));
    await flush();
    expect(f.state.sources.filter((x) => x.started && !x.stopped).length).toBe(
      1,
    ); // already on: nothing restarts
    act(() => setBattleMusic(false));
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif11"));
  });

  it("a settings object without the volume keys (an old tab) does not mute the music", async () => {
    const f = makeFake();
    resetPlayer(f.deps, () => 0);
    const {
      musicPercent: _m,
      soundPercent: _s,
      ...rest
    } = useGame.getState().settings;
    useGame.setState({ settings: rest as never });
    render(<AudioHost />);
    fireEvent.pointerDown(window);
    await flush();
    expect(f.state.busGains[0].gain.value).toBe(1);
  });

  it("a failed download is reported, not swallowed", async () => {
    const f = makeFake();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    resetPlayer({
      ...f.deps,
      fetchBytes: async () => {
        throw new Error("404");
      },
    });
    render(<AudioHost />);
    fireEvent.pointerDown(window);
    await flush();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("the volume settings reach the buses (percent)", async () => {
    const f = makeFake();
    resetPlayer(f.deps, () => 0);
    render(<AudioHost />);
    fireEvent.keyDown(window, { key: "a" });
    await flush();
    expect(f.state.busGains[0].gain.value).toBeCloseTo(0.97);
    act(() =>
      useGame.setState((g) => ({
        settings: { ...g.settings, musicPercent: 0, soundPercent: 50 },
      })),
    );
    expect(f.state.busGains[0].gain.value).toBe(0);
    expect(f.state.busGains[1].gain.value).toBe(0.5);
  });

  it("buttons press with the game's PRESS sound, other clicks do not", async () => {
    const f = makeFake();
    resetPlayer(f.deps, () => 0);
    const { container } = render(
      <>
        <AudioHost />
        <button className="b">x</button>
        <div className="d">y</div>
      </>,
    );
    await flush();
    fireEvent.pointerDown(container.querySelector(".d")!);
    await flush();
    expect(f.state.decoded).toEqual([trackUrl("rif11"), trackUrl("rif12")]); // the track and the next pick; no click sound
    fireEvent.pointerDown(container.querySelector(".b")!);
    fireEvent.pointerUp(container.querySelector(".b")!);
    fireEvent.click(container.querySelector(".b")!);
    await flush();
    expect(f.state.decoded).toEqual([
      trackUrl("rif11"),
      trackUrl("rif12"),
      "/audio/sfx/press.ogg",
    ]);
  });

  it("a button plays PRESS on pointer-down and nothing on release; a toggle (tab, checkbox) plays RELEASE at the click; disabled ones are silent", async () => {
    const f = makeFake();
    resetPlayer(f.deps, () => 0);
    const { container } = render(
      <>
        <AudioHost />
        <PlateButton onPress={() => {}}>Go</PlateButton>
        <PlateButton onPress={() => {}} selected={false}>
          Tab
        </PlateButton>
        <PlateButton onPress={() => {}} disabled>
          Off
        </PlateButton>
        <Checkbox checked={false} onChange={() => {}} label="c" />
      </>,
    );
    fireEvent.pointerDown(window);
    await flush();
    const sfx = () =>
      f.state.decoded.filter((u) => u.startsWith("/audio/sfx/")).join(",");
    const count = () => f.state.sources.length;
    const [go, tab, off] = Array.from(container.querySelectorAll(".button"));
    const n = count();
    fireEvent.pointerDown(go);
    await flush();
    fireEvent.pointerUp(go);
    fireEvent.click(go);
    await flush();
    expect(sfx()).toBe("/audio/sfx/press.ogg");
    expect(count()).toBe(n + 1); // press only
    fireEvent.pointerDown(tab);
    await flush();
    fireEvent.pointerUp(tab);
    fireEvent.click(tab);
    await flush();
    expect(sfx()).toBe("/audio/sfx/press.ogg,/audio/sfx/release.ogg");
    expect(count()).toBe(n + 3); // press at down, release at click
    const box = container.querySelector("input[type=checkbox]")!;
    fireEvent.pointerDown(box);
    await flush();
    fireEvent.click(box);
    await flush();
    expect(count()).toBe(n + 5);
    fireEvent.pointerDown(off);
    fireEvent.pointerUp(off);
    fireEvent.click(off);
    await flush();
    expect(count()).toBe(n + 5);
  });

  it("useMusic (a diplomatic audience) plays that empire's theme looped while mounted; the game list goes on afterwards", async () => {
    const f = makeFake();
    const p = resetPlayer(f.deps, () => 0);
    useGame.setState({ screen: "diplomacy", playerRace: "Чуловеки" });
    const Talk = () => {
      useMusic("vagal");
      return null;
    };
    render(<AudioHost />);
    fireEvent.pointerDown(window);
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif11"));
    last(f).end();
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif12"));
    const r = render(<Talk />);
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("vagal"));
    expect(last(f).loop).toBe(true);
    r.unmount();
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("rif12")); // the list resumes with the track it was on
  });

  it("game over beats an audience beats the list; victory and failure loop", async () => {
    const f = makeFake();
    const p = resetPlayer(f.deps, () => 0);
    useGame.setState({ screen: "starmap" });
    render(<AudioHost />);
    fireEvent.pointerDown(window);
    await flush();
    const Talk = () => {
      useMusic("erian");
      return null;
    };
    render(<Talk />);
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("erian"));
    act(() => setGameOverMusic("victory"));
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("victory"));
    expect(last(f).loop).toBe(true);
    act(() => setGameOverMusic("failure"));
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("failure"));
    act(() => setGameOverMusic(null));
    await flush();
    expect(p.nowPlaying()).toBe(trackUrl("erian"));
    cleanup();
    await flush();
  });
});
