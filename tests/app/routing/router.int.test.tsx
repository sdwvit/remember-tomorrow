// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import { pathFor, routeFor } from "../../../src/app/routing/routes";
import { initRouter } from "../../../src/app/routing/router";
import { useGame } from "../../../src/app/state/store";

let stop: (() => void) | undefined;
const go = (path: string) => history.replaceState(null, "", path);
const start = async (over: Parameters<typeof initRouter>[0]) => {
  const r = initRouter(over);
  stop = r.stop;
  await act(async () => {
    await r.ready;
  });
};
const noGame = { restored: Promise.resolve(false), hasEngine: () => false };
const withGame = { restored: Promise.resolve(true), hasEngine: () => true };

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  go("/");
});
afterEach(() => {
  stop?.();
  stop = undefined;
});

describe("path <-> route", () => {
  it("maps every screen both ways, settings is the menu with the overlay", () => {
    for (const s of ["menu", "starmap", "design", "diplomacy", "economy", "tech"] as const) {
      expect(routeFor(pathFor({ screen: s, settings: false }))).toEqual({
        screen: s,
        settings: false,
      });
    }
    expect(routeFor("/settings")).toEqual({ screen: "menu", settings: true });
    expect(routeFor("/starmap/")).toEqual({
      screen: "starmap",
      settings: false,
    });
    expect(routeFor("/economy/12")).toEqual({
      screen: "economy",
      settings: false,
      planetId: 12,
    });
    expect(pathFor({ screen: "economy", settings: false, planetId: 12 })).toBe("/economy/12");
    expect(routeFor("/nope")).toEqual({ screen: "menu", settings: false });
    expect(routeFor("/battle")).toEqual({ screen: "starmap", settings: false, battle: true });
    expect(pathFor({ screen: "starmap", settings: false, battle: true })).toBe("/battle");
  });
});

describe("router", () => {
  it("screen changes push URLs, Back and Forward restore the screens", async () => {
    await start(withGame);
    act(() => useGame.setState({ screen: "starmap" }));
    expect(location.pathname).toBe("/starmap");
    act(() => useGame.setState({ screen: "economy" }));
    expect(location.pathname).toBe("/economy");
    await act(async () => {
      history.back();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(location.pathname).toBe("/starmap");
    expect(useGame.getState().screen).toBe("starmap");
    await act(async () => {
      history.forward();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(useGame.getState().screen).toBe("economy");
  });

  it("settings overlay has its own path", async () => {
    await start(withGame);
    act(() => useGame.setState({ settingsOpen: true }));
    expect(location.pathname).toBe("/settings");
    act(() => useGame.setState({ settingsOpen: false }));
    expect(location.pathname).toBe("/");
  });

  it("an open battle is /battle, Back stays in it, and the finished battle's entry becomes the star map", async () => {
    await start(withGame);
    act(() => useGame.setState({ screen: "starmap", battle: null }));
    act(() => useGame.setState({ battle: {} as never }));
    expect(location.pathname).toBe("/battle");
    await act(async () => {
      history.back();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(location.pathname).toBe("/battle");
    expect(useGame.getState().battle).not.toBeNull();
    act(() => useGame.setState({ battle: null, screen: "starmap" }));
    expect(location.pathname).toBe("/starmap");
    await act(async () => {
      history.back();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(location.pathname).toBe("/starmap"); // the entry before the battle, not /battle
  });

  it("/battle with no battle open (a reload) is the star map", async () => {
    go("/battle");
    await start(withGame);
    expect(useGame.getState().screen).toBe("starmap");
    expect(location.pathname).toBe("/starmap");
  });

  it("deep link with a restored game opens that screen and marks the game running (refresh keeps progress)", async () => {
    go("/design");
    await start(withGame);
    expect(useGame.getState().screen).toBe("design");
    expect(useGame.getState().inGame).toBe(true);
    expect(location.pathname).toBe("/design");
  });

  it("a game screen with no saved game redirects to / without adding a history entry", async () => {
    const before = history.length;
    go("/tech");
    await start(noGame);
    expect(useGame.getState().screen).toBe("menu");
    expect(location.pathname).toBe("/");
    expect(history.length).toBe(before);
  });

  it("the URL is left alone until the restore finishes", async () => {
    go("/starmap");
    let done!: (b: boolean) => void;
    const r = initRouter({
      restored: new Promise((res) => (done = res)),
      hasEngine: () => true,
    });
    stop = r.stop;
    act(() => useGame.setState({ screen: "menu" }));
    expect(location.pathname).toBe("/starmap");
    await act(async () => {
      done(true);
      await r.ready;
    });
    expect(location.pathname).toBe("/starmap");
  });

  it("Back onto a game screen after the game is gone goes to the menu", async () => {
    let engine = true;
    await start({ restored: Promise.resolve(true), hasEngine: () => engine });
    act(() => useGame.setState({ screen: "starmap" }));
    act(() => useGame.setState({ screen: "menu" }));
    engine = false;
    await act(async () => {
      history.back();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(useGame.getState().screen).toBe("menu");
    expect(location.pathname).toBe("/");
  });

  it("?scenario=TheKingOnAHill.SCN starts that scenario on the star map and cleans the URL", async () => {
    go("/?scenario=TheKingOnAHill.SCN");
    const start1 = vi.fn();
    await start({ ...noGame, startScenario: start1 });
    expect(start1).toHaveBeenCalledWith("TheKingOnAHill.SCN");
    expect(useGame.getState().screen).toBe("starmap");
    expect(location.pathname + location.search).toBe("/starmap");
  });

  it("the old #starmap=TheKingOnAHill.SCN link still works", async () => {
    go("/#starmap=TheKingOnAHill.SCN");
    const start1 = vi.fn();
    await start({ ...noGame, startScenario: start1 });
    expect(start1).toHaveBeenCalledWith("TheKingOnAHill.SCN");
    expect(location.pathname).toBe("/starmap");
  });
});

describe("victory links", () => {
  const summary = {
    startTurn: 0,
    elapsedTurns: 120,
    colonies: 2,
    population: 200,
    ships: 4,
    technologies: 5,
    totalTechnologies: 10,
    merged: [],
    eliminated: [1],
    survivors: [],
    history: [
      { samples: [[0, 100, 150, 25] as [number, number, number, number], [120, 200, 300] as [number, number, number]] },
    ],
  };
  const victory = { winner: 0, condition: "conquest" as const };

  it("shares charts without a running game and dismisses without touching a save", async () => {
    await start(withGame);
    useGame.setState({ gameOver: "victory", victory, victorySummary: summary });
    await vi.waitFor(() => expect(location.hash).toMatch(/^#data=[\w-]+$/));
    expect(location.pathname).toBe("/win");
    stop?.();
    useGame.setState({ gameOver: null, victory: undefined, victorySummary: undefined });
    await start(noGame);
    expect(useGame.getState().sharedWin).toEqual({ victory, summary });
    useGame.setState({ sharedWin: undefined });
    expect(location.pathname + location.hash).toBe("/");
  });

  it("rejects invalid race indices", async () => {
    const { encodeWin } = await import("../../../src/app/routing/win");
    go("/win#data=" + (await encodeWin({ victory: { ...victory, winner: 999 }, summary })));
    await start(noGame);
    expect(location.pathname).toBe("/");
  });
});
