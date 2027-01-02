import { readFileSync } from "node:fs";
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// store.ts fetches at import time, before any beforeEach runs
vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  // happy-dom has no layout: give every element a size and a ResizeObserver that reports once
  for (const k of ["clientWidth", "clientHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  }
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never; // no canvas in happy-dom
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }

    disconnect() {}
  } as never;
});
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Screen } from "../../../../src/components/Screen/Screen";
import { bgIndex, bgSrc, sideScale, StarMap } from "../../../../src/screens/starmap/StarMap/StarMap";
import { GATE_COST } from "../../../../src/game/engine/research";
import { useGame, game } from "../../../../src/app/state/store";
import { mapState } from "../../../../src/screens/starmap/mapState";
import { hitAt, image } from "../../../../src/screens/starmap/StarMap/mapCanvas";
import {
  clickAt,
  clickFleet,
  clickStar,
  hoverStar,
  loadImage,
  mapCanvas,
  mapLabels,
  mapScene,
  mapStar,
  rightClickStar,
  sceneFleet,
} from "../../../helpers/starMap";

const SYSTEMS = [
  {
    id: 1,
    name: "Sol",
    z: 0.03,
    x: 0.5,
    y: 0.52,
    owner: "Earth",
    planets: 8,
    pop: "9.4 bn",
    note: "Home system.",
    planetList: [
      { id: 11, type: "Earth", n: 1, owner: "Earth", home: true },
      { id: 12, type: "Mars", n: 1, owner: "Earth", home: true },
      { id: 13, type: "Venus", n: 1, owner: "Neutral", home: false },
    ],
  },
  {
    id: 2,
    name: "Alpha Centauri",
    z: -0.06,
    x: 0.58,
    y: 0.44,
    owner: "Earth",
    planets: 3,
    pop: "1.2 bn",
    note: "Nearest neighbour.",
    planetList: [
      { id: 21, type: "Earth", n: 1, owner: "Aliens", home: false },
      { id: 22, type: "Mars", n: 1, owner: "Eryans", home: false },
    ],
  },
  {
    id: 3,
    name: "Sirius",
    z: 0.08,
    x: 0.3,
    y: 0.3,
    owner: "Free",
    planets: 2,
    pop: "0",
    note: "Unclaimed.",
  },
  {
    id: 4,
    name: "Vega",
    z: -0.04,
    x: 0.76,
    y: 0.28,
    owner: "Aliens",
    planets: 5,
    pop: "3.1 bn",
    note: "Hostile fleets seen.",
    planetList: [
      { id: 41, type: "Earth", n: 1, owner: "Aliens", home: false },
      { id: 42, type: "Mars", n: 1, owner: "Aliens", home: false },
    ],
  },
  {
    id: 5,
    name: "Procyon",
    z: 0.05,
    x: 0.22,
    y: 0.7,
    owner: "Free",
    planets: 4,
    pop: "0",
    note: "Rich in ore.",
  },
  {
    id: 6,
    name: "Tau Ceti",
    z: -0.02,
    x: 0.7,
    y: 0.72,
    owner: "Earth",
    planets: 2,
    pop: "0.4 bn",
    note: "Research colony.",
  },
];
const viewport = () => document.querySelector(".starmap__viewport") as HTMLElement;
const selected = (name: string) => mapStar(name).selected;
const anySelected = () => mapScene().stars.some((y) => y.selected);
const pos = (name: string) => [mapStar(name).px, mapStar(name).py];
const press = (el: Element, button: number, x = 0, y = 0) =>
  fireEvent.pointerDown(el, { button, clientX: x, clientY: y, pointerId: 1 });
const move = (el: Element, x: number, y: number) => fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: 1 });
const release = (el: Element, button: number, x = 0, y = 0) =>
  fireEvent.pointerUp(el, { button, clientX: x, clientY: y, pointerId: 1 });
const setLang = (language: "en" | "uk") => useGame.setState((g) => ({ settings: { ...g.settings, language } }));

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "starmap",
    inGame: true,
    systems: SYSTEMS,
    playerRace: "Earth",
  });
  setLang("en");
});

it("updates the clock without rebuilding the map scene when only the date changes", () => {
  const date = useGame.getState().date;
  render(<StarMap />);
  const scene = mapScene();
  act(() => useGame.setState({ date: "2189-02-04" }));
  expect(screen.getByText("2189")).toBeTruthy();
  expect(mapScene()).toBe(scene);
  act(() => useGame.setState({ date }));
});

describe("star map right click", () => {
  it("fits the measured menu inside the map and leaves wheel scrolling to the list", () => {
    render(<Screen />);
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(850);
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(580);
    try {
      rightClickStar("Sol");
      const menu = screen.getByRole("menu");
      expect(menu.style.left).toBe("50px");
      expect(menu.style.top).toBe("20px");
      expect(fireEvent.wheel(menu, { deltaY: 100, cancelable: true })).toBe(true);
    } finally {
      width.mockRestore();
      height.mockRestore();
    }
  });
  it("suppresses the browser menu, selects the system and opens the menu listing its owned planets", () => {
    render(<Screen />);
    expect(fireEvent.contextMenu(mapCanvas())).toBe(false); // false = default prevented
    rightClickStar("Sol");
    expect(selected("Sol")).toBe(true);
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((b) => b.textContent),
    ).toEqual(["Sol-I", "Sol-II"]); // only the player's planets: not the neutral third one
  });
  it("a star without a planet of the player gets no menu, even when several other races share it", () => {
    render(<Screen />);
    rightClickStar("Vega");
    expect(selected("Vega")).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
    rightClickStar("Alpha Centauri"); // Aliens and Eryans, no Earth planet
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it("right click on empty space clears the selection and closes the menu", () => {
    render(<Screen />);
    rightClickStar("Sol");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(fireEvent.contextMenu(viewport())).toBe(false);
    clickAt(5, 5, 2); // open space
    expect(screen.queryByRole("menu")).toBeNull();
    expect(selected("Sol")).toBe(false);
  });

  it("Esc closes the menu first, a second Esc leaves for the main menu; an outside press closes it too", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    rightClickStar("Sol");
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useGame.getState().screen).toBe("starmap");
    rightClickStar("Sirius");
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("menu");
  });

  it("while a battle is open the star map leaves the keys to it: Escape does not open the main menu", async () => {
    const u = userEvent.setup();
    render(<StarMap />); // the battle screen itself is not drawn here: only the open battle matters
    useGame.setState({ battle: {} as never });
    try {
      await u.keyboard("{Escape}");
      expect(useGame.getState().screen).toBe("starmap");
    } finally {
      useGame.setState({ battle: null });
    }
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("menu");
  });

  it("a planet in the menu opens the economy screen of that planet", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    rightClickStar("Sol");
    await u.click(screen.getByRole("menuitem", { name: "Sol-II" }));
    expect(useGame.getState().screen).toBe("economy");
    expect(useGame.getState().economyPlanetId).toBe(12);
  });
});

