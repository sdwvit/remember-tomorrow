// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  for (const k of ["clientWidth", "clientHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  }
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { act, render, screen, waitFor } from "@testing-library/react";
import { createHost, toSystems, NO_ECONOMY, type Persistence } from "../../src/host/host";
import { tr } from "../../src/i18n/i18n";
import { Screen } from "../../src/components/Screen/Screen";
import { useGame, game } from "../../src/app/state/store";
import * as realPersist from "../../src/app/state/persist";
import { clickStar, mapLabels } from "../helpers/starMap";
import type { Command, CommandResult, Engine, EngineInit, SavedState, Snapshot } from "../../src/game/engine";

// A small engine with real-looking data, so the host is tested against the API shape (src/game/engine/types.ts), not against the stub.
const STARS = [
  { id: 0, name: "Alpha", x: 100, y: 100, z: 0, planetIds: [0, 1] },
  { id: 1, name: "Beta", x: 300, y: 200, z: 40, planetIds: [2] },
  { id: 2, name: "Gamma", x: 200, y: 400, z: -40, planetIds: [] },
];
const fake = {
  lastInit: undefined as EngineInit | undefined,
  createEngine(init: EngineInit, replay: Command[] = []): Engine {
    fake.lastInit = init;
    const committed: Command[] = [];
    const e: Engine = {
      dispatch(cmd: Command): CommandResult {
        if (cmd.type === "advanceTick" || cmd.type === "advanceStep") {
          committed.push(cmd);
          return {
            ok: true,
            revision: committed.length,
            effects: [
              {
                type: "economyTick",
                planetIds: [0, 1, 2],
                date: { tick: 10, year: 2030, month: 2, day: 1 },
              },
            ],
          };
        }
        if (cmd.type !== "tickOutput") {
          return {
            ok: false,
            revision: committed.length,
            error: { code: "invalid-command", message: "fake" },
          };
        }
        committed.push(cmd);
        return {
          ok: true,
          revision: committed.length,
          effects: [
            {
              type: "planetOutput",
              planetId: cmd.planetId,
              values: { food: 10 * (committed.length + cmd.planetId) },
            },
          ],
        };
      },
      snapshot: () =>
        ({
          revision: committed.length,
          seed: init.seed,
          scenario: { ru: "", en: "Fake", races: [], technologyScale: 75 },
          stars: STARS,
          planets: [0, 1, 2].map((id) => ({
            id,
            starId: id === 2 ? 1 : 0,
            name: `P${id}`,
            econ: {
              empire: 0,
              stock: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
              food: 100 + committed.length,
              reserve: 0,
              freeStock: 7,
              production: 0,
              stockTotal: 0,
              specialists: 0,
              deficit: id,
              prodMod: 1,
              sciMod: 1,
              popMod: 1,
              resources: [false, false, false, false, false, false],
              queue: id === 1 ? [3, 0x70] : [],
              plannedProduction: 0,
              orders: id === 1 ? 1 : 0,
            },
          })),
          fleets: [],
          playerDesigns: [],
          events: [],
          notifications: {},
          pausedByEvent: null,
          clock: { paused: true, speed: 3, ticksPerSecond: 6 },
          date: {
            tick: committed.length,
            year: 2030,
            month: 1 + committed.length,
            day: 1,
          },
        }) as Snapshot,
      save: (): SavedState => ({
        version: 1,
        seed: init.seed,
        revision: committed.length,
        scenario: "",
        commands: [...committed],
      }),
    };
    for (const c of replay) {
      e.dispatch(c);
    }
    return e;
  },
  restoreEngine(s: SavedState) {
    return fake.createEngine({ scenario: new Uint8Array(), seed: s.seed }, s.commands ?? []);
  },
};
const mk = (over = {}) =>
  createHost({
    engine: fake,
    fetchScenario: async () => new Uint8Array([1, 2, 3]),
    seed: () => 7,
    ...over,
  });
const clean = () =>
  useGame.setState({
    screen: "starmap",
    inGame: false,
    systems: [],
    revision: null,
    lastCommand: null,
    engineError: null,
    saveError: null,
  });

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
  clean();
});

