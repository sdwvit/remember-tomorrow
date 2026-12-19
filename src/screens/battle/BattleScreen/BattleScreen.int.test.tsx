import { act, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BattleScreen } from "./BattleScreen";
import { Screen } from "../../../components/Screen/Screen";
import { game, useGame } from "../../../app/store";
import { stubBattle } from "../../../test/stubBattle";
import { homeCam, projection, toScreen } from "../battleField";

// jsdom has no layout: the canvas gets a 1000 x 600 box, so a world point maps through the real projection (arena 1000 x 600 of the stub)
const BOX = {
  left: 0,
  top: 0,
  width: 1000,
  height: 600,
  right: 1000,
  bottom: 600,
  x: 0,
  y: 0,
};
const pr = () =>
  projection(homeCam({ width: 1000, height: 600 }), 1000, 600, {
    width: 1000,
    height: 600,
  });
const clickWorld = (x: number, y: number, shift = false) => {
  const c = screen.getByTestId("battle-field");
  c.getBoundingClientRect = () => BOX as DOMRect;
  const q = toScreen(pr(), x, y);
  fireEvent.pointerDown(c, { clientX: q.sx, clientY: q.sy, button: 0 });
  fireEvent.pointerUp(c, {
    clientX: q.sx,
    clientY: q.sy,
    button: 0,
    shiftKey: shift,
  });
};
const btn = (name: string) => screen.getByText(name).closest(".button") as HTMLElement; // PlateButton is a div, not a native button

beforeEach(() => {
  vi.stubGlobal("fetch", async () => ({ text: async () => "" }));
  useGame.setState((g) => ({
    settings: { ...g.settings, language: "en", battleStartPaused: true },
    battle: null,
    screen: "starmap",
  }));
});
afterEach(() => vi.useRealTimers());

describe("battle screen", () => {
  it("selects an own ship, orders a move and an attack through the session", () => {
    const s = stubBattle();
    const cmds: string[] = [];
    const orig = s.command.bind(s);
    s.command = (c) => {
      cmds.push(c.type);
      orig(c);
    };
    render(<BattleScreen session={s} onFinish={() => {}} />);
    clickWorld(100, 200);
    expect(s.view().selected).toEqual([1]);
    clickWorld(100, 400, true); // shift adds
    expect(s.view().selected).toEqual([1, 2]);
    clickWorld(500, 300); // empty space with a selection: move
    expect(cmds).toContain("move");
    expect(s.view().ships.find((x) => x.id === 1)!.destination).not.toBeNull();
    clickWorld(900, 200); // an enemy: attack
    expect(cmds).toContain("attack");
    expect(s.view().ships.find((x) => x.id === 1)!.targetId).toBe(3);
  });

  it("the battle settings: starts paused / running and at the chosen speed", () => {
    useGame.setState((g) => ({
      settings: { ...g.settings, battleStartPaused: true, battleSpeed: 2 },
    }));
    const s = stubBattle();
    const cmds: unknown[] = [];
    const orig = s.command.bind(s);
    s.command = (c) => {
      cmds.push(c);
      orig(c);
    };
    const { unmount } = render(<BattleScreen session={s} onFinish={() => {}} />);
    expect(s.view().paused).toBe(true);
    expect(cmds).toContainEqual({ type: "speed", factor: 2 });
    expect(btn("x2").querySelector(".is-lit, .is-hover")).not.toBeNull(); // x2 is the selected speed
    unmount();
    useGame.setState((g) => ({
      settings: { ...g.settings, battleStartPaused: false, battleSpeed: 1 },
    }));
    const s2 = stubBattle();
    render(<BattleScreen session={s2} onFinish={() => {}} />);
    expect(s2.view().paused).toBe(false); // the default: the fight runs at once
  });

  it("runs the sim on its timer when unpaused and shows the result; Continue closes the battle and returns to the star map", () => {
    vi.useFakeTimers();
    const s = stubBattle();
    const got: string[] = [];
    game.openBattle(s, (r) => got.push(r.outcome));
    render(<Screen />);
    expect(document.querySelector(".starmap")).toBeNull(); // the star map is not drawn under the battle
    clickWorld(100, 200);
    clickWorld(900, 200); // select 1, attack 3
    clickWorld(100, 400);
    clickWorld(900, 400); // select 2, attack 4
    fireEvent.click(btn("Play"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole("dialog")).toBeNull(); // the field stays on for 3 s after the fight ends
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("dialog").textContent).toContain("Victory");
    fireEvent.click(btn("Continue"));
    expect(useGame.getState().battle).toBeNull();
    expect(useGame.getState().screen).toBe("starmap");
    expect(document.querySelector(".starmap")).not.toBeNull(); // and comes back after it
    expect(got).toEqual(["won"]); // the host callback got the result
  });

  it("retreat ends the fight with Retreated; the button is disabled without a retreat link", () => {
    const s = stubBattle({ canRetreat: false });
    const { unmount } = render(<BattleScreen session={s} onFinish={() => {}} />);
    expect(btn("Retreat").classList.contains("is-disabled")).toBe(true);
    unmount();
    vi.useFakeTimers();
    const s2 = stubBattle();
    render(<BattleScreen session={s2} onFinish={() => {}} />);
    fireEvent.click(btn("Retreat"));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("dialog").textContent).toContain("Retreated");
  });
  it("strength bars: own and enemy on one common scale, the selection highlighted on its side's bar", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    const w = (k: string) => screen.getByTestId(`bar-${k}`).getAttribute("style") ?? "";
    expect(w("own")).toContain("--w: 100%");
    expect(w("enemy")).toContain("--w: 100%");
    expect(w("own-selected")).toContain("--w: 0%");
    expect(w("enemy-selected")).toContain("--w: 0%");
    expect(screen.queryByTestId("bar-selected")).toBeNull(); // no separate selected bar
  });
});