describe("panel buttons", () => {
  it("Constructor opens the constructor screen (its own tests: Constructor.*)", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    render(<Screen />);
    await userEvent.setup().click(screen.getByText("Constructor"));
    expect(useGame.getState().screen).toBe("design");
    expect(screen.queryByText("Not implemented yet")).toBeNull();
    await userEvent.setup().keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("starmap");
    vi.unstubAllGlobals();
  });
  it("Tech opens the tech screen (its own tests: Tech.int.test.tsx)", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    render(<Screen />);
    await userEvent.setup().click(screen.getByText("Tech"));
    expect(useGame.getState().screen).toBe("tech");
    expect(document.querySelector(".tech")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("Diplomacy opens the diplomacy screen; Exit and Esc return to the star map", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    await u.click(screen.getByText("Diplomacy"));
    expect(useGame.getState().screen).toBe("diplomacy");
    expect(document.querySelector(".dip")).not.toBeNull();
    await u.click(screen.getByText("Back"));
    expect(useGame.getState().screen).toBe("starmap");
    await u.click(screen.getByText("Diplomacy"));
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("starmap");
  });

  it("Economy opens the economy screen; Back and Esc return to the star map", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    await u.click(screen.getByText("Economy"));
    expect(useGame.getState().screen).toBe("economy");
    expect(document.querySelector(".eco")).not.toBeNull();
    await u.click(screen.getByText("Back"));
    expect(useGame.getState().screen).toBe("starmap");
    await u.click(screen.getByText("Economy"));
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("starmap");
  });

  it("labels follow the language", () => {
    setLang("uk");
    render(<Screen />);
    for (const l of ["Конструктор", "Дипломатія", "Економіка", "Технології", "Меню"]) {
      expect(screen.getByText(l)).toBeInTheDocument();
    }
    expect(screen.queryByText("Design")).toBeNull();
    expect(screen.queryByText("Research")).toBeNull();
  });
});

describe("star bitmaps", () => {
  const src = (n: string) => mapStar(n).img;
  const num = (n: string) => Number(/STGL(\d{3})\.png/.exec(src(n))![1]);
  it("each system uses a native STGL picture: colour row (kind), size block, depth step; pixelated", () => {
    render(<Screen />);
    for (const n of ["Sol", "Alpha Centauri", "Vega"]) {
      expect(src(n)).toMatch(/^\/ui\/starmap\/stars\/STGL\d{3}\.png$/);
    }
    const sol = SYSTEMS.find((s) => s.name === "Sol")!;
    const k = sol.id % 8; // fixtures have no scenario type
    expect(Math.floor(num("Sol") / 30)).toBe(k);
    expect(Math.floor((num("Sol") % 30) / 10)).toBe(1); // middle size class without a scenario type
  });

  it("zooming does not swap the picture set; farther stars use the smaller step of the same block", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    const before = num("Sol");
    for (let i = 0; i < 5; i++) {
      await u.keyboard("+");
    }
    expect(Math.floor(num("Sol") / 10)).toBe(Math.floor(before / 10));
    expect(src("Sol")).not.toMatch(/BSTAR|MSTAR/);
  });
});

describe("star labels never move the node", () => {
  const nodes = () => mapScene().stars.map((y) => [y.id, y.px, y.py]);
  it("node positions are the same with names on and off, hover, selection, and long or short names", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    const on = nodes();
    await u.click(screen.getByText("Aa"));
    expect(nodes()).toEqual(on);
    hoverStar("Sol");
    expect(mapStar("Sol").hover).toBe(true);
    clickStar("Sol");
    expect(selected("Sol")).toBe(true);
    expect(nodes()).toEqual(on);
  });
  it("long and short names give the same position", () => {
    const sys = (name: string) => [{ ...SYSTEMS[0], name }, ...SYSTEMS.slice(1)];
    useGame.setState({ systems: sys("X") });
    const { unmount } = render(<Screen />);
    const a = nodes().find(([id]) => id === 1);
    unmount();
    useGame.setState({
      systems: sys("An extremely long star system name indeed"),
    });
    render(<Screen />);
    expect(nodes().find(([id]) => id === 1)).toEqual(a);
  });
});