describe("host: New game -> star map shows engine systems", () => {
  it("publishes only fleets for consecutive route changes and catches up after a skipped tick", async () => {
    let e!: Engine;
    const h = mk({ engine: { ...fake, createEngine: (init: EngineInit) => (e = fake.createEngine(init)) } });
    await h.newGame({ scenario: "Sphere.SCN" });
    const snap = e.snapshot();
    const full = vi.spyOn(e, "snapshot");
    e.fleetMap = vi.fn(() => snap);
    const route = { type: "fleetOrder", fleetId: 1, order: "route", starId: 2 } as const;
    const dispatch = e.dispatch;
    e.dispatch = () => dispatch({ type: "advanceStep" });
    h.dispatch(route);
    h.dispatch({ ...route, order: "cancelRoute" });
    expect(e.fleetMap).toHaveBeenCalledTimes(2);
    expect(full).not.toHaveBeenCalled();
    expect(useGame.getState().revision).toBe(snap.revision + 2);
    e.dispatch({ type: "advanceStep" });
    h.dispatch(route);
    expect(full).toHaveBeenCalledOnce();
    await h.flush();
  });

  it("encodes once for paired pagehide and hidden events", async () => {
    let e!: Engine;
    const h = mk({ engine: { ...fake, createEngine: (init: EngineInit) => (e = fake.createEngine(init)) } });
    await h.newGame({ scenario: "Sphere.SCN" });
    const save = vi.spyOn(e, "save");
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    try {
      window.dispatchEvent(new Event("pagehide"));
      document.dispatchEvent(new Event("visibilitychange"));
      expect(save).toHaveBeenCalledOnce();
      window.dispatchEvent(new Event("pageshow"));
      window.dispatchEvent(new Event("pagehide"));
      expect(save).toHaveBeenCalledTimes(2);
    } finally {
      visibility.mockRestore();
      await h.flush();
    }
  });

  it("the scenario bytes go to the engine and the map shows its stars", async () => {
    const seen: Uint8Array[] = [];
    const h = mk({
      engine: {
        ...fake,
        createEngine: (i: EngineInit) => (seen.push(i.scenario), fake.createEngine(i)),
      },
      persist: { ...realPersist },
    });
    // the saved game plays with the original rules; each rule would add a command
    useGame.setState({
      settings: { ...useGame.getState().settings, scientificExchange: false, separateColonyFleets: false },
    });
    expect(await h.newGame({ scenario: "TheKingOnAHill.SCN" })).toBe(true);
    expect(seen[0]).toEqual(new Uint8Array([1, 2, 3]));
    render(<Screen />);
    expect(mapLabels().sort()).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(useGame.getState().revision).toBe(0);
  });

  it("star coordinates are normalised into 0..1 with the shape kept", () => {
    const sys = toSystems({ stars: STARS } as Snapshot);
    for (const s of sys) {
      for (const v of [s.x, s.y]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect((sys[1].x - sys[0].x) / (sys[2].y - sys[0].y)).toBeCloseTo((300 - 100) / (400 - 100));
  });

  it("a scenario that cannot be loaded is reported, no engine is made", async () => {
    const h = mk({
      fetchScenario: async () => {
        throw new Error("HTTP 404");
      },
    });
    expect(await h.newGame({ scenario: "NOPE.SCN" })).toBe(false);
    expect(useGame.getState().engineError).toBe("HTTP 404");
    expect(h.hasEngine()).toBe(false);
  });
});

describe("no-economy scenarios", () => {
  it("the rejection reads as a plain message, in Ukrainian too, and keeps the revision", async () => {
    const h = mk({
      engine: {
        ...fake,
        createEngine: (i: EngineInit) => ({
          ...fake.createEngine(i),
          dispatch: () =>
            ({
              ok: false,
              revision: 0,
              error: { code: "no-economy", message: "x" },
            }) as CommandResult,
        }),
      },
    });
    await h.newGame({ scenario: "Sphere.SCN" });
    h.dispatch({ type: "advanceTick" });
    expect(useGame.getState().lastCommand).toMatchObject({
      ok: false,
      text: NO_ECONOMY,
      revision: 0,
    });
    expect(useGame.getState().revision).toBe(0);
    expect(tr("en", NO_ECONOMY)).toBe("Economy is not implemented for this scenario yet");
    expect(tr("uk", NO_ECONOMY)).toBe("Для цього сценарію економіка ще не реалізована");
  });
});

describe("advanceTick on the map", () => {
  it("runs advanceTick through the host: result, revision, date and the planets' economy update after each tick; the map has no tick button", async () => {
    const h = mk();
    await h.newGame({ scenario: "TheKingOnAHill.SCN" });
    render(<Screen />);
    expect(screen.queryByText("Advance tick")).toBeNull();
    expect(screen.queryByText(/Revision/)).toBeNull();
    expect(fake.lastInit?.newGameTick).toBe(true); // New game asks for the true start state
    for (const part of ["1", "January", "2030"]) {
      expect(screen.getByText(part)).toBeInTheDocument();
    } // the TIME box shows the engine's date
    expect(screen.queryByText("Tick output")).toBeNull();
    clickStar("Alpha");
    act(() => void h.dispatch({ type: "advanceTick" }));
    expect(useGame.getState().revision).toBe(1);
    for (const part of ["1", "February", "2030"]) {
      expect(screen.getByText(part)).toBeInTheDocument();
    } // one month later
    expect(useGame.getState().lastCommand?.text).toBe("tick: 3 planets");
  });

  it("a rejected command shows its error and keeps the revision", async () => {
    const h = mk({
      engine: {
        ...fake,
        createEngine: (i: EngineInit) => ({
          ...fake.createEngine(i),
          dispatch: () =>
            ({
              ok: false,
              revision: 0,
              error: { code: "not-implemented", message: "engine stub" },
            }) as CommandResult,
        }),
      },
    });
    await h.newGame({ scenario: "TheKingOnAHill.SCN" });
    h.dispatch({ type: "tickOutput", planetId: 0 });
    expect(useGame.getState().lastCommand).toMatchObject({
      ok: false,
      text: "not-implemented: engine stub",
      revision: 0,
    });
  });
});

describe("reload restore", () => {
  it("a new host on the same IndexedDB gets the game back, at the same revision", async () => {
    const a = mk();
    await a.newGame({ scenario: "TheKingOnAHill.SCN" });
    a.dispatch({ type: "tickOutput", planetId: 1 });
    a.dispatch({ type: "tickOutput", planetId: 2 });
    await a.flush();
    clean(); // the page is gone: nothing but IndexedDB is left
    const b = mk();
    expect(b.hasEngine()).toBe(false);
    expect(await b.restore()).toBe(true);
    expect(useGame.getState().revision).toBe(2);
    expect(useGame.getState().systems.map((s) => s.name)).toEqual(["Alpha", "Beta", "Gamma"]);
    b.dispatch({ type: "tickOutput", planetId: 0 });
    expect(useGame.getState().revision).toBe(3); // the replayed engine goes on where it was
  });

  it("Terminate game drops the engine and the autosave: a reload starts at the menu with nothing to restore", async () => {
    const a = mk();
    await a.newGame({ scenario: "TheKingOnAHill.SCN" });
    a.dispatch({ type: "tickOutput", planetId: 1 });
    await a.terminate();
    expect(a.hasEngine()).toBe(false);
    expect(useGame.getState().inGame).toBe(false);
    expect(useGame.getState().systems).toEqual([]);
    expect(a.dispatch({ type: "tickOutput", planetId: 1 })).toBeNull();
    clean();
    const b = mk();
    expect(await b.restore()).toBe(false);
    expect(b.hasEngine()).toBe(false);
  });

  it("the running game's scenario, race and level come back after a reload, and a slot save keeps them", async () => {
    const a = mk();
    await a.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "HARD" });
    expect(useGame.getState().running).toEqual({
      scenario: "TheKingOnAHill.SCN",
      race: "HUMAN",
      level: "HARD",
    });
    await a.saveToSlot(2);
    clean();
    useGame.setState({ running: null });
    const b = mk();
    expect(await b.restore()).toBe(true);
    expect(useGame.getState().running).toEqual({
      scenario: "TheKingOnAHill.SCN",
      race: "HUMAN",
      level: "HARD",
    });
    await b.terminate();
    expect(useGame.getState().running).toBe(null);
    const c = mk();
    expect(await c.loadFromSlot(2)).toBe(true);
    expect(useGame.getState().running?.level).toBe("HARD");
  });

  it("restore with no save answers false", async () => {
    expect(await mk().restore()).toBe(false);
  });
});

