import * as field from "../../../../src/screens/battle/battleField";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BattleScreen } from "../../../../src/screens/battle/BattleScreen/BattleScreen";
import { Screen } from "../../../../src/components/Screen/Screen";
import { game, useGame } from "../../../../src/app/state/store";
import { stubBattle } from "../../../helpers/stubBattle";
import { homeCam, projection, toScreen } from "../../../../src/screens/battle/battleField";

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
const clickWorld = (x: number, y: number, shift = false, button = 0) => {
  const c = screen.getByTestId("battle-field");
  c.getBoundingClientRect = () => BOX as DOMRect;
  const q = toScreen(pr(), x, y);
  fireEvent.pointerDown(c, { clientX: q.sx, clientY: q.sy, button });
  fireEvent.pointerUp(c, {
    clientX: q.sx,
    clientY: q.sy,
    button,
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
  it("skips unchanged paused frames and redraws on selection", () => {
    vi.useFakeTimers();
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    const canvas = screen.getByTestId("battle-field") as HTMLCanvasElement;
    vi.spyOn(canvas, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
    const draw = vi.spyOn(field, "drawField").mockReturnValue(0);
    try {
      act(() => { vi.advanceTimersByTime(160); });
      expect(draw).toHaveBeenCalledTimes(1);
      clickWorld(100, 200);
      act(() => { vi.advanceTimersByTime(160); });
      expect(draw).toHaveBeenCalledTimes(2);
    } finally {
      draw.mockRestore();
    }
  });

  it("left-click selects an enemy without attacking and empty space clears the selection", () => {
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
    clickWorld(900, 200);
    expect(cmds).not.toContain("attack");
    expect(s.view().selected).toEqual([3]);
    clickWorld(500, 300); // empty space: the selection clears, no move
    expect(cmds).not.toContain("move");
    expect(s.view().selected).toEqual([]);
  });

  it("right-click orders use the pressed position even when the mouse moves before release", () => {
    const s = stubBattle();
    const command = vi.spyOn(s, "command");
    render(<BattleScreen session={s} onFinish={() => {}} />);
    clickWorld(100, 200);
    const c = screen.getByTestId("battle-field");
    const q = toScreen(pr(), 500, 300);
    fireEvent.pointerDown(c, { clientX: q.sx, clientY: q.sy, button: 2 });
    fireEvent.pointerMove(c, { clientX: q.sx + 20, clientY: q.sy - 15, buttons: 2 });
    fireEvent.pointerUp(c, { clientX: q.sx + 20, clientY: q.sy - 15, button: 2 });
    expect(command).toHaveBeenLastCalledWith({ type: "move", ships: [1], origins: { 1: { x: 100, y: 200 } }, to: { x: 500, y: 300 }, push: true });

    const enemy = toScreen(pr(), 900, 200);
    fireEvent.pointerDown(c, { clientX: enemy.sx, clientY: enemy.sy, button: 2 });
    fireEvent.pointerMove(c, { clientX: enemy.sx - 50, clientY: enemy.sy, buttons: 2 });
    fireEvent.pointerUp(c, { clientX: enemy.sx - 50, clientY: enemy.sy, button: 2 });
    expect(command).toHaveBeenLastCalledWith({ type: "attack", ships: [1], target: 3, push: true });
  });

  it("left-clicks keep the pressed ship as the target while it or the mouse moves", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    const c = screen.getByTestId("battle-field");
    c.getBoundingClientRect = () => BOX as DOMRect;
    const own = toScreen(pr(), 100, 200);
    fireEvent.pointerDown(c, { clientX: own.sx, clientY: own.sy, button: 0 });
    fireEvent.pointerMove(c, { clientX: own.sx + 30, clientY: own.sy, buttons: 1 });
    fireEvent.pointerUp(c, { clientX: own.sx + 30, clientY: own.sy, button: 0 });
    expect(s.view().selected).toEqual([1]);

    const enemy = toScreen(pr(), 900, 200);
    fireEvent.pointerDown(c, { clientX: enemy.sx, clientY: enemy.sy, button: 0 });
    s.view().ships[2].pos = { x: 800, y: 200 };
    fireEvent.pointerUp(c, { clientX: enemy.sx, clientY: enemy.sy, button: 0 });
    expect(s.view().selected).toEqual([3]);
  });

  it("left-drag from empty space still box-selects ships; an armed escort click keeps its target", () => {
    const s = stubBattle();
    s.view().ships[0].hullClass = "fighter";
    const command = vi.spyOn(s, "command");
    render(<BattleScreen session={s} onFinish={() => {}} />);
    const c = screen.getByTestId("battle-field");
    c.getBoundingClientRect = () => BOX as DOMRect;
    const start = toScreen(pr(), 50, 150),
      end = toScreen(pr(), 150, 450);
    fireEvent.pointerDown(c, { clientX: start.sx, clientY: start.sy, button: 0 });
    fireEvent.pointerMove(c, { clientX: end.sx, clientY: end.sy, buttons: 1 });
    fireEvent.pointerUp(c, { clientX: end.sx, clientY: end.sy, button: 0 });
    expect(s.view().selected).toEqual([1, 2]);

    clickWorld(100, 200);
    fireEvent.keyDown(window, { key: "e", code: "KeyE" });
    fireEvent.keyUp(window, { key: "e", code: "KeyE" });
    const target = toScreen(pr(), 100, 400);
    fireEvent.pointerDown(c, { clientX: target.sx, clientY: target.sy, button: 0 });
    fireEvent.pointerMove(c, { clientX: target.sx + 30, clientY: target.sy, buttons: 1 });
    fireEvent.pointerUp(c, { clientX: target.sx + 30, clientY: target.sy, button: 0 });
    expect(command).toHaveBeenLastCalledWith({ type: "escort", ships: [1], target: 2 });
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
    const slider = screen.getByLabelText("Speed") as HTMLInputElement;
    expect(slider.value).toBe("0"); // paused: the 0x stop
    expect(screen.getByText("Paused")).toBeTruthy();
    fireEvent.keyDown(window, { key: " ", code: "Space" }); // Space resumes at the chosen speed
    expect(s.view().paused).toBe(false);
    expect(slider.value).toBe("2"); // x2: the second of the 5 speeds after Paused
    expect(screen.getByText("x2")).toBeTruthy();
    fireEvent.change(slider, { target: { value: "0" } }); // the 0x stop pauses
    expect(s.view().paused).toBe(true);
    fireEvent.change(slider, { target: { value: "5" } }); // a speed unpauses
    expect(cmds).toContainEqual({ type: "speed", factor: 16 });
    expect(s.view().paused).toBe(false);
    expect(screen.getByText("x16")).toBeTruthy();
    fireEvent.keyDown(window, { key: "-" }); // - slows down, = speeds up
    expect(screen.getByText("x8")).toBeTruthy();
    fireEvent.keyDown(window, { key: "=" });
    expect(screen.getByText("x16")).toBeTruthy();
    fireEvent.keyDown(window, { key: "-", code: "NumpadSubtract" }); // the numpad - zooms out, not slower
    expect(screen.getByText("x16")).toBeTruthy();
    unmount();
    useGame.setState((g) => ({
      settings: { ...g.settings, battleStartPaused: false, battleSpeed: 1 },
    }));
    const s2 = stubBattle();
    render(<BattleScreen session={s2} onFinish={() => {}} />);
    expect(s2.view().paused).toBe(false); // the default: the fight runs at once
  });

  it("zoom: the labelled slider, a two-finger pinch and a trackpad pinch (ctrl + wheel) scale the field; the label shows the zoom", () => {
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    const c = screen.getByTestId("battle-field");
    c.getBoundingClientRect = () => BOX as DOMRect;
    const zoom = screen.getByLabelText("Zoom") as HTMLInputElement;
    expect(zoom.closest("label")!.textContent).toContain("Zoom");
    expect(screen.getByLabelText("Speed").closest("label")!.textContent).toContain("Speed");
    const pct = () => Number(zoom.closest("label")!.textContent!.match(/(\d+)%/)![1]);
    const z0 = pct();
    fireEvent.change(zoom, { target: { value: "1" } });
    const zMax = pct();
    expect(zMax).toBeGreaterThan(z0);
    fireEvent.change(zoom, { target: { value: "0" } });
    expect(pct()).toBe(50); // ZMIN
    // two fingers spread from 100 px apart to 300: three times closer
    const touch = (type: "pointerDown" | "pointerMove" | "pointerUp", id: number, x: number) =>
      fireEvent[type](c, { pointerId: id, pointerType: "touch", clientX: x, clientY: 300, button: 0 });
    touch("pointerDown", 1, 450);
    touch("pointerDown", 2, 550);
    touch("pointerMove", 1, 350);
    touch("pointerMove", 2, 650);
    expect(pct()).toBe(150);
    touch("pointerUp", 1, 350);
    touch("pointerUp", 2, 650);
    // a trackpad pinch out
    const before = pct();
    fireEvent.wheel(c, { deltaY: -50, ctrlKey: true, clientX: 500, clientY: 300 });
    expect(pct()).toBeGreaterThan(before);
  });

  it("the footer volume sliders follow and update the global audio settings", () => {
    useGame.setState((g) => ({
      settings: { ...g.settings, soundPercent: 80, musicPercent: 60 },
    }));
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    const sound = screen.getByLabelText("Sound volume") as HTMLInputElement;
    const music = screen.getByLabelText("Music volume") as HTMLInputElement;
    for (const slider of [sound, music]) {
      expect([slider.min, slider.max, slider.step]).toEqual(["0", "100", "1"]);
      expect(slider.closest(".battle__footer .battle__slider")).not.toBeNull();
    }
    expect(sound.value).toBe("80");
    expect(music.value).toBe("60");
    fireEvent.change(sound, { target: { value: "0" } });
    fireEvent.change(music, { target: { value: "37" } });
    expect(useGame.getState().settings).toMatchObject({ soundPercent: 0, musicPercent: 37 });
    expect(sound.closest("label")).toHaveTextContent("0%");
    expect(music.closest("label")).toHaveTextContent("37%");
    act(() => {
      game.setSetting("soundPercent", 100);
      game.setSetting("musicPercent", 24);
    });
    expect(sound.value).toBe("100");
    expect(music.value).toBe("24");
    expect(fireEvent.keyDown(sound, { key: "ArrowLeft" })).toBe(true);
  });

  it("runs the sim on its timer when unpaused and shows the result; Continue closes the battle and returns to the star map", () => {
    vi.useFakeTimers();
    const s = stubBattle();
    const got: string[] = [];
    game.openBattle(s, (r) => got.push(r.outcome));
    render(<Screen />);
    expect(document.querySelector(".starmap")).toBeNull(); // the star map is not drawn under the battle
    clickWorld(100, 200);
    clickWorld(900, 200, false, 2); // select 1, attack 3
    clickWorld(100, 400);
    clickWorld(900, 400, false, 2); // select 2, attack 4
    fireEvent.change(screen.getByLabelText("Speed"), { target: { value: "1" } }); // x1 plays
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

  it("a second battle that waits behind the first opens fresh after Continue: no result, and the speed of the settings, not the first one's", () => {
    vi.useFakeTimers();
    useGame.setState((g) => ({ settings: { ...g.settings, battleStartPaused: false, battleSpeed: 1 } }));
    const first = stubBattle();
    const second = stubBattle();
    const got: string[] = [];
    game.openBattle(first, (r) => {
      got.push(r.outcome);
      game.openBattle(second, (r2) => got.push(r2.outcome));
    });
    render(<Screen />);
    fireEvent.change(screen.getByLabelText("Speed"), { target: { value: "3" } });
    act(() => {
      first.command({ type: "retreat" });
      vi.advanceTimersByTime(100);
    });
    fireEvent.change(screen.getByLabelText("Speed"), { target: { value: "4" } }); // redraws with the ended fight
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    fireEvent.click(btn("Continue"));
    expect(useGame.getState().battle).toBe(second);
    expect((screen.getByLabelText("Speed") as HTMLInputElement).value).toBe("1");
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(second.view().result).toBeNull();
    expect(got).toEqual(["retreated"]);
  });

  // a command card key, pressed and let go: its order runs on the release
  const tap = (init: { key: string; code: string; shiftKey?: boolean }) => {
    fireEvent.keyDown(window, init);
    fireEvent.keyUp(window, init);
  };
  it("F toggles ship health bars without a selection, even with the panel closed", () => {
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    const f = { key: "f", code: "KeyF" };
    tap(f);
    tap({ key: "Escape", code: "Escape" });
    const button = screen.getByText("Health bars").closest("button")!;
    expect(button.classList).not.toContain("is-selected");
    tap(f);
    expect(button.classList).toContain("is-selected");
  });
  it("follows group movement without centering the selection", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    clickWorld(100, 200);
    clickWorld(100, 400, true);
    tap({ key: "v", code: "KeyV" });
    for (const ship of s.view().ships) {
      if (s.view().selected.includes(ship.id)) {
        ship.pos.x += 150;
      }
    }
    tap({ key: " ", code: "Space" });
    clickWorld(100, 400);
    expect(s.view().selected).toEqual([2]);
  });

  it("V preserves the ship’s screen position, toggles off, and stays pinned until a pan", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    clickWorld(100, 200);
    const v = { key: "v", code: "KeyV" };
    tap(v);
    clickWorld(100, 200);
    expect(s.view().selected).toEqual([1]);
    tap({ key: "Escape", code: "Escape" });
    const button = screen.getByText("Pin camera").closest("button")!;
    expect(button.classList).toContain("is-selected");
    tap(v);
    expect(button.classList).not.toContain("is-selected");
    fireEvent.click(button);
    expect(button.classList).toContain("is-selected");
    const field = screen.getByTestId("battle-field");
    fireEvent.mouseMove(field, { clientX: 20 });
    fireEvent.pointerMove(field, { clientX: 20 });
    fireEvent.wheel(field, { deltaY: -100, clientX: 20, clientY: 50 });
    expect(button.classList).toContain("is-selected");
    fireEvent.pointerDown(field, { button: 1, clientX: 20, clientY: 50 });
    fireEvent.pointerMove(field, { clientX: 22, clientY: 50 });
    expect(button.classList).toContain("is-selected");
    fireEvent.pointerMove(field, { clientX: 60, clientY: 50 });
    expect(button.classList).not.toContain("is-selected");
  });

  it("a card key shows its button pressed while held and runs its order only when let go", () => {
    vi.useFakeTimers();
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" }); // the panel, to see the button
    fireEvent.keyUp(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    const y = screen.getByText("Y", { selector: ".battlepanel__keycap" }).closest("button") as HTMLElement;
    fireEvent.keyDown(window, { key: "y", code: "KeyY" });
    expect(y.classList).toContain("is-pressed");
    expect(screen.queryByTestId("battle-retreat-ask")).toBeNull(); // nothing yet while held
    fireEvent.keyDown(window, { key: "y", code: "KeyY", repeat: true }); // the key's auto-repeat changes nothing
    fireEvent.keyUp(window, { key: "y", code: "KeyY" });
    expect(y.classList).not.toContain("is-pressed");
    expect(screen.getByTestId("battle-retreat-ask")).not.toBeNull(); // the release ran it
  });

  it("translates command card labels and tooltips when the language changes", () => {
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    const returnKey = screen.getByText("R", { selector: ".battlepanel__keycap" }).closest("button");
    expect(returnKey).toHaveAttribute("title", "Select your fighters to send them back to their hangars");

    act(() => {
      useGame.setState((g) => ({ settings: { ...g.settings, language: "uk" } }));
    });
    expect(returnKey).toHaveTextContent("В ангари");
    expect(returnKey).toHaveAttribute("title", "Виберіть свої винищувачі, щоб повернути їх до ангарів");

    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(returnKey).toHaveAttribute("title", "Серед вибраних кораблів немає винищувачів");
    const missileKey = screen.getByText("D", { selector: ".battlepanel__keycap" }).closest("button");
    expect(missileKey).toHaveAttribute("title", "Ракети дозволено. Натисніть, щоб перемкнути на: Дозволено одну ракету");
  });

  it("retreat (the card's Y) ends the fight with Retreated; it does nothing without a retreat link", () => {
    const s = stubBattle({ canRetreat: false });
    const { unmount } = render(<BattleScreen session={s} onFinish={() => {}} />);
    tap({ key: "y", code: "KeyY" });
    expect(s.view().result).toBeNull();
    unmount();
    vi.useFakeTimers();
    const s2 = stubBattle();
    render(<BattleScreen session={s2} onFinish={() => {}} />);
    tap({ key: "y", code: "KeyY" }); // nothing selected: nothing to retreat
    expect(s2.view().result).toBeNull();
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    tap({ key: "y", code: "KeyY" }); // a plain Y only asks for Shift + Y
    expect(s2.view().result).toBeNull();
    expect(screen.getByTestId("battle-retreat-ask").textContent).toContain("Shift + Y");
    tap({ key: "Y", code: "KeyY", shiftKey: true });
    expect(screen.queryByTestId("battle-retreat-ask")).toBeNull();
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
