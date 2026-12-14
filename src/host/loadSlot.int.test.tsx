// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
  for (const k of ["clientWidth", "clientHeight"] as const)
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }
    unobserve() {}
    disconnect() {}
  } as never;
});
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { createHost } from "./host";
import { render, screen, fireEvent } from "@testing-library/react";
import { Screen } from "../components/Screen/Screen";
import { useGame, game } from "../app/store";
import * as realPersist from "../app/persist";

const bytes = readFileSync(
  resolve(__dirname, "../../../game/SCENARIO/KING.SCN"),
);

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("load a slot (real engine, KING.SCN)", () => {
  it("save to a slot, new host, load: the map has its stars, tunnels and home", async () => {
    const a = createHost({ fetchScenario: async () => bytes });
    await a.newGame({ scenario: "KING.SCN", race: "HUMAN", level: "NORM" });
    const before = useGame.getState();
    const n = before.systems.length;
    expect(n).toBeGreaterThan(10);
    expect(await a.saveToSlot(2)).toBe(true);
    await a.terminate();
    expect(useGame.getState().systems).toHaveLength(0);

    const b = createHost({ fetchScenario: async () => bytes });
    expect(await b.loadFromSlot(2)).toBe(true);
    const s = useGame.getState();
    expect(s.engineError).toBeNull();
    expect(s.systems).toHaveLength(n);
    expect(s.tunnels.length).toBe(before.tunnels.length);
    expect(s.startStarId).toBe(before.startStarId);
    expect(s.playerRace).toBe(before.playerRace);
    expect(s.systems.some((x) => x.explored)).toBe(true);
    b.terminate();
  });
});

const sol = () => useGame.getState().systems.find((x) => x.name === "Солнце")!;
const fx = (f: string) => {
  const b = readFileSync(
    resolve(__dirname, "../game/fixtures/native_save1", f),
  );
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength,
  ) as ArrayBuffer;
};

describe("Sol keeps its 3 planets in every kind of slot, and a slot with extras keeps them", () => {
  it("a new game, an old web slot (no extraPlanets), a slot carrying 3 extras, and the autosave", async () => {
    const a = createHost({ fetchScenario: async () => bytes });
    await a.newGame({ scenario: "KING.SCN", race: "HUMAN", level: "NORM" });
    expect(sol().planetList).toHaveLength(3);
    await a.saveToSlot(2);
    const rec = (await realPersist.loadSlotRecord(2))!;
    delete (rec.payload as { engine: { extraPlanets?: unknown } }).engine
      .extraPlanets; // what an old save looks like
    await realPersist.saveSlot(2, rec.payload);
    await a.terminate();
    const b = createHost({ fetchScenario: async () => bytes });
    expect(await b.loadFromSlot(2)).toBe(true);
    expect(sol().planetList).toHaveLength(3);
    await b.saveToSlot(3);
    await b.terminate();
    const c = createHost({ fetchScenario: async () => bytes });
    expect(await c.loadFromSlot(3)).toBe(true);
    expect(sol().planetList).toHaveLength(3);
    expect(await c.restore()).toBe(true);
    expect(sol().planetList).toHaveLength(3);
    // a slot that carries extras (a save made while the web game had 6 Sol planets) keeps them
    const rec3 = (await realPersist.loadSlotRecord(3))!;
    (
      rec3.payload as { engine: { extraPlanets?: unknown } }
    ).engine.extraPlanets = [0, 1, 2].map(() => ({
      star: "Солнце",
      type: "Нормальная",
      n: 2,
    }));
    await realPersist.saveSlot(3, rec3.payload);
    await c.terminate();
    const e = createHost({ fetchScenario: async () => bytes });
    expect(await e.loadFromSlot(3)).toBe(true);
    expect(sol().planetList).toHaveLength(6);
    await e.terminate();
  });
});

describe("a slot of the original game", () => {
  it("is read (every file), the notice only says the seed is new, has 3 Sol planets", async () => {
    const native = Object.fromEntries(
      readdirSync(resolve(__dirname, "../game/fixtures/native_save1")).map(
        (f) => [f, fx(f)],
      ),
    );
    await realPersist.saveSlot(4, { native });
    const h = createHost({ fetchScenario: async () => bytes });
    expect(await h.loadFromSlot(4)).toBe(true);
    const s = useGame.getState();
    expect(s.engineError).toBeNull();
    expect(s.systems.length).toBeGreaterThan(10);
    expect(sol().planetList).toHaveLength(3);
    h.terminate();
  });
  it("a broken native slot is reported and the screen stays where it was", async () => {
    await realPersist.saveSlot(4, { native: { "A.DAT": new ArrayBuffer(4) } });
    useGame.setState({ screen: "menu", inGame: false, engineError: null });
    game.loadSlot(4);
    await vi.waitFor(() => expect(useGame.getState().engineError).toBeTruthy());
    expect(useGame.getState().screen).toBe("menu");
    expect(useGame.getState().inGame).toBe(false);
  });
});