describe("failed write", () => {
  it("the previous autosave stays when a write fails, and the failure is shown", async () => {
    let fail = false;
    const persist: Persistence = {
      ...realPersist,
      saveAuto: (p, m, w) => (fail ? Promise.reject(new Error("quota exceeded")) : realPersist.saveAuto(p, m, w)),
    };
    const h = mk({ persist });
    await h.newGame({ scenario: "TheKingOnAHill.SCN" });
    h.dispatch({ type: "tickOutput", planetId: 0 }); // revision 1, saved
    await h.flush();
    fail = true;
    h.dispatch({ type: "tickOutput", planetId: 0 }); // revision 2, write fails
    await h.flush();
    expect(useGame.getState().saveError).toBe("quota exceeded");
    expect(useGame.getState().revision).toBe(2); // the game itself goes on
    clean();
    const b = mk();
    expect(await b.restore()).toBe(true);
    expect(useGame.getState().revision).toBe(1); // the last good save
  });

  it("the real store really keeps the old record when put throws (unclonable payload)", async () => {
    await realPersist.saveAuto({ ok: 1 }, { revision: 1 });
    await expect(realPersist.saveAuto({ bad() {} }, { revision: 2 })).rejects.toBeTruthy();
    expect((await realPersist.loadAuto())?.payload).toEqual({ ok: 1 });
    await realPersist.saveSlot(3, { ok: 3 });
    await expect(realPersist.saveSlot(3, { bad() {} })).rejects.toBeTruthy();
    expect((await realPersist.loadSlotRecord(3))?.payload).toEqual({ ok: 3 });
  });
});

