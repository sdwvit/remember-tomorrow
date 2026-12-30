import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  it("opens and closes the panel with the plate buttons", () => {
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    fireEvent.click(btn("Orders"));
    expect(screen.getByTestId("battle-panel")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("battle-panel")).toBeNull();
    expect(btn("Orders")).toBeTruthy();
  });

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
    fireEvent.click(key("G")); // Create group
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
    fireEvent.click(key("X")); // Select all small: the stub has no small craft
    expect(s.view().selected).toEqual([]);
    expect((key("W") as HTMLButtonElement).disabled).toBe(true); // orders need a selection
    fireEvent.click(key("C")); // Select all large
    fireEvent.click(key("W")); // Wait
    expect(seen).toContain("wait");
    expect(s.view().ships.find((x) => x.id === 1)!.order).toBe("wait");
    fireEvent.click(key("H")); // Group orders (two ships selected)
    expect(screen.getByText("Wedge")).toBeTruthy();
  });
  it("the panel is one flat list: no tab or header buttons, everything visible at once", async () => {
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(screen.getByText("Select all large")).toBeTruthy();
    const panel = screen.getByTestId("battle-panel");
    expect(panel.querySelector(".battlepanel__cards")).toBeNull();
    fireEvent.keyDown(window, { key: "z", code: "KeyZ" });
    fireEvent.keyUp(window, { key: "z", code: "KeyZ" });
    expect(await screen.findAllByText(/Armor:/)).toHaveLength(2);
    fireEvent.click(key("X")); // no small craft in this battle
    expect(panel.querySelector(".battlepanel__cards")).toBeNull();
    expect(panel.querySelector(".battlepanel__summary")).toBeNull();
    expect(screen.queryByText("Control keys")).toBeNull();
    expect(screen.queryByText("Fleet info")).toBeNull();
  });
  it("totals selected stacks by hull type in class order", () => {
    const s = stubBattle();
    const base = s.view.bind(s);
    s.view = () => ({
      ...base(),
      selected: [1, 2, 5, 6],
      ships: [
        ...base().ships.map((x) => ({ ...x, typeNo: 4, shipCount: 25 })),
        { ...base().ships[0], id: 5, typeNo: 5, shipCount: 10 },
        { ...base().ships[0], id: 6, typeNo: 0, shipCount: 100 },
        { ...base().ships[0], id: 7, typeNo: 0, shipCount: 50 },
      ],
    });
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(screen.getByText("100x Fighters, 50x Corvettes, 10x Light Cruisers")).toBeTruthy();
  });
  it("distinguishes immobile enemies from stopped ships", async () => {
    const s = stubBattle();
    const view = s.view();
    const ships = view.ships.filter((ship) => ship.side === "enemy").map((ship, i) => ({
      ...ship, speed: 0, designSpeed: i === 0 ? 0 : 6,
    }));
    s.view = () => ({ ...view, ships, selected: ships.map((ship) => ship.id) });
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.click(btn("Orders"));
    expect(await screen.findByText("Can't move")).toBeTruthy();
    expect(screen.getByText("Speed: 6")).toBeTruthy();
  });
  it("shows live ship stats and only counts docked craft", async () => {
    const s = stubBattle();
    const view = s.view();
    const carrier = { ...view.ships[0], shield: 8, maxShield: 12, speed: 0.5, designSpeed: 7, hangarLimit: 300 };
    const fighter = { ...view.ships[1], carrierId: carrier.id, docked: true, name: "Swift", typeNo: 0, shipCount: 30 };
    s.view = () => ({ ...view, selected: [carrier.id], ships: [carrier, fighter] });
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.click(btn("Orders"));
    expect(await screen.findByText("Shields: 8 / 12")).toBeTruthy();
    expect(screen.getByText("Speed: 7")).toBeTruthy();
    expect(screen.getByText("Hangars: 300/300")).toBeTruthy();
    expect(screen.getByText("Swift x30")).toBeTruthy();
    s.view = () => ({
      ...view, selected: [carrier.id], ships: [{ ...carrier, shield: 0, speed: 0 }, { ...fighter, docked: false }],
    });
    fireEvent.keyDown(window, { key: " " });
    await waitFor(() => expect(screen.queryByText(/^Shields:/)).toBeNull());
    expect(screen.getByText("Speed: 7")).toBeTruthy();
    expect(screen.queryByText(/^Hangars:/)).toBeNull();
    expect(screen.queryByText("Swift x30")).toBeNull();
  });
  it("virtualizes a large selection while counting every ship", async () => {
    const s = stubBattle();
    const view = s.view();
    const ships = Array.from({ length: 1500 }, (_, i) => ({ ...view.ships[0], id: i + 1, typeNo: 4, shipCount: 1 }));
    s.view = () => ({ ...view, ships, selected: ships.map((ship) => ship.id) });
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.click(btn("Orders"));
    expect(screen.getByText("1500x Corvettes")).toBeTruthy();
    const cards = await screen.findAllByText(/Armor:/);
    expect(document.querySelectorAll(".battlepanel__cards .ag-layout-auto-height").length).toBe(0);
    expect(cards.length).toBeLessThan(50);
    s.view = () => ({
      ...view,
      ships: ships.map((ship) => ({ ...ship, hp: ship.id === 1 ? 42 : 100 })),
      selected: ships.map((ship) => ship.id),
    });
    fireEvent.click(key("Z"));
    expect(await screen.findByText("Armor: 42 / 100")).toBeTruthy();
  });
  it("shows only selected enemies and hides their weapons", async () => {
    const s = stubBattle();
    const base = s.view.bind(s);
    s.view = () => ({
      ...base(),
      selected: [3],
      ships: base().ships.map((x) =>
        x.id === 3 ? { ...x, typeNo: 4, shipCount: 1, hp: 42, weapons: [{ name: "Enemy laser", count: 2 }] } : x,
      ),
    });
    render(<BattleScreen session={s} onFinish={() => {}} />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    expect(screen.getByText("Selected Ships")).toBeTruthy();
    expect(screen.getByText("1x Corvette")).toBeTruthy();
    expect(await screen.findByText("Armor: 42 / 100")).toBeTruthy();
    const panel = screen.getByTestId("battle-panel");
    expect(panel.textContent).toContain("enemy-3");
    expect(panel.textContent).not.toMatch(/Enemy laser|enemy-4|player-1/);
  });
  it("fleet cards list weapons as name xcount", async () => {
    const s = stubBattle();
    s.command({ type: "select", ships: [1] });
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
    expect(screen.getAllByText(/Armor:/)).toHaveLength(1);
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