describe("fleets", () => {
  const F = (id: number, starId: number | null, n: number, x: number) => ({
    id,
    owner: "Humans",
    starId,
    destStarId: starId == null ? 1 : null,
    name: `Fleet ${id}`,
    shipCount: n,
    ships: [{ class: 2, count: n }],
    x,
    y: 0.5,
    z: 0,
  });
  it("prioritizes a star under a travelling fleet only when targeting a route", () => {
    useGame.setState({ playerRace: "Humans", fleets: [F(3, null, 7, 0.6)] });
    render(<Screen />);
    const scene = mapScene();
    const { px, py, id } = scene.stars[0];
    const overlap = { ...scene, fleets: [{ ...sceneFleet(3)!, px, py }] };
    expect(hitAt(overlap, px, py)).toEqual({ kind: "fleet", id: 3 });
    expect(hitAt(overlap, px, py, true)).toEqual({ kind: "star", id });
  });
  it("draws a marker per fleet with a tooltip, and a click shows it in the panel", () => {
    useGame.setState({
      playerRace: "Humans",
      fleets: [F(1, 0, 3, 0.4), F(2, 0, 5, 0.4), F(3, null, 7, 0.6)],
    });
    render(<Screen />);
    expect(mapScene().fleets).toHaveLength(3);
    expect(sceneFleet(1)!.title).toContain("3 ships");
    expect(sceneFleet(3)!.moving).toBe(true);
    // two fleets at one star do not sit on the same pixel
    expect([sceneFleet(1)!.px, sceneFleet(1)!.py]).not.toEqual([sceneFleet(2)!.px, sceneFleet(2)!.py]);
    fireEvent.pointerMove(mapCanvas(), { clientX: sceneFleet(1)!.px, clientY: sceneFleet(1)!.py });
    expect(mapCanvas().title).toContain("3 ships"); // the tooltip of the fleet under the pointer
    clickFleet(2);
    expect(sceneFleet(2)!.selected).toBe(true);
    expect(screen.getByText("Fleet Fleet 2")).toBeInTheDocument(); // own fleet panel: name and ship count
    expect(document.querySelector(".fleetp--own")).toBeTruthy();
    expect(document.querySelector(".fleetp__bar > i")).toHaveStyle({ width: "100%" });
  });
  it("shows each fleet card's remaining hit points in its health bar", () => {
    const fleet = {
      ...F(1, 1, 3, 0.4),
      cards: [
        { model: "Cruiser", shipCount: 2, hp: 75, maxHp: 150 },
        { model: "Corvette", shipCount: 1, hp: 50, maxHp: 50 },
      ],
    };
    useGame.setState({ playerRace: "Humans", fleets: [fleet] });
    render(<Screen />);
    clickFleet(1);
    const bars = document.querySelectorAll(".fleetp__bar > i");
    expect(screen.getByText("75 / 150")).toBeInTheDocument();
    expect(screen.getByText("50 / 50")).toBeInTheDocument();
    expect(bars[0]).toHaveStyle({ width: "50%" });
    expect(bars[1]).toHaveStyle({ width: "100%" });
    expect(bars[0].parentElement).toHaveClass("fleetp__bar--damaged");
    expect(bars[1].parentElement).toHaveClass("fleetp__bar", { exact: true });
  });
  it("changes fleet health bar color at 30% and 70% HP", () => {
    useGame.setState({
      playerRace: "Humans",
      fleets: [
        {
          ...F(1, 1, 4, 0.4),
          cards: [29, 30, 70, 71].map((hp) => ({ model: `Ship ${hp}`, shipCount: 1, hp, maxHp: 100 })),
        },
      ],
    });
    render(<Screen />);
    clickFleet(1);
    const bars = document.querySelectorAll(".fleetp__bar");
    expect(bars[0]).toHaveClass("fleetp__bar--critical");
    expect(bars[1]).toHaveClass("fleetp__bar--damaged");
    expect(bars[2]).toHaveClass("fleetp__bar--damaged");
    expect(bars[3]).toHaveClass("fleetp__bar", { exact: true });
  });
  it("opens Colonize beside the fleet menu and sends the selected free slot", () => {
    const menu = vi.spyOn(game, "fleetMenu").mockReturnValue(["landColonists", "colonize"]);
    const slots = vi.spyOn(game, "fleetSlots").mockImplementation((_, order) => (order === "colonize" ? [2] : [0]));
    const dispatch = vi.spyOn(game, "runCommand");
    try {
      useGame.setState({ playerRace: "Humans", fleets: [F(1, 1, 3, 0.4)] });
      render(<Screen />);
      clickFleet(1);
      clickAt(5, 5, 2);
      fireEvent.click(screen.getByRole("menuitem", { name: /Land colonists/ }));
      expect(screen.getByRole("menuitem", { name: "Sol-I" })).toBeTruthy();
      fireEvent.click(screen.getByRole("menuitem", { name: /Colonize/ }));
      expect(screen.getAllByRole("menu")).toHaveLength(2);
      expect(screen.queryByRole("menuitem", { name: "Sol-I" })).toBeNull();
      fireEvent.click(screen.getByRole("menuitem", { name: "Sol-III" }));
      expect(dispatch).toHaveBeenCalledWith({ type: "fleetOrder", fleetId: 1, order: "colonize", slot: 2 });
      expect(screen.queryByRole("menu")).toBeNull();
    } finally {
      dispatch.mockRestore();
      slots.mockRestore();
      menu.mockRestore();
    }
  });
  it("shows boarding for colony ships and dispatches it only when available", () => {
    const problem = vi.spyOn(game, "boardingProblem").mockReturnValue("No empty colony modules.");
    const menu = vi.spyOn(game, "fleetMenu").mockReturnValue(["route"]);
    const dispatch = vi.spyOn(game, "runCommand");
    try {
      useGame.setState({
        playerRace: "Humans",
        fleets: [{ ...F(1, 1, 3, 0.4), colonyShips: 1 }, F(2, 1, 1, 0.4)],
      });
      render(<Screen />);
      const boarding = () => screen.queryByRole("menuitem", { name: /Take colonists onboard/ });
      clickFleet(2);
      clickAt(5, 5, 2);
      expect(boarding()).toBeNull();
      clickFleet(1);
      clickAt(5, 5, 2);
      fireEvent.click(boarding()!);
      expect(screen.getByText("No empty colony modules.")).toBeTruthy();
      expect(problem).toHaveBeenCalledWith(1);
      fireEvent.click(screen.getByRole("menuitem", { name: "Exit menu" }));
      menu.mockReturnValue(["route", "boardColonists"]);
      clickAt(5, 5, 2);
      fireEvent.click(boarding()!);
      expect(dispatch).toHaveBeenCalledWith({ type: "fleetOrder", fleetId: 1, order: "boardColonists" });
    } finally {
      dispatch.mockRestore();
      problem.mockRestore();
      menu.mockRestore();
    }
  });
  it("Break down fleet is offered under Fleet formation for eligible fleets", () => {
    const menu = vi.spyOn(game, "fleetMenu").mockReturnValue(["breakDownFleet"]);
    const dispatch = vi.spyOn(game, "runCommand");
    try {
      useGame.setState({ playerRace: "Humans", fleets: [F(1, 1, 3, 0.4), F(2, 1, 1, 0.4)] });
      render(<Screen />);
      clickFleet(1);
      clickAt(5, 5, 2);
      expect(screen.queryByRole("menuitem", { name: "Break down fleet" })).toBeNull();
      fireEvent.click(screen.getByRole("menuitem", { name: /Fleet formation/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Break down fleet" }));
      expect(dispatch).toHaveBeenCalledWith({ type: "fleetOrder", fleetId: 1, order: "breakDownFleet" });
      expect(screen.queryByRole("menu")).toBeNull();
      menu.mockReturnValue([]);
      clickFleet(2);
      clickAt(5, 5, 2);
      fireEvent.click(screen.getByRole("menuitem", { name: /Fleet formation/ }));
      expect(screen.queryByRole("menuitem", { name: "Break down fleet" })).toBeNull();
    } finally {
      dispatch.mockRestore();
      menu.mockRestore();
    }
  });
  it("wraps formation counts in both directions with left and right clicks", () => {
    useGame.setState({
      playerRace: "Humans",
      fleets: [{ ...F(1, 1, 3, 0.4), cards: [{ model: "Cruiser", shipCount: 3, hp: 150, maxHp: 150 }] }],
    });
    render(<Screen />);
    clickFleet(1);
    clickAt(5, 5, 2);
    fireEvent.click(screen.getByRole("menuitem", { name: /Fleet formation/ }));
    const row = screen.getByRole("menuitemcheckbox", { name: "Cruiser 3/3" });
    fireEvent.click(row);
    expect(row).toHaveTextContent("0/3");
    fireEvent.click(row);
    fireEvent.click(row);
    fireEvent.contextMenu(row);
    expect(row).toHaveTextContent("1/3");
    fireEvent.contextMenu(row);
    expect(row).toHaveTextContent("0/3");
    fireEvent.contextMenu(row);
    expect(row).toHaveTextContent("3/3");
  });

  it.each(["Split fleet", "Transfer to another fleet", "Empty hangars"])("opens hangars on hover for %s", (action) => {
    const dispatch = vi.spyOn(game, "runCommand").mockReturnValue(null);
    try {
      const carrier = { model: "Carrier", owner: 0 };
      const card = {
        model: carrier.model,
        shipCount: 1,
        hp: 10,
        maxHp: 10,
        hangarOwner: 0,
        hangar: [{ project: "Scout", hullClass: "Fighter", count: 3 }],
      };
      useGame.setState({
        playerRace: "Humans",
        fleets: [{ ...F(1, 1, 2, 0.4), cards: [card, { ...card, model: "Other" }] }, F(2, 1, 1, 0.7)],
      });
      render(<Screen />);
      clickFleet(1);
      clickAt(5, 5, 2);
      const formation = screen.getByRole("menuitem", { name: /Fleet formation/ });
      fireEvent.mouseEnter(formation);
      const row = screen.getByRole("menuitemcheckbox", { name: "Carrier" });
      fireEvent.click(formation);
      fireEvent.mouseEnter(row);
      const menu = within(screen.getByRole("menu", { name: "Hangar" }));
      fireEvent.contextMenu(menu.getByRole("menuitemcheckbox", { name: "Scout 3/3" }));
      expect(menu.getByRole("menuitemcheckbox", { name: "Scout 2/3" })).toBeInTheDocument();
      if (action === "Empty hangars") {
        fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Other" }));
        fireEvent.click(screen.getByRole("menuitem", { name: action }));
        expect(dispatch).toHaveBeenCalledWith({
          type: "emptyHangars",
          fleetId: 1,
          carriers: [{ ...carrier, count: 1 }],
        });
      } else {
        fireEvent.click(menu.getByRole("menuitem", { name: action }));
        const pick = { carrier, designs: ["Scout"], counts: { Scout: 2 } };
        if (action === "Split fleet") {
          expect(dispatch).toHaveBeenCalledWith({ type: "splitFleet", fleetId: 1, ...pick });
        } else {
          clickFleet(2);
          expect(dispatch).toHaveBeenCalledWith({ type: "transferShips", fromFleetId: 1, toFleetId: 2, ...pick });
        }
      }
    } finally {
      dispatch.mockRestore();
    }
  });

  it.each(["Put into hangar", "Fill hangars"])("Fleet formation dispatches %s", (label) => {
    const dispatch = vi.spyOn(game, "runCommand").mockReturnValue(null);
    try {
      useGame.setState({
        playerRace: "Humans",
        fleets: [{ ...F(1, 1, 3, 0.4), cards: [{ model: "Scout", shipCount: 3, hp: 30, maxHp: 30, canBoard: true }] }],
      });
      render(<Screen />);
      clickFleet(1);
      clickAt(5, 5, 2);
      fireEvent.click(screen.getByRole("menuitem", { name: /Fleet formation/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Invert" }));
      expect(screen.getByRole("menuitem", { name: "Put into hangar" })).toBeDisabled();
      if (label === "Put into hangar") {
        fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Scout 0/3" }));
      }
      fireEvent.click(screen.getByRole("menuitem", { name: label }));
      expect(dispatch).toHaveBeenCalledWith(
        label === "Fill hangars"
          ? { type: "fillHangars", fleetId: 1 }
          : { type: "putIntoHangar", fleetId: 1, designs: ["Scout"], counts: { Scout: 1 } },
      );
      expect(screen.queryByRole("menu")).toBeNull();
    } finally {
      dispatch.mockRestore();
    }
  });

  it("destroys only selected own fleets across stars in one command", () => {
    const dispatch = vi.spyOn(game, "runCommand").mockReturnValue(null);
    try {
      const fleet = (id: number, star: number, model: string) => ({
        ...F(id, star, 2, star ? 0.6 : 0.4),
        cards: [{ model, shipCount: 2, hp: 100, maxHp: 100 }],
      });
      useGame.setState({
        playerRace: "Humans",
        systems: [
          {
            ...SYSTEMS[0],
            id: 0,
            x: 0.4,
            owner: "Humans",
            planetList: [{ ...SYSTEMS[0].planetList[0], owner: "Humans" }],
          },
          { ...SYSTEMS[1], id: 1, x: 0.6 },
        ],
        tunnels: [{ a: 0, b: 1, cost: 1 }],
        fleets: [
          fleet(1, 0, "Cruiser"),
          fleet(2, 1, "Scout"),
          { ...fleet(3, 1, "Enemy"), owner: "Drils" },
          fleet(4, 0, "Reserve"),
        ],
      });
      render(<Screen />);
      clickFleet(1);
      clickFleet(2, { shiftKey: true });
      clickFleet(3, { shiftKey: true });
      clickAt(5, 5, 2);
      fireEvent.click(screen.getByRole("menuitem", { name: /Fleet formation/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Destroy" }));
      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith({ type: "destroyShips", fleetIds: [1, 2] });
    } finally {
      dispatch.mockRestore();
    }
  });
  it.each(["Cruiser", "__proto__"])(
    "Fleet formation enables Destroy and dispatches the selected count of %s",
    (model) => {
      const dispatch = vi.spyOn(game, "runCommand").mockReturnValue(null);
      try {
        useGame.setState({
          playerRace: "Humans",
          fleets: [{ ...F(1, 1, 3, 0.4), cards: [{ model, shipCount: 3, hp: 150, maxHp: 150 }] }],
        });
        render(<Screen />);
        clickFleet(1);
        clickAt(5, 5, 2);
        fireEvent.click(screen.getByRole("menuitem", { name: /Fleet formation/ }));
        const destroy = screen.getByRole("menuitem", { name: "Destroy" });
        expect(destroy).toBeEnabled();
        fireEvent.click(screen.getByRole("menuitem", { name: "Invert" }));
        expect(destroy).toBeDisabled();
        fireEvent.click(screen.getByRole("menuitemcheckbox", { name: `${model} 0/3` }));
        expect(destroy).toBeEnabled();
        fireEvent.click(destroy);
        expect(dispatch).toHaveBeenCalledWith({
          type: "destroyShips",
          fleetId: 1,
          designs: [model],
          counts: { [model]: 1 },
        });
        expect(screen.queryByRole("menu")).toBeNull();
      } finally {
        dispatch.mockRestore();
      }
    },
  );
  it("Attack arms a target cursor that turns red over an enemy fleet at the same star", () => {
    vi.spyOn(game, "fleetMenu").mockReturnValue(["attack"]);
    useGame.setState({
      playerRace: "Humans",
      tunnels: [{ a: 0, b: 4, cost: 1 }],
      systems: [
        {
          ...SYSTEMS[0],
          planetList: [{ ...SYSTEMS[0].planetList[0], owner: "Humans" }],
          id: 0,
          x: 0.4,
          y: 0.5,
          z: 0,
          explored: true,
        },
        { ...SYSTEMS[3], id: 4, x: 0.6, y: 0.5, z: 0, explored: true },
      ],
      fleets: [F(1, 0, 3, 0.4), { ...F(2, 0, 5, 0.4), owner: "Aliens" }, { ...F(3, 4, 7, 0.6), owner: "Aliens" }],
    });
    render(<Screen />);
    clickFleet(1);
    clickAt(5, 5, 2); // right click on empty space with the fleet selected: its menu
    fireEvent.click(screen.getByText("Attack"));
    expect(viewport()).toHaveClass("starmap__viewport--target");
    expect(viewport()).not.toHaveClass("starmap__viewport--enemy");
    fireEvent.pointerMove(mapCanvas(), { clientX: sceneFleet(2)!.px, clientY: sceneFleet(2)!.py });
    expect(viewport()).toHaveClass("starmap__viewport--enemy");
    fireEvent.pointerMove(mapCanvas(), { clientX: sceneFleet(3)!.px, clientY: sceneFleet(3)!.py });
    expect(viewport()).not.toHaveClass("starmap__viewport--enemy"); // at another star
    fireEvent.pointerMove(mapCanvas(), { clientX: sceneFleet(1)!.px, clientY: sceneFleet(1)!.py });
    expect(viewport()).not.toHaveClass("starmap__viewport--enemy"); // own fleet
  });
  it("opens with the requested fleet selected (spaceport row click)", () => {
    useGame.setState({
      playerRace: "Humans",
      fleets: [F(1, 0, 3, 0.4), F(2, 0, 5, 0.4), F(3, null, 7, 0.6)],
    });
    mapState.focusFleet = 3;
    render(<Screen />);
    expect(sceneFleet(3)!.selected).toBe(true);
    expect(sceneFleet(1)!.selected).toBe(false);
    expect(screen.getByText("Fleet Fleet 3")).toBeInTheDocument();
    expect(mapState.focusFleet).toBeNull(); // a one-shot request
  });
  it("centres the requested fleet on a tilted, turned, zoomed map", () => {
    useGame.setState({
      playerRace: "Humans",
      startStarId: 1,
      fleets: [F(1, 0, 3, 0.4), F(2, 0, 5, 0.4), F(3, null, 7, 0.6)],
    });
    mapState.view = { cx: 1.1, cy: 1.1, zoom: 6, yaw: -1.05, pitch: 1.75 };
    mapState.star = 1;
    mapState.focusFleet = 3;
    render(<Screen />);
    expect(sceneFleet(3)!.px).toBeCloseTo(450);
    expect(sceneFleet(3)!.py).toBeCloseTo(300);
    expect(mapState.view.pitch).toBeCloseTo(1.75); // tilt and turn are kept
  });
  it("Shift-click toggles stars and fleets within their own selection", () => {
    useGame.setState({ playerRace: "Humans", fleets: [F(1, 0, 3, 0.4), F(2, 0, 5, 0.4)] });
    render(<Screen />);
    const shift = { shiftKey: true };
    clickStar("Sol");
    clickStar("Vega", shift);
    expect(selected("Sol")).toBe(true);
    expect(selected("Vega")).toBe(true);
    clickStar("Sol", shift);
    expect(selected("Sol")).toBe(false);
    expect(selected("Vega")).toBe(true);
    clickFleet(1, shift);
    expect(anySelected()).toBe(false);
    clickFleet(2, shift);
    expect(sceneFleet(1)!.selected).toBe(true);
    expect(sceneFleet(2)!.selected).toBe(true);
    clickFleet(1, shift);
    expect(sceneFleet(1)!.selected).toBe(false);
    expect(sceneFleet(2)!.selected).toBe(true);
  });
  it("Shift-drag adds stars and fleets within their own selection and ignores empty boxes", () => {
    useGame.setState({ playerRace: "Humans", fleets: [F(1, 0, 3, 0.4), F(2, 0, 5, 0.4)] });
    render(<Screen />);
    const vp = document.querySelector(".starmap__viewport")!;
    const shiftBox = (x: number, y: number) => {
      fireEvent.pointerDown(vp, { button: 0, clientX: x - 12, clientY: y - 12, pointerId: 1, shiftKey: true });
      move(vp, x + 2, y + 2);
      release(vp, 0, x + 2, y + 2);
    };
    clickStar("Sol");
    const [x, y] = pos("Vega");
    shiftBox(x, y);
    expect(selected("Sol")).toBe(true);
    expect(selected("Vega")).toBe(true);
    clickFleet(1);
    const { px, py } = sceneFleet(2)!;
    shiftBox(px, py);
    shiftBox(20, 20);
    expect(sceneFleet(1)!.selected).toBe(true);
    expect(sceneFleet(2)!.selected).toBe(true);
  });
  it("a drag box takes the fleets inside it and no stars; the player's fleets win over others; right click then opens the menu anywhere", () => {
    useGame.setState({
      playerRace: "Humans",
      fleets: [F(1, 0, 3, 0.4), { ...F(2, 0, 5, 0.4), owner: "Erians" }, F(3, null, 7, 0.6)],
    });
    render(<Screen />);
    const vp = document.querySelector(".starmap__viewport")!;
    press(vp, 0, 1, 1);
    move(vp, 899, 599);
    release(vp, 0, 899, 599);
    const picked = () =>
      mapScene()
        .fleets.filter((f) => f.selected)
        .map((f) => f.id);
    expect(picked().sort()).toEqual([1, 3]); // the other race's fleet 2 stays out
    expect(anySelected()).toBe(false);
    press(vp, 2, 5, 5);
    release(vp, 2, 5, 5); // open space
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(picked()).toHaveLength(2);
  });
  it("a drag box with no fleet in it selects stars", () => {
    useGame.setState({ playerRace: "Humans", fleets: [] });
    render(<Screen />);
    const vp = document.querySelector(".starmap__viewport")!;
    press(vp, 0, 1, 1);
    move(vp, 899, 599);
    release(vp, 0, 899, 599);
    expect(anySelected()).toBe(true);
  });
  it("none without fleet data", () => {
    useGame.setState({ fleets: [] });
    render(<Screen />);
    expect(mapScene().fleets).toEqual([]);
  });
});

describe("what the player may know", () => {
  const E = (id: number, explored: boolean) => ({
    ...SYSTEMS[0],
    id,
    name: `E${id}`,
    x: 0.3 + id * 0.2,
    y: 0.5,
    owner: "Vagalars",
    explored,
    home: true,
    planetList: [{ id: 9, type: "Земля", n: 3, owner: "Vagalars", home: true }],
  });
  const f = (id: number, owner: string, starId: number | null, x = 0.3) => ({
    id,
    owner,
    starId,
    destStarId: starId == null ? 0 : null,
    name: `F${id}`,
    shipCount: 2,
    ships: [],
    x,
    y: 0.5,
    z: 0,
  });
  it("an unexplored enemy star is grey, no owner in tip, panel or status, no home mark; an explored one shows them", () => {
    useGame.setState({
      playerRace: "Humans",
      systems: [E(0, true), E(1, false)],
    });
    render(<Screen />);
    const c = (id: number) => mapStar(id).color;
    expect(c(0)).not.toBe(c(1));
    expect(c(1)).toMatch(/^#([0-9a-f]{2})\1\1$/i); // grey: equal r, g, b
    expect(mapStar(1).home).toBe(false);
    expect(mapStar(0).home).toBe(true);
    clickStar(1);
    expect(screen.queryByText(/Vagalars/)).toBeNull();
    expect(screen.queryByText(/★/)).toBeNull();
    clickStar(0);
    expect(screen.getAllByText(/Vagalars/).length).toBeGreaterThan(0);
  });

  it("keeps enemy fleets flying together individually selectable", () => {
    useGame.setState({
      playerRace: "Humans",
      systems: [E(0, true), { ...E(1, true), planetList: [{ ...E(1, true).planetList[0], owner: "Humans" }] }],
      tunnels: [{ a: 0, b: 1, cost: 1 }],
      fleets: [f(1, "Vagalars", null, 0.35), f(2, "Drils", null, 0.35)],
    });
    render(<Screen />);
    const scene = mapScene();
    expect(scene.fleets).toHaveLength(2);
    for (const { id, px, py } of scene.fleets) {
      expect(hitAt(scene, px, py)).toEqual({ kind: "fleet", id });
    }
  });

  it("shows both merged fleets at a remote star while a player fleet is there", () => {
    const enemies = [f(1, "Vagalars", 0), f(2, "Drils", 0), f(3, "Drils", 1, 0.5)];
    const scout = f(4, "Humans", 0);
    useGame.setState({
      playerRace: "Humans",
      systems: [E(0, true), E(1, true)],
      tunnels: [{ a: 0, b: 1, cost: 1 }],
      fleets: [...enemies, scout],
    });
    render(<Screen />);
    const visible = () => mapScene().fleets.map((fleet) => fleet.id).sort();
    expect(visible()).toEqual([1, 2, 4]);
    const merged = enemies.map((fleet) => ({ ...fleet, owner: "Drils" }));
    act(() => useGame.setState({ fleets: [...merged, scout] }));
    expect(visible()).toEqual([1, 2, 4]);
    act(() => useGame.setState({ fleets: merged }));
    expect(visible()).toEqual([]);
  });

  it("fleet sight extends one link from a player planet, even in a shared system", () => {
    useGame.setState({
      playerRace: "Humans",
      systems: [
        E(0, false),
        E(1, true),
        { ...E(2, true), planetList: [...E(2, true).planetList, { ...SYSTEMS[0].planetList[0], owner: "Humans" }] },
      ],
      tunnels: [
        { a: 0, b: 2, cost: 1 },
        { a: 0, b: 1, cost: 1 },
      ],
      fleets: [
        f(1, "Vagalars", 0),
        f(2, "Vagalars", 1),
        f(3, "Vagalars", null, 0.32), // in flight over the linked star E0 (x 0.3)
        f(4, "Humans", null),
        f(5, "Vagalars", null, 0.48), // in flight over explored E1 two links away (x 0.5)
      ],
    });
    render(<Screen />);
    expect(
      mapScene()
        .fleets.map((x) => x.id)
        .sort(),
    ).toEqual([1, 3, 4]);
  });
});

describe("tunnel lines", () => {
  it("skipped when neither end is explored, dim with one explored end, bright with both", () => {
    const S = (id: number, explored: boolean) => ({
      ...SYSTEMS[0],
      id,
      name: `S${id}`,
      x: 0.2 + id * 0.1,
      y: 0.5,
      explored,
    });
    useGame.setState({
      systems: [S(0, false), S(1, false), S(2, true), S(3, true)],
      tunnels: [
        { a: 0, b: 1, cost: 1 },
        { a: 1, b: 2, cost: 1 },
        { a: 2, b: 3, cost: 1 },
      ],
    });
    render(<Screen />);
    const lines = mapScene().lanes;
    expect(lines.map((l) => [l.a, l.b, l.known])).toEqual([
      [1, 2, false],
      [2, 3, true],
    ]);
  });

  it("the stretch within 500 scenario units of an owned star takes its owners' colours, never past the middle", () => {
    const S = (id: number, owners: string[]) => ({
      ...SYSTEMS[0],
      id,
      name: `S${id}`,
      x: 0.2 + id * 0.2,
      y: 0.5,
      explored: true,
      owner: owners[0] ?? "Free",
      planetList: [...owners, "Neutral"].map((owner, i) => ({ id: i, type: "Normal1", n: 1, owner, home: false })),
    });
    // one map unit = 2000 scenario units: each 0.2 lane is 400 long, so 500 covers half of it from each end
    useGame.setState({
      mapUnit: 1 / 2000,
      systems: [S(0, ["Human", "Faeyan"]), S(1, []), S(2, ["Human"])],
      tunnels: [
        { a: 0, b: 1, cost: 1 },
        { a: 1, b: 2, cost: 1 },
      ],
    });
    render(<Screen />);
    const [l01, l12] = mapScene().lanes;
    expect([l01.ownersA.length, l01.ownersB.length, l12.ownersA.length, l12.ownersB.length]).toEqual([2, 0, 0, 1]);
    expect(l01.reach).toBe(0.5);
    act(() => useGame.setState({ mapUnit: 1 / 4000 })); // now 800 long: 500 is 5/8, still stops at the middle
    expect(mapScene().lanes[0].reach).toBe(0.5);
    act(() => useGame.setState({ mapUnit: 1 / 10000 })); // 2000 long: a quarter from each end
    expect(mapScene().lanes[0].reach).toBeCloseTo(0.25);
  });
});

describe("backdrop", () => {
  it("one of the nine pictures is picked by the scenario file name, the same for the same file", () => {
    useGame.setState({ scenarioFile: "TheKingOnAHill.SCN" });
    render(<Screen />);
    const src = mapScene().bg!.src;
    expect(src).toMatch(/^\/ui\/starmap\/bg\/[1-9]\.jpg$/);
    expect(src).toBe(`/ui/starmap/bg/${bgIndex("thekingonahill.scn") + 1}.jpg`);
    for (const f of ["TheKingOnAHill.SCN", "Sphere.SCN", "X.SCN"]) {
      expect(bgIndex(f)).toBeLessThan(9);
    }
  });

  it("moves 0.03 x the pan, in the same direction as the stars", () => {
    useGame.setState({ scenarioFile: "TheKingOnAHill.SCN" });
    render(<Screen />);
    loadImage(image(bgSrc("TheKingOnAHill.SCN", 0)), 1920, 1200);
    expect(mapScene().bg!.w).toBeGreaterThan(0);
    expect(mapScene().bg!.dx).toBeCloseTo(0);
    press(viewport(), 1, 300, 300);
    move(viewport(), 340, 300);
    release(viewport(), 1, 340, 300);
    expect(mapScene().bg!.dx).toBeCloseTo(40 * 0.03, 1);
  });
});

const viewButton = (title: string) => screen.getByTitle(title).querySelector(".button")!;

describe("view buttons beside Journal", () => {
  const zoomPct = () => Number(/zoom (\d+)%/.exec(screen.getByText(/zoom \d+%/).textContent!)![1]);
  beforeEach(() => vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }));
  afterEach(() => vi.useRealTimers());
  // a held button moves the map frame by frame; a plain click (press and release at once) does nothing
  const hold = (title: string, ms: number) => {
    const el = screen.getByTitle(title);
    fireEvent.pointerDown(el);
    act(() => void vi.advanceTimersByTime(ms));
    fireEvent.pointerUp(el);
  };
  it("a click does nothing; holding +/- zooms smoothly in and out", () => {
    render(<Screen />);
    fireEvent.click(viewButton("Zoom in"));
    expect(zoomPct()).toBe(100);
    hold("Zoom in", 200);
    const zoomed = zoomPct();
    expect(zoomed).toBeGreaterThan(100);
    hold("Zoom out", 200);
    expect(zoomPct()).toBeLessThan(zoomed);
    const after = zoomPct();
    act(() => void vi.advanceTimersByTime(200)); // released: no more movement
    expect(zoomPct()).toBe(after);
  });
  it("a held arrow button pans the map and Reset view brings it back", () => {
    render(<Screen />);
    const before = mapStar("Vega").px;
    hold("Pan left", 300);
    expect(mapStar("Vega").px).not.toBe(before);
    fireEvent.click(viewButton("Reset view"));
    expect(mapStar("Vega").px).toBe(before);
  });
  it("the arrow keys, + / - and Home / End act like the buttons while held", () => {
    render(<Screen />);
    const key = (k: string, ms: number) => {
      fireEvent.keyDown(window, { key: k });
      act(() => void vi.advanceTimersByTime(ms));
      fireEvent.keyUp(window, { key: k });
    };
    const before = pos("Vega");
    key("ArrowRight", 300);
    expect(pos("Vega")).not.toEqual(before);
    fireEvent.click(viewButton("Reset view"));
    key("+", 200);
    expect(zoomPct()).toBeGreaterThan(100);
    fireEvent.click(viewButton("Reset view"));
    key("Home", 300); // yaw
    expect(pos("Vega")).not.toEqual(before);
    fireEvent.click(viewButton("Reset view"));
    key("End", 300); // pitch
    expect(pos("Vega")).not.toEqual(before);
  });
});

describe("view buttons", () => {
  it.each([true, false])("opens the clicked empire in diplomacy (met: %s)", async (met) => {
    const race = "Erians";
    useGame.setState({
      raceScores: [{ race: "Humans" }, { race }],
      diplomacy: { me: "Humans", entries: [{
        race, met, attitude: 5, attitudeMax: 9, band: "neutral", status: "neutral",
        partner: false, sharedScience: false,
      }] },
    });
    render(<Screen />);
    const row = screen.getByRole("row", { name: /Erians/ });
    await userEvent.setup().click(within(row).getByRole(met ? "button" : "cell"));
    expect(useGame.getState().screen).toBe("diplomacy");
    const tab = screen.getByRole("button", { name: /Erians/ });
    expect(tab).toHaveAttribute("aria-pressed", "true");
    expect((tab as HTMLButtonElement).disabled).toBe(!met);
    if (!met) {
      expect(document.querySelector(".dip__panel")).toHaveTextContent("Not met");
      expect(useGame.getState().diplomacy?.entries[0].met).toBe(false);
    }
    expect(useGame.getState().diplomacyTarget).toBeUndefined();
    act(() => useGame.setState({ diplomacy: null, raceScores: undefined }));
  });

  it("keeps the score toggle available while the table is hidden", async () => {
    setLang("en");
    const user = userEvent.setup();
    render(<Screen />);
    await user.click(screen.getByRole("button", { name: "Hide scores" }));
    expect(screen.queryByRole("table")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show scores" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("lists race scores and shows percentages only while someone researches Temporal Engineering", () => {
    setLang("en");
    const rows = [{ race: "Alpha" }, { race: "Beta" }];
    useGame.setState({ raceScores: rows });
    render(<Screen />);
    const table = within(screen.getByRole("table"));
    expect(table.queryByText("Race")).toBeNull();
    act(() => useGame.setState({ playerRace: "Beta" }));
    expect(table.getByRole("button", { name: "Beta (you)" })).toBeTruthy();
    expect(table.getByRole("button", { name: "Alpha" })).toBeTruthy();
    act(() => useGame.setState({ playerRace: "Earth" }));
    expect(table.getAllByRole("columnheader")).toHaveLength(2);
    expect(table.getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["0", "0"]);
    const score = { economy: 10, military: 20, technology: 5, society: 7, total: 42 };
    act(() => useGame.setState({ raceScores: [{ ...rows[0], score }, rows[1]] }));
    expect(table.getByText("42").title).toContain("Military 20.00");
    act(() => useGame.setState({ raceScores: [rows[0], { ...rows[1], temporalPoints: GATE_COST / 2 }] }));
    expect(table.getByRole("columnheader", { name: "Temporal Engineering" })).toBeTruthy();
    expect(table.getByRole("row", { name: "Alpha 0 0%" })).toBeTruthy();
    expect(table.getByRole("row", { name: "Beta 0 50%" })).toBeTruthy();
    const first = { starId: 1, slot: 0, name: "Sol", owner: "Alpha" };
    const planets = [first, { ...first, starId: 2, name: "Vega" }];
    const split = [first, { ...planets[1], owner: "Beta" }];
    act(() => useGame.setState({ relics: { planets: split, years: 100 } }));
    expect(table.queryByRole("columnheader", { name: "Relics" })).toBeNull();
    act(() => useGame.setState({ relics: { planets, years: 75 } }));
    expect(table.getByRole("columnheader", { name: "Relics" })).toBeTruthy();
    expect(table.getByRole("row", { name: "Alpha 0 0% 75 years" })).toBeTruthy();
    expect(table.getByRole("row", { name: "Beta 0 50%" })).toBeTruthy();
    act(() => useGame.setState({ relics: { planets, years: 1 } }));
    expect(table.getByText("1 year")).toBeTruthy();
    act(() => useGame.setState({ relics: { planets: split, years: 100 } }));
    expect(table.queryByRole("columnheader", { name: "Relics" })).toBeNull();
    act(() => useGame.setState({ raceScores: rows, relics: undefined }));
    expect(table.getAllByRole("columnheader")).toHaveLength(2);
    act(() => useGame.setState({ raceScores: undefined }));
  });
  it("sit in the bottom-left row after the Journal button, as plate buttons, and Reset view has a Ukrainian tooltip", () => {
    setLang("uk");
    render(<Screen />);
    const row = document.querySelector(".starmap__view-buttons")!;
    expect(row.querySelectorAll(".plate").length).toBe(9); // + - , six arrow / rotate buttons, Reset view
    expect(screen.getByTitle("Скинути вигляд")).toBeInTheDocument();
  });
});

describe("star names toggle", () => {
  it("the bottom-left button hides and shows the names, and the choice is a persisted setting", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    expect(useGame.getState().settings.starNames).toBe(true);
    const n = mapLabels().length;
    expect(n).toBeGreaterThan(0);
    await u.click(screen.getByText("Aa"));
    expect(useGame.getState().settings.starNames).toBe(false);
    expect(mapLabels()).toEqual([]);
    await u.click(screen.getByText("Aa"));
    expect(mapLabels().length).toBe(n);
  });

  it("its tooltip follows the language", () => {
    setLang("uk");
    render(<Screen />);
    expect(screen.getByRole("switch", { name: "Назви зірок" })).toBeInTheDocument();
  });
});

describe("camera drags", () => {
  it("starts a selection box on a star", () => {
    render(<Screen />);
    const canvas = viewport().querySelector(".starmap__canvas")!;
    const [x, y] = pos("Sol");
    const [tx, ty] = pos("Tau Ceti");
    press(canvas, 0, x, y);
    move(canvas, tx + 6, ty + 6);
    expect(mapScene().box).not.toBeNull();
    release(canvas, 0, tx + 6, ty + 6);
    expect(selected("Tau Ceti")).toBe(true);
  });

  it("right drag rotates and does not open the menu or change the selection", () => {
    render(<Screen />);
    const before = pos("Vega");
    press(viewport(), 2, 300, 300);
    move(viewport(), 380, 330);
    release(viewport(), 2, 380, 330);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(pos("Vega")).not.toEqual(before);
    expect(anySelected()).toBe(false);
  });

  it("a right press that moves under 4 px is still a click", () => {
    render(<Screen />);
    const [x, y] = pos("Sol");
    press(mapCanvas(), 2, x, y);
    move(mapCanvas(), x + 2, y + 1);
    release(mapCanvas(), 2, x + 2, y + 1);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("middle drag pans, by the pointer distance", () => {
    render(<Screen />);
    const [x0, y0] = pos("Sol");
    press(viewport(), 1, 300, 300);
    move(viewport(), 340, 280);
    release(viewport(), 1, 340, 280);
    const [x1, y1] = pos("Sol");
    expect(x1 - x0).toBeCloseTo(40);
    expect(y1 - y0).toBeCloseTo(-20);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("left drag draws a rubber band and selects the stars inside it, without panning", () => {
    render(<Screen />);
    const before = pos("Sol");
    const [sx, sy] = before;
    const [vx, vy] = pos("Vega");
    press(viewport(), 0, sx - 6, sy - 6);
    move(viewport(), sx + 6, sy + 6);
    expect(mapScene().box).not.toBeNull();
    release(viewport(), 0, sx + 6, sy + 6);
    expect(mapScene().box).toBeNull();
    expect(pos("Sol")).toEqual(before);
    expect(selected("Sol")).toBe(true);
    expect(selected("Vega")).toBe(false);
    // a box over an own star and a foreign one selects only the own star
    press(viewport(), 0, Math.min(sx, vx) - 6, Math.min(sy, vy) - 6);
    move(viewport(), Math.max(sx, vx) + 6, Math.max(sy, vy) + 6);
    release(viewport(), 0, Math.max(sx, vx) + 6, Math.max(sy, vy) + 6);
    expect(selected("Sol")).toBe(true);
    expect(selected("Vega")).toBe(false);
    // a box over two own stars selects both and the panel shows a count
    const [tx, ty] = pos("Tau Ceti");
    press(viewport(), 0, Math.min(sx, tx) - 6, Math.min(sy, ty) - 6);
    move(viewport(), Math.max(sx, tx) + 6, Math.max(sy, ty) + 6);
    release(viewport(), 0, Math.max(sx, tx) + 6, Math.max(sy, ty) + 6);
    expect(selected("Sol")).toBe(true);
    expect(selected("Tau Ceti")).toBe(true);
    expect(screen.getAllByText(/\d+ systems selected/).length).toBe(2); // panel and status line
    // an empty box clears; a plain click on empty space clears too
    press(viewport(), 0, 5, 5);
    move(viewport(), 15, 15);
    release(viewport(), 0, 15, 15);
    expect(anySelected()).toBe(false);
  });

  it("the markers are positioned by the same projection after a rotation, and picking still works", () => {
    render(<Screen />);
    press(viewport(), 2, 300, 300);
    move(viewport(), 400, 300);
    release(viewport(), 2, 400, 300);
    clickStar("Vega");
    expect(selected("Vega")).toBe(true);
    expect(screen.getByText(/Vega - /)).toBeInTheDocument(); // status line names the picked system
  });

  it("the Reset view button resets the rotation", () => {
    render(<Screen />);
    const before = pos("Vega");
    press(viewport(), 2, 300, 300);
    move(viewport(), 400, 340);
    release(viewport(), 2, 400, 340);
    fireEvent.click(document.querySelector('[title="Reset view"] .button')!);
    expect(pos("Vega")).toEqual(before);
  });
});

describe("vanilla starfield layer", () => {
  it("is muted while a background picture is shown, full strength with background off", () => {
    useGame.setState({ scenarioFile: "TheKingOnAHill.SCN" });
    render(<Screen />);
    const vp = () => document.querySelector(".starmap__viewport")!;
    act(() => game.setSetting("background", 0));
    expect(vp().className).toContain("starmap__viewport--bg");
    act(() => game.setSetting("background", -1));
    expect(vp().className).not.toContain("starmap__viewport--bg");
    expect(mapScene().sky.alpha).toBe(1);
    act(() => game.setSetting("background", 0));
    expect(mapScene().sky.alpha).toBe(0.25);
  });

  it("slides with rotation and pan, by less than the overscan", () => {
    render(<Screen />);
    const shift = () => [mapScene().sky.sx + 0, mapScene().sky.sy + 0]; // no -0
    expect(shift()).toEqual([0, 0]);
    press(viewport(), 2, 300, 300);
    move(viewport(), 380, 330);
    release(viewport(), 2, 380, 330);
    const [x, y] = shift();
    expect(Math.abs(x) + Math.abs(y)).toBeGreaterThan(0);
    expect(Math.abs(x)).toBeLessThan(0.08 * 900);
    press(viewport(), 1, 400, 300);
    move(viewport(), 300, 260);
    release(viewport(), 1, 300, 260);
    expect(shift()).not.toEqual([x, y]);
  });
});

describe("starting star", () => {
  const home = { ...SYSTEMS[0], x: 0.8, y: 0.2, home: true };
  const px = (id: number) => [mapStar(id).px, mapStar(id).py];
  const cx = () => [
    parseFloat(document.querySelector<HTMLElement>(".starmap__viewport")!.clientWidth as unknown as string) / 2,
    300,
  ];
  it("a new game centres the camera on the home star; Reset view after a pan and rotate returns to it", () => {
    useGame.setState({
      systems: [home, ...SYSTEMS.slice(1)],
      startStarId: home.id,
    });
    render(<Screen />);
    const [x0, y0] = px(home.id);
    expect(x0).toBeCloseTo(cx()[0], 0);
    expect(y0).toBeCloseTo(cx()[1], 0);
    press(viewport(), 2, 300, 300);
    move(viewport(), 380, 330);
    release(viewport(), 2, 380, 330);
    expect(px(home.id)[0]).not.toBeCloseTo(x0, 0);
    fireEvent.click(viewButton("Reset view"));
    expect(px(home.id)[0]).toBeCloseTo(x0, 0);
    expect(px(home.id)[1]).toBeCloseTo(y0, 0);
  });
  it("no start star: Reset view falls back to the map centre", () => {
    useGame.setState({ systems: SYSTEMS, startStarId: null });
    render(<Screen />);
    fireEvent.click(viewButton("Reset view"));
    expect(mapScene().stars.length).toBeGreaterThan(0);
  });
});

describe("right column scale", () => {
  it("is 1 up to 1280 wide, grows with the screen and is capped at 2", () => {
    expect(sideScale(800)).toBe(1);
    expect(sideScale(1280)).toBe(1);
    expect(sideScale(1920)).toBe(1.5);
    expect(sideScale(2560)).toBe(2);
    expect(sideScale(5000)).toBe(2);
  });

  it("the column carries the scale and CSS zooms the whole column by it; a resize follows", () => {
    render(<Screen />);
    const col = () => document.querySelector<HTMLElement>(".starmap__col--side")!;
    expect(col().style.getPropertyValue("--side-k")).toBe(String(sideScale(window.innerWidth)));
    act(() => {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: 1920,
      });
      window.dispatchEvent(new Event("resize"));
    });
    expect(col().style.getPropertyValue("--side-k")).toBe("1.5");
    expect(readFileSync(`${process.cwd()}/src/screens/starmap/StarMap/StarMap.css`, "utf8")).toMatch(
      /\.starmap__col--side \{[^}]*zoom: var\(\s*--side-k,\s*1\s*\)/,
    );
  });

  it("the Journal button shows the unread count and opens the message journal", () => {
    const ev = (id: number, read: boolean) => ({
      id,
      kind: 5,
      date: { tick: 0, year: 2100, month: 1, day: id },
      text: `event ${id}`,
      args: [],
      read,
    });
    act(() =>
      useGame.setState({
        events: [ev(1, true), ev(2, false), ev(3, false)],
        journalOpen: false,
      }),
    );
    render(<Screen />);
    const button = screen.getByText("Journal (2)").closest(".button") as HTMLElement;
    fireEvent.click(button);
    expect(useGame.getState().journalOpen).toBe(true);
    expect(screen.getByText("event 3")).toBeTruthy();
    act(() => useGame.setState({ events: [], journalOpen: false }));
  });

  it("owners are shown by race name in the UI language, never in the game's Russian", async () => {
    const u = userEvent.setup();
    act(() =>
      useGame.setState({
        systems: SYSTEMS.map((x) => (x.id === 3 ? { ...x, owner: "Sharatars" } : x)),
      }),
    );
    render(<Screen />);
    clickStar("Sirius");
    expect(screen.getByText(/Sirius - Sharatars/)).toBeTruthy();
    act(() => setLang("uk"));
    expect(screen.getByText(/Sirius - Шаратари/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("Sharatars");
  });
});
