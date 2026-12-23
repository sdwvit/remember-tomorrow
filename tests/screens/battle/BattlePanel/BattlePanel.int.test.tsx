import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BattleScreen } from "../../../../src/screens/battle/BattleScreen/BattleScreen";
import { useGame } from "../../../../src/app/state/store";
import { stubBattle } from "../../../helpers/stubBattle";
import { homeCam, projection, toScreen } from "../../../../src/screens/battle/battleField";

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
const btn = (name: string) => screen.getByText(name).closest(".button") as HTMLElement;
const key = (k: string) => screen.getByText(k, { selector: ".battlepanel__keycap" }).closest("button") as HTMLElement; // a command card key by its key letter

beforeEach(() => {
  vi.stubGlobal("fetch", async () => ({
    text: async () => "",
    json: async () => ({}),
  }));
  useGame.setState((g) => ({
    settings: { ...g.settings, language: "en", battleStartPaused: true },
    battle: null,
    screen: "starmap",
  }));
});

describe("battle command panel", () => {
  it("Escape opens it; select all, a right-click move and a group work through the session", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    expect(screen.queryByTestId("battle-panel")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(screen.getByTestId("battle-panel")).toBeTruthy();
    fireEvent.keyDown(window, { key: "a", ctrlKey: true }); // select all: Ctrl+A
    const own = s
      .view()
      .ships.filter((x) => x.side === "player")
      .map((x) => x.id);
    expect(s.view().selected).toEqual(own);
    expect((key("4") as HTMLButtonElement).disabled).toBe(true); // no groups yet: the group keys are off
    fireEvent.click(key("C")); // Create group
    expect((key("5") as HTMLButtonElement).disabled).toBe(false); // creating opens every slot (4..10: 1-3 are speed keys)
    fireEvent.click(key("4"));
    expect(s.view().groups![3]).toEqual(own);
    expect((key("5") as HTMLButtonElement).disabled).toBe(true); // then only the groups made
    s.command({ type: "select", ships: [] });
    fireEvent.click(key("4"));
    expect(s.view().selected).toEqual(own);
    const c = screen.getByTestId("battle-field");
    c.getBoundingClientRect = () => BOX as DOMRect;
    const q = toScreen(
      projection(homeCam({ width: 1000, height: 600 }), 1000, 600, {
        width: 1000,
        height: 600,
      }),
      300,
      300,
    );
    fireEvent.pointerDown(c, { clientX: q.sx, clientY: q.sy, button: 2 }); // move: a right click on empty space
    fireEvent.pointerUp(c, { clientX: q.sx, clientY: q.sy, button: 2 });
    expect(s.view().ships.find((x) => x.id === own[0])!.destination).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(screen.queryByTestId("battle-panel")).toBeNull();
  });
  it("Space plays and pauses", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    expect(screen.queryByText("You can position your ships before the battle begins")).toBeNull();
    fireEvent.keyDown(window, { key: " " });
    expect(s.view().paused).toBe(false);
  });
  it("a deployment phase shows the banner, stays stopped, and Start (button or Space) ends it", () => {
    const s = stubBattle({ deployment: true });
    render(<BattleScreen session={s} onFinish={() => {}} />);
    expect(screen.getByText("You can position your ships before the battle begins")).toBeTruthy();
    expect(s.view().paused).toBe(true);
    fireEvent.click(btn("Start"));
    expect(s.view().deployment).toBe(false);
    expect(s.view().paused).toBe(false);
  });
  it("order buttons act on the selection; formations need two ships", () => {
    const s = stubBattle();
    const seen: string[] = [];
    const orig = s.command.bind(s);
    s.command = (c) => {
      seen.push(c.type);
      orig(c);
    };
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(screen.queryByText("Wedge")).toBeNull();
    fireEvent.click(key("Z")); // Select all small: the stub has no fighters
    expect(s.view().selected).toEqual([]);
    expect((key("W") as HTMLButtonElement).disabled).toBe(true); // orders need a selection
    fireEvent.click(key("X")); // Select all large
    fireEvent.click(key("W")); // Wait
    expect(seen).toContain("wait");
    expect(s.view().ships.find((x) => x.id === 1)!.order).toBe("wait");
    fireEvent.click(key("V")); // Group orders (two ships selected)
    expect(screen.getByText("Wedge")).toBeTruthy();
  });
  it("the panel is one flat list: no tab or header buttons, everything visible at once", async () => {
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(screen.getByText("Select all large")).toBeTruthy();
    expect((await screen.findAllByText(/Armor:/)).length).toBe(2); // the fleet cards' grid draws its rows a tick later
    expect(screen.queryByText("Control keys")).toBeNull();
    expect(screen.queryByText("Fleet info")).toBeNull();
  });
  it("fleet cards list weapons as name xcount", async () => {
    const s = stubBattle();
    const v = s.view();
    const base = s.view.bind(s);
    s.view = () => ({
      ...base(),
      ships: base().ships.map((x) =>
        x.id === v.ships[0].id ? { ...x, weapons: [{ name: "Ion cannon", count: 20 }] } : x,
      ),
    });
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(await screen.findByText("Ion cannon x20")).toBeTruthy();
  });
  it("native hotkeys: Ctrl+A selects all, Ctrl+4 creates a group, F4 recalls it", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(s.view().selected.length).toBe(2);
    fireEvent.keyDown(window, { key: "4", ctrlKey: true });
    s.command({ type: "select", ships: [] });
    fireEvent.keyDown(window, { key: "F4" });
    expect(s.view().selected.length).toBe(2);
    s.command({ type: "select", ships: [] });
    fireEvent.keyDown(window, { key: "4" });
    fireEvent.keyUp(window, { key: "4" });
    expect(s.view().selected.length).toBe(2);
    fireEvent.keyDown(window, { key: "6", ctrlKey: true });
    fireEvent.keyDown(window, { key: "Escape" }); // the panel's group keys are on only for the groups made: 4 and 6
    fireEvent.keyUp(window, { key: "Escape" });
    expect((key("4") as HTMLButtonElement).disabled).toBe(false);
    expect((key("6") as HTMLButtonElement).disabled).toBe(false);
    expect((key("5") as HTMLButtonElement).disabled).toBe(true);
  });
  it("1 / 2 / 3 set the speed to x1 / x4 / x16", () => {
    const s = stubBattle();
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: " ", code: "Space" }); // play: the speed label reads Paused while paused
    fireEvent.keyDown(window, { key: "3" });
    fireEvent.keyUp(window, { key: "3" });
    expect(screen.getByText("x16")).toBeTruthy();
    fireEvent.keyDown(window, { key: "2" });
    fireEvent.keyUp(window, { key: "2" });
    expect(screen.getByText("x4")).toBeTruthy();
    fireEvent.keyDown(window, { key: "1" });
    fireEvent.keyUp(window, { key: "1" });
    expect(screen.getByText("x1")).toBeTruthy();
    expect(s.view().groups?.some((g) => g.length) ?? false).toBe(false);
  });
});