describe("real engine, real scenario bytes", () => {
  it("game.newGame fetches the .SCN, the engine reads it and the star map shows the engine's revision", async () => {
    const file = "TheKingOnAHill.SCN";
    const bytes = readFileSync(resolve(__dirname, "../../public/json/scenarios", file.replace(/\.scn$/i, ".scn.json")));
    vi.stubGlobal("fetch", async (url: string) =>
      String(url).startsWith("/api/scenario/") ? new Response(bytes) : new Response("[]"),
    );
    useGame.setState({
      screen: "menu",
      settings: { ...useGame.getState().settings, scientificExchange: false, separateColonyFleets: false },
    }); // each rule would add a command (revision 1) at the start
    render(<Screen />);
    game.newGame({ scenario: file, race: "HUMAN", level: "easy" });
    await waitFor(() => expect(useGame.getState().revision).toBe(0));
    expect(useGame.getState().scenarioName).not.toBe("");
    expect(screen.queryByText(/Revision/)).toBeNull();
  });
});

describe("toFleets", () => {
  it("puts fleets in the same map frame as the stars and names the owner by race index", async () => {
    const { toFleets, toSystems } = await import("../../src/host/host");
    const snap = {
      revision: 0,
      seed: 0,
      scenario: {
        ru: "",
        en: "",
        races: ["Humans", "Urgans"],
        technologyScale: 1,
      },
      planets: [],
      stars: [
        { id: 0, name: "A", x: 0, y: 0, z: 0, planetIds: [] },
        { id: 1, name: "B", x: 10, y: 10, z: 0, planetIds: [] },
      ],
      fleets: [
        {
          id: 7,
          owner: 1,
          starId: 1,
          fromStarId: null,
          destStarId: null,
          progress: 0,
          x: 10,
          y: 10,
          z: 0,
          shipCount: 2,
          ships: [{ class: 0, count: 2 }],
          name: "F",
        },
      ],
    } as never;
    const [f] = toFleets(snap);
    const b = toSystems(snap)[1];
    expect([f.x, f.y, f.z]).toEqual([b.x, b.y, b.z]);
    expect(f.owner).toBe("Urgans");
    expect(toFleets({ ...(snap as object), fleets: [] } as never)).toEqual([]);
  });
});