describe("the game clock with the real engine", () => {
  it("new game: paused; unpause via the store; the date moves; stays running through load/continue and screen changes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      const { game } = await import("../app/store");
      const h = createHost({ fetchScenario: async () => bytes });
      await h.newGame({ scenario: "KING.SCN", race: "HUMAN", level: "NORM" });
      const d0 = useGame.getState().date;
      expect(useGame.getState().paused).toBe(true);
      await vi.advanceTimersByTimeAsync(2000);
      expect(useGame.getState().date).toBe(d0); // paused: nothing moves
      h.dispatch({ type: "setPaused", paused: false });
      expect(useGame.getState().paused).toBe(false);
      await vi.advanceTimersByTimeAsync(2000);
      const d1 = useGame.getState().date;
      expect(d1).not.toBe(d0);
      useGame.setState({ screen: "menu" });
      await vi.advanceTimersByTimeAsync(2000);
      const d2 = useGame.getState().date;
      expect(d2).not.toBe(d1); // a screen change does not stop it
      // speed 3 = 180 / 11 native steps/s = 1.64 months/s: 10 s is about 16 months
      const m = (d: string) => +d.slice(0, 4) * 12 + +d.slice(5, 7);
      const a = m(useGame.getState().date);
      await vi.advanceTimersByTimeAsync(10000);
      expect(m(useGame.getState().date) - a).toBeGreaterThanOrEqual(15);
      expect(m(useGame.getState().date) - a).toBeLessThanOrEqual(17);
      // a slot save made while running comes back running after Load game
      expect(await h.saveToSlot(5)).toBe(true);
      await h.terminate();
      game.loadSlot(5);
      await vi.waitFor(() => expect(useGame.getState().inGame).toBe(true));
      const d3 = useGame.getState().date;
      await vi.advanceTimersByTimeAsync(3000);
      expect(useGame.getState().date).not.toBe(d3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the play button", () => {
  it("clicking PAUSED on the star map starts the clock: the date on the widget moves", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      vi.stubGlobal("fetch", async (url: string) =>
        String(url).startsWith("/api/scenario/")
          ? new Response(bytes)
          : new Response("[]"),
      );
      useGame.setState({ screen: "menu" });
      render(<Screen />);
      game.newGame({ scenario: "KING.SCN", race: "HUMAN", level: "NORM" });
      await vi.waitFor(() =>
        expect(useGame.getState().revision).not.toBeNull(),
      );
      useGame.setState({ screen: "starmap" });
      const before = useGame.getState().date;
      fireEvent.click(await screen.findByText("PAUSED"));
      expect(useGame.getState().paused).toBe(false);
      await vi.advanceTimersByTimeAsync(3000);
      expect(useGame.getState().date).not.toBe(before);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

describe("star map state across the economy screen", () => {
  it("select a star, open a planet's economy, go back: same selection and same view; a new game starts fresh", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      String(url).startsWith("/api/scenario/")
        ? new Response(bytes)
        : new Response("[]"),
    );
    useGame.setState({ screen: "menu" });
    const { container, unmount } = render(<Screen />);
    game.newGame({ scenario: "KING.SCN", race: "HUMAN", level: "NORM" });
    await vi.waitFor(() => expect(useGame.getState().revision).not.toBeNull());
    useGame.setState({ screen: "starmap" });
    const vpEl = () => container.querySelector(".starmap__viewport")!;
    await vi.waitFor(() =>
      expect(container.querySelector(".starmap__system--home")).not.toBeNull(),
    );
    fireEvent.wheel(vpEl(), { deltaY: -300, clientX: 100, clientY: 100 });
    const zoom = container.textContent!.match(/zoom (\d+)%/)![1];
    expect(zoom).not.toBe("100");
    const dot = container.querySelector(".starmap__system--home")!;
    fireEvent.pointerDown(dot, {
      button: 2,
      clientX: 400,
      clientY: 300,
      pointerId: 1,
    }); // right click selects the system
    fireEvent.pointerUp(dot, {
      button: 2,
      clientX: 400,
      clientY: 300,
      pointerId: 1,
    });
    expect(
      container.querySelector(".starmap__system--selected"),
    ).not.toBeNull();
    const sel = container
      .querySelector(".starmap__system--selected")!
      .getAttribute("class");
    useGame.setState({ screen: "economy", economyPlanetId: 0 });
    await vi.waitFor(() =>
      expect(container.querySelector(".starmap__viewport")).toBeNull(),
    );
    useGame.setState({ screen: "starmap" });
    await vi.waitFor(() =>
      expect(container.querySelector(".starmap__viewport")).not.toBeNull(),
    );
    expect(container.textContent).toContain(`zoom ${zoom}%`);
    expect(
      container
        .querySelector(".starmap__system--selected")
        ?.getAttribute("class"),
    ).toBe(sel);
    // a new game (started from the menu) starts fresh
    useGame.setState({ screen: "menu" });
    await vi.waitFor(() =>
      expect(container.querySelector(".starmap__viewport")).toBeNull(),
    );
    const { host } = await import("./host");
    expect(
      await host.newGame({
        scenario: "KING.SCN",
        race: "HUMAN",
        level: "NORM",
      }),
    ).toBe(true);
    useGame.setState({ screen: "starmap" });
    await vi.waitFor(() =>
      expect(container.querySelector(".starmap__viewport")).not.toBeNull(),
    );
    expect(container.querySelector(".starmap__system--selected")).toBeNull();
    expect(container.textContent).toContain("zoom 100%");
    unmount();
    vi.unstubAllGlobals();
  });
});
