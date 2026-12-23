// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
  for (const k of ["clientWidth", "clientHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  }
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }

    disconnect() {}
  } as never;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { createHost } from "../../src/host/host";
import { render, screen, fireEvent } from "@testing-library/react";
import { Screen } from "../../src/components/Screen/Screen";
import { useGame, game } from "../../src/app/state/store";
import * as realPersist from "../../src/app/state/persist";
import { mapScene, rightClickStar } from "../helpers/starMap";

const bytes = readFileSync(resolve(__dirname, "../../public/json/scenarios/TheKingOnAHill.scn.json"));

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("load a slot (real engine, TheKingOnAHill.SCN)", () => {
  it("save to a slot, new host, load: the map has its stars, tunnels and home", async () => {
    const a = createHost({ fetchScenario: async () => bytes });
    await a.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "NORM" });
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
    await b.terminate();
  });
});

describe("a new game occupies the slot picked for it", () => {
  it("its autosave fills the slot without a Save game, and a restored autosave keeps writing there", async () => {
    const a = createHost({ fetchScenario: async () => bytes });
    await a.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "NORM", slot: 6 });
    const rec = await realPersist.loadSlotRecord(6);
    expect(rec?.meta.slot).toBe(6);
    expect(useGame.getState().slots[5].date).toBe(rec?.date); // the menu shows the slot as filled at once
    expect((await realPersist.loadAuto())?.meta.slot).toBe(6);

    const b = createHost({ fetchScenario: async () => bytes });
    expect(await b.restore()).toBe(true); // a reload / Continue: the autosave remembers the slot
    const rev = (await realPersist.loadSlotRecord(6))!.meta.revision!;
    expect(b.dispatch({ type: "advanceStep" })?.ok).toBe(true);
    await b.flush(); // a command is saved by the next autosave, not at once
    expect((await realPersist.loadSlotRecord(6))!.meta.revision).toBeGreaterThan(rev); // the first command's autosave went to slot 6
    await b.saveToSlot(7); // a manual save moves the game to slot 7
    const rev7 = (await realPersist.loadSlotRecord(7))!.meta.revision!;
    b.dispatch({ type: "advanceStep" });
    await b.flush();
    expect((await realPersist.loadSlotRecord(7))!.meta.revision).toBeGreaterThan(rev7); // the next one to slot 7
    await b.terminate();
  });
});

const sol = () => useGame.getState().systems.find((x) => ["Sun", "Солнце"].includes(x.name))!;

describe("Sol keeps its 3 planets in every kind of slot, and a slot with extras keeps them", () => {
  it("a new game, an old web slot (no extraPlanets), a slot carrying 3 extras, and the autosave", async () => {
    const a = createHost({ fetchScenario: async () => bytes });
    await a.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "NORM" });
    expect(sol().planetList).toHaveLength(3);
    await a.saveToSlot(2);
    const rec = (await realPersist.loadSlotRecord(2))!;
    delete (rec.payload as { engine: { extraPlanets?: unknown } }).engine.extraPlanets; // what an old save looks like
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
    (rec3.payload as { engine: { extraPlanets?: unknown } }).engine.extraPlanets = [0, 1, 2].map(() => ({
      star: "Sun",
      type: "Normal",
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
  it("a slot that holds the original game's files is reported and the screen stays where it was", async () => {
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
      const { game } = await import("../../src/app/state/store");
      const h = createHost({ fetchScenario: async () => bytes });
      await h.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "NORM" });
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
        String(url).startsWith("/api/scenario/") ? new Response(bytes) : new Response("[]"),
      );
      useGame.setState({ screen: "menu" });
      render(<Screen />);
      game.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "NORM" });
      await vi.waitFor(() => expect(useGame.getState().revision).not.toBeNull());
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
      String(url).startsWith("/api/scenario/") ? new Response(bytes) : new Response("[]"),
    );
    useGame.setState({ screen: "menu" });
    const { container, unmount } = render(<Screen />);
    game.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "NORM" });
    await vi.waitFor(() => expect(useGame.getState().revision).not.toBeNull());
    useGame.setState({ screen: "starmap" });
    const vpEl = () => container.querySelector(".starmap__viewport")!;
    const home = () => mapScene(container).stars.find((y) => y.home);
    const selected = () => mapScene(container).stars.find((y) => y.selected);
    await vi.waitFor(() => expect(home()).toBeDefined());
    // happy-dom's WheelEvent has no clientX/clientY: give them, or the zoom centre is NaN
    const wheel = new WheelEvent("wheel", { deltaY: -300, bubbles: true, cancelable: true });
    Object.defineProperties(wheel, { clientX: { value: 100 }, clientY: { value: 100 } });
    fireEvent(vpEl(), wheel);
    const zoom = container.textContent!.match(/zoom (\d+)%/)![1];
    expect(zoom).not.toBe("100");
    rightClickStar(home()!, { root: container }); // right click selects the system
    expect(selected()).toBeDefined();
    const sel = selected()!.id;
    useGame.setState({ screen: "economy", economyPlanetId: 0 });
    await vi.waitFor(() => expect(container.querySelector(".starmap__viewport")).toBeNull());
    useGame.setState({ screen: "starmap" });
    await vi.waitFor(() => expect(container.querySelector(".starmap__viewport")).not.toBeNull());
    expect(container.textContent).toContain(`zoom ${zoom}%`);
    expect(selected()?.id).toBe(sel);
    // a new game (started from the menu) starts fresh
    useGame.setState({ screen: "menu" });
    await vi.waitFor(() => expect(container.querySelector(".starmap__viewport")).toBeNull());
    const { host } = await import("../../src/host/host");
    expect(
      await host.newGame({
        scenario: "TheKingOnAHill.SCN",
        race: "HUMAN",
        level: "NORM",
      }),
    ).toBe(true);
    useGame.setState({ screen: "starmap" });
    await vi.waitFor(() => expect(container.querySelector(".starmap__viewport")).not.toBeNull());
    expect(selected()).toBeUndefined();
    expect(container.textContent).toContain("zoom 100%");
    unmount();
    vi.unstubAllGlobals();
  });
});
