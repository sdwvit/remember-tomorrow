import { beforeEach, describe, expect, it, vi } from "vitest";
import { host } from "../../../src/host/host";

vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("fetch", () =>
  Promise.resolve({
    json: () => Promise.resolve([]),
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
  }),
);
vi.spyOn(console, "log").mockImplementation(() => {});
const { useGame, game, canContinue, canPickSlot, canSave, canStart } = await import("../../../src/app/state/store");

const slots = (dated: number[]) =>
  Array.from({ length: 8 }, (_, i) => ({
    n: i + 1,
    date: dated.includes(i + 1) ? "2026-01-01" : null,
  }));

beforeEach(() =>
  useGame.setState({
    screen: "menu",
    inGame: false,
    slotsMode: null,
    slots: slots([]),
  }),
);

describe("selectors", () => {
  it("canContinue needs a dated slot", () => {
    expect(canContinue({ slots: slots([]) })).toBe(false);
    expect(canContinue({ slots: slots([3]) })).toBe(true);
  });
  it("canPickSlot needs a slots mode and a dated slot", () => {
    expect(canPickSlot({ slotsMode: null, slots: slots([2]) }, 2)).toBe(false);
    expect(canPickSlot({ slotsMode: "load", slots: slots([2]) }, 1)).toBe(false);
    expect(canPickSlot({ slotsMode: "load", slots: slots([2]) }, 2)).toBe(true);
  });
  it("canSave follows inGame", () => {
    expect(canSave({ inGame: false })).toBe(false);
    expect(canSave({ inGame: true })).toBe(true);
  });
  it("canStart needs a scenario (index 0 counts)", () => {
    expect(canStart(null)).toBe(false);
    expect(canStart(0)).toBe(true);
    expect(canStart(4)).toBe(true);
  });
});

describe("game actions", () => {
  it("newGame", () => {
    game.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "easy" });
    expect(useGame.getState()).toMatchObject({
      screen: "starmap",
      inGame: true,
    });
  });
  it("continueGame opens the map on a game that was restored", async () => {
    vi.spyOn(host, "hasEngine").mockReturnValue(false);
    vi.spyOn(host, "restore").mockResolvedValue(true);
    game.continueGame();
    await vi.waitFor(() => expect(useGame.getState()).toMatchObject({ screen: "starmap", inGame: true }));
  });
  it("loadSlot clears the slots mode and opens the map once the game is loaded", async () => {
    const spy = vi.spyOn(host, "loadFromSlot").mockResolvedValue(true);
    useGame.setState({ slotsMode: "load" });
    game.loadSlot(2);
    expect(useGame.getState().slotsMode).toBe(null);
    await vi.waitFor(() =>
      expect(useGame.getState()).toMatchObject({
        screen: "starmap",
        inGame: true,
      }),
    );
    spy.mockRestore();
  });
  it("toMenu returns to menu and keeps inGame", () => {
    game.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN", level: "easy" });
    game.toMenu();
    expect(useGame.getState()).toMatchObject({ screen: "menu", inGame: true });
  });
  it("loadGame toggles the load mode", () => {
    game.loadGame();
    expect(useGame.getState().slotsMode).toBe("load");
    game.loadGame();
    expect(useGame.getState().slotsMode).toBe(null);
  });
  it("options open/close and setSetting", () => {
    game.options();
    expect(useGame.getState().settingsOpen).toBe(true);
    game.closeOptions();
    expect(useGame.getState().settingsOpen).toBe(false);
    game.setSetting("depthShade", 30);
    expect(useGame.getState().settings.depthShade).toBe(30);
  });
});

describe("live slider commands", () => {
  it("a burst sends the first move at once and then only the latest on the next animation frame; the last value is never lost", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => setTimeout(cb, 16)); // the unit env has no rAF
    useGame.setState({ research: {} as never, techAllocation: 0 });
    const spy = vi.spyOn(host, "dispatch").mockReturnValue(null);
    for (const v of [0.1, 0.2, 0.3, 0.4, 0.5]) {
      game.setTechAllocation(v);
    }
    expect(spy.mock.calls.map((c) => (c[0] as { share: number }).share)).toEqual([0.1]);
    vi.advanceTimersByTime(20);
    expect(spy.mock.calls.map((c) => (c[0] as { share: number }).share)).toEqual([0.1, 0.5]);
    vi.advanceTimersByTime(100); // quiet: nothing more
    expect(spy).toHaveBeenCalledTimes(2);
    game.setTechAllocation(0.9); // a new burst starts at once again
    expect(spy).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(100);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useGame.setState({ research: undefined });
  });
});