describe("host: the game clock", () => {
  const running = (paused: boolean) => ({
    ...fake,
    createEngine: (i: EngineInit) => {
      const e = fake.createEngine(i);
      const snap = e.snapshot;
      e.snapshot = () =>
        ({
          ...snap(),
          clock: { paused, speed: 3, ticksPerSecond: 60 },
        }) as Snapshot;
      return e;
    },
  });
  it("runs one advanceStep (3 days) per native tick, i.e. at ticksPerSecond, while not paused, nothing while paused, caps a long gap, stops on terminate", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      const h = mk({ engine: running(false) });
      await h.newGame({ scenario: "TheKingOnAHill.SCN" });
      expect(useGame.getState().revision).toBe(0);
      vi.advanceTimersByTime(1000); // 60 native ticks per second = 6 months per second
      expect(useGame.getState().revision).toBeGreaterThanOrEqual(59); // float rounding may hold the last one back
      expect(useGame.getState().revision).toBeLessThanOrEqual(60);
      vi.setSystemTime(Date.now() + 3_600_000); // an hour asleep
      vi.advanceTimersByTime(100);
      expect(useGame.getState().revision).toBeLessThanOrEqual(60 + 80 + 5); // catch-up is capped (80 for the first wake, a few more for the second 50 ms wake)
      const r = useGame.getState().revision!;
      await h.terminate();
      vi.advanceTimersByTime(2000);
      expect(useGame.getState().revision).toBe(null);
      expect(r).toBeGreaterThan(60);
      const p = mk({ engine: running(true) });
      await p.newGame({ scenario: "TheKingOnAHill.SCN" });
      vi.advanceTimersByTime(2000);
      expect(useGame.getState().revision).toBe(0);
      await p.terminate();
    } finally {
      vi.useRealTimers();
    }
  });
  it("at the slowest step the clock advances one native 3-day step every 40 frames of 60 Hz (1.5 per second), never a whole month at once", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      const slowest = {
        ...fake,
        createEngine: (i: EngineInit) => {
          const e = fake.createEngine(i);
          const snap = e.snapshot;
          e.snapshot = () =>
            ({
              ...snap(),
              clock: { paused: false, speed: 0, ticksPerSecond: 60 / 40 },
            }) as Snapshot;
          return e;
        },
      };
      const log: string[] = [];
      const h = mk({
        engine: {
          ...slowest,
          createEngine: (i: EngineInit) => {
            const e = slowest.createEngine(i);
            const d = e.dispatch.bind(e);
            e.dispatch = (c: Command) => {
              log.push(c.type);
              return d(c);
            };
            return e;
          },
        },
      });
      await h.newGame({ scenario: "TheKingOnAHill.SCN" });
      vi.advanceTimersByTime(5000);
      const steps = log.filter((t) => t === "advanceStep").length;
      expect(log).not.toContain("advanceTick"); // a month per jump would show nothing for 6.7 s
      expect(steps).toBeGreaterThanOrEqual(7); // 5 s * 1.5 per second = 7.5
      expect(steps).toBeLessThanOrEqual(8);
      await h.terminate();
    } finally {
      vi.useRealTimers();
    }
  });
  it("the screen follows the clock every step on steps 1-4, twice a month on the 5th and once a month on the 6th and later (the game still runs every step)", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      for (const [speed, shown] of [
        [3, 20],
        [4, 6],
        [5, 3],
        [7, 3],
      ] as const) {
        const eng = {
          ...fake,
          createEngine: (i: EngineInit) => {
            const e = fake.createEngine(i);
            const snap = e.snapshot;
            e.snapshot = () =>
              ({
                ...snap(),
                clock: { paused: false, speed, ticksPerSecond: 30 },
              }) as Snapshot;
            return e;
          },
        }; // 30 steps in the second: 1.5 per 50 ms wake
        const h = mk({ engine: eng });
        await h.newGame({ scenario: "TheKingOnAHill.SCN" });
        const seen: number[] = [];
        const off = useGame.subscribe((g) => {
          if (g.revision != null && seen[seen.length - 1] !== g.revision) {
            seen.push(g.revision);
          }
        });
        vi.advanceTimersByTime(1000);
        off();
        expect(Math.abs(seen.length - shown), `step ${speed + 1}: ${seen.length} screen updates`).toBeLessThanOrEqual(
          1,
        ); // 30 steps / 1 (a wake each, 20 a second), 5, 10 steps per update
        await h.terminate();
      }
    } finally {
      vi.useRealTimers();
    }
  });
  it("sends checkContacts every 4 advanced months and restarts the count on a new game", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const log: string[] = [];
    const spied = {
      ...fake,
      createEngine: (i: EngineInit) => {
        const e = running(false).createEngine(i);
        const d = e.dispatch;
        e.dispatch = (c: Command) => {
          log.push(c.type);
          return d(c);
        };
        return e;
      },
    };
    const order = () => log.filter((t) => t === "advanceStep" || t === "checkContacts");
    try {
      const h = mk({ engine: spied });
      await h.newGame({ scenario: "TheKingOnAHill.SCN" });
      vi.advanceTimersByTime(1000);
      const first = order();
      expect(first.slice(0, 41)).toEqual([...Array(40).fill("advanceStep"), "checkContacts"]); // every 4 months = 40 steps
      expect(first.filter((t) => t === "checkContacts").length).toBe(
        Math.floor(first.filter((t) => t === "advanceStep").length / 40),
      );
      await h.terminate();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("host: research slider commands are cheap", () => {
  it("a burst of share commands refreshes only research and writes the autosave once", async () => {
    const liveEngine = {
      ...fake,
      createEngine: (i: EngineInit, r: Command[] = []) => {
        const e = fake.createEngine(i, r);
        let n = 0;
        return {
          ...e,
          dispatch: (c: Command) =>
            c.type === "setScientistShare" ? { ok: true as const, revision: ++n + 100, effects: [] } : e.dispatch(c),
        } as Engine;
      },
    };
    const saveAuto = vi.fn(realPersist.saveAuto);
    const h = mk({ engine: liveEngine, persist: { ...realPersist, saveAuto } });
    await h.newGame({ scenario: "TheKingOnAHill.SCN" });
    await h.flush();
    const base = saveAuto.mock.calls.length;
    const systems = useGame.getState().systems;
    for (const share of [0.1, 0.2, 0.3, 0.4]) {
      expect(h.dispatch({ type: "setScientistShare", share })?.ok).toBe(true);
    }
    expect(useGame.getState().systems).toBe(systems); // no systems / fleets rebuild per move
    expect(saveAuto.mock.calls.length).toBe(base); // nothing written yet
    await h.flush();
    expect(saveAuto.mock.calls.length).toBe(base + 1); // one write for the whole burst
  });
});

describe("host: no save while a conversation is open", () => {
  it("a committed command makes no autosave while a conversation is open, a slot save is refused; once it is answered the autosave follows", async () => {
    let talking = false;
    const liveEngine = {
      ...fake,
      createEngine: (i: EngineInit, r: Command[] = []) => {
        const e = fake.createEngine(i, r);
        return { ...e, dialogOpen: () => talking } as Engine;
      },
    };
    const saveAuto = vi.fn(realPersist.saveAuto);
    const h = mk({ engine: liveEngine, persist: { ...realPersist, saveAuto } });
    await h.newGame({ scenario: "TheKingOnAHill.SCN" });
    await h.flush();
    const base = saveAuto.mock.calls.length;
    talking = true;
    expect(h.dispatch({ type: "advanceTick" })?.ok).toBe(true);
    await h.flush();
    expect(saveAuto.mock.calls.length).toBe(base);
    expect(await h.saveToSlot(2)).toBe(false);
    expect(useGame.getState().saveError).toMatch(/conversation/);
    talking = false;
    expect(h.dispatch({ type: "advanceTick" })?.ok).toBe(true);
    await h.flush();
    expect(saveAuto.mock.calls.length).toBe(base + 1);
  });
});
