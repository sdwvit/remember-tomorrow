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
import { Screen } from "../../../components/Screen/Screen";
import { bgIndex, sideScale } from "./StarMap";
import { useGame, game } from "../../../app/store";
import { mapState } from "../mapState";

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
// the menu title repeats the name, so look at the map labels only
const sysEl = (name: string) =>
  screen
    .getAllByText(name)
    .find((e) => e.closest(".starmap__system"))!
    .closest(".starmap__system") as HTMLElement;
const press = (el: Element, button: number, x = 0, y = 0) =>
  fireEvent.pointerDown(el, { button, clientX: x, clientY: y, pointerId: 1 });
const move = (el: Element, x: number, y: number) => fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: 1 });
const release = (el: Element, button: number, x = 0, y = 0) =>
  fireEvent.pointerUp(el, { button, clientX: x, clientY: y, pointerId: 1 });
const rightClick = (el: Element, x = 400, y = 300) => {
  press(el, 2, x, y);
  release(el, 2, x, y);
};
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

describe("star map right click", () => {
  it("suppresses the browser menu, selects the system and opens the menu listing its owned planets", () => {
    render(<Screen />);
    expect(fireEvent.contextMenu(sysEl("Sol"))).toBe(false); // false = default prevented
    rightClick(sysEl("Sol"));
    expect(sysEl("Sol")).toHaveClass("starmap__system--selected");
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((b) => b.textContent),
    ).toEqual(["Sol-I", "Sol-II"]); // only the player's planets: not the neutral third one
  });
  it("a star without a planet of the player gets no menu, even when several other races share it", () => {
    render(<Screen />);
    rightClick(sysEl("Vega"));
    expect(sysEl("Vega")).toHaveClass("starmap__system--selected");
    expect(screen.queryByRole("menu")).toBeNull();
    rightClick(sysEl("Alpha Centauri")); // Aliens and Eryans, no Earth planet
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it("right click on empty space clears the selection and closes the menu", () => {
    render(<Screen />);
    rightClick(sysEl("Sol"));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(fireEvent.contextMenu(viewport())).toBe(false);
    rightClick(viewport());
    expect(screen.queryByRole("menu")).toBeNull();
    expect(sysEl("Sol")).not.toHaveClass("starmap__system--selected");
  });

  it("Esc closes the menu first, a second Esc leaves for the main menu; an outside press closes it too", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    rightClick(sysEl("Sol"));
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useGame.getState().screen).toBe("starmap");
    rightClick(sysEl("Sirius"));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("menu");
  });

  it("a planet in the menu opens the economy screen of that planet", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    rightClick(sysEl("Sol"));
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
  const src = (n: string) => sysEl(n).querySelector("img")!.getAttribute("src")!;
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
  const nodes = () =>
    [...document.querySelectorAll<HTMLElement>(".starmap__system")].map((e) =>
      e.getAttribute("style")!.replace(/--near[^;]*;|--z[^;]*;/g, ""),
    );
  it("node positions are the same with names on and off, hover, selection, and long or short names", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    const on = nodes();
    await u.click(screen.getByText("Aa"));
    expect(nodes()).toEqual(on);
    const sol = document.querySelector<HTMLElement>('[data-sys="1"]')!;
    await u.hover(sol);
    fireEvent.click(sol);
    expect(nodes()).toEqual(on);
  });
  it("long and short names give the same position", () => {
    const sys = (name: string) => [{ ...SYSTEMS[0], name }, ...SYSTEMS.slice(1)];
    useGame.setState({ systems: sys("X") });
    const { unmount } = render(<Screen />);
    const a = nodes()[0];
    unmount();
    useGame.setState({
      systems: sys("An extremely long star system name indeed"),
    });
    render(<Screen />);
    expect(nodes()[0]).toBe(a);
  });
  it("the label is out of the node's layout box (absolutely positioned in the stylesheet)", () => {
    const css = readFileSync(`${process.cwd()}/src/screens/starmap/StarMap/StarMap.css`, "utf8");
    expect(css).toMatch(/\.starmap__label \{[^}]*position: absolute/);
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
  it("draws a marker per fleet with a tooltip, and a click shows it in the panel", async () => {
    useGame.setState({
      playerRace: "Humans",
      fleets: [F(1, 0, 3, 0.4), F(2, 0, 5, 0.4), F(3, null, 7, 0.6)],
    });
    const u = userEvent.setup();
    render(<Screen />);
    const marks = [...document.querySelectorAll<HTMLElement>(".starmap__fleet")];
    expect(marks).toHaveLength(3);
    expect(marks[0].title).toContain("3 ships");
    expect(marks[2]).toHaveClass("starmap__fleet--moving");
    // two fleets at one star do not sit on the same pixel
    expect(marks[0].getAttribute("style")).not.toBe(marks[1].getAttribute("style"));
    await u.click(marks[1]);
    expect(marks[1]).toHaveClass("starmap__fleet--selected");
    expect(screen.getByText("Fleet Fleet 2")).toBeInTheDocument(); // own fleet panel: name and ship count
    expect(document.querySelector(".fleetp--own")).toBeTruthy();
  });
  it("opens with the requested fleet selected (spaceport row click)", () => {
    useGame.setState({
      playerRace: "Humans",
      fleets: [F(1, 0, 3, 0.4), F(2, 0, 5, 0.4), F(3, null, 7, 0.6)],
    });
    mapState.focusFleet = 3;
    render(<Screen />);
    const marks = [...document.querySelectorAll<HTMLElement>(".starmap__fleet")];
    expect(marks[2]).toHaveClass("starmap__fleet--selected");
    expect(marks[0]).not.toHaveClass("starmap__fleet--selected");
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
    const m = document.querySelector<HTMLElement>('[data-fleet="3"]')!;
    expect(m.style.getPropertyValue("--px")).toBe("450px");
    expect(m.style.getPropertyValue("--py")).toBe("300px");
    expect(mapState.view.pitch).toBeCloseTo(1.75); // tilt and turn are kept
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
    const picked = [...document.querySelectorAll(".starmap__fleet--selected")].map((e) => e.getAttribute("data-fleet"));
    expect(picked.sort()).toEqual(["1", "3"]); // the other race's fleet 2 stays out
    expect(document.querySelector(".starmap__system--selected")).toBeNull();
    press(vp, 2, 5, 5);
    release(vp, 2, 5, 5); // open space
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(document.querySelectorAll(".starmap__fleet--selected")).toHaveLength(2);
  });
  it("a drag box with no fleet in it selects stars", () => {
    useGame.setState({ playerRace: "Humans", fleets: [] });
    render(<Screen />);
    const vp = document.querySelector(".starmap__viewport")!;
    press(vp, 0, 1, 1);
    move(vp, 899, 599);
    release(vp, 0, 899, 599);
    expect(document.querySelector(".starmap__system--selected")).not.toBeNull();
  });
  it("none without fleet data", () => {
    useGame.setState({ fleets: [] });
    render(<Screen />);
    expect(document.querySelector(".starmap__fleet")).toBeNull();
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
  const f = (id: number, owner: string, starId: number | null) => ({
    id,
    owner,
    starId,
    destStarId: starId == null ? 0 : null,
    name: `F${id}`,
    shipCount: 2,
    ships: [],
    x: 0.3,
    y: 0.5,
    z: 0,
  });
  it("an unexplored enemy star is grey, no owner in tip, panel or status, no home mark; an explored one shows them", async () => {
    useGame.setState({
      playerRace: "Humans",
      systems: [E(0, true), E(1, false)],
    });
    const u = userEvent.setup();
    render(<Screen />);
    const c = (n: string) => document.querySelector<HTMLElement>(`[data-sys="${n}"]`)!.style.getPropertyValue("--c");
    expect(c("0")).not.toBe(c("1"));
    expect(c("1")).toMatch(/^#([0-9a-f]{2})\1\1$/i); // grey: equal r, g, b
    expect(document.querySelector('[data-sys="1"]')).not.toHaveClass("starmap__system--home");
    await u.click(document.querySelector('[data-sys="1"]')!);
    expect(screen.queryByText(/Vagalars/)).toBeNull();
    expect(screen.queryByText(/★/)).toBeNull();
    await u.click(document.querySelector('[data-sys="0"]')!);
    expect(screen.getAllByText(/Vagalars/).length).toBeGreaterThan(0);
  });

  it("other races' fleets show only parked at an explored star; own fleets always", () => {
    useGame.setState({
      playerRace: "Humans",
      systems: [E(0, true), E(1, false)],
      fleets: [f(1, "Vagalars", 0), f(2, "Vagalars", 1), f(3, "Vagalars", null), f(4, "Humans", null)],
    });
    render(<Screen />);
    expect([...document.querySelectorAll("[data-fleet]")].map((e) => e.getAttribute("data-fleet"))).toEqual(["1", "4"]);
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
    const lines = [...document.querySelectorAll(".starmap__tunnels line")];
    expect(lines).toHaveLength(2);
    expect(lines[0]).not.toHaveClass("starmap__tunnel--known");
    expect(lines[1]).toHaveClass("starmap__tunnel--known");
  });
});

describe("backdrop", () => {
  it("one of the nine pictures is picked by the scenario file name, the same for the same file", () => {
    useGame.setState({ scenarioFile: "TheKingOnAHill.SCN" });
    render(<Screen />);
    const src = document.querySelector(".starmap__bg img")!.getAttribute("src")!;
    expect(src).toMatch(/^\/ui\/starmap\/bg\/[1-9]\.jpg$/);
    expect(src).toBe(`/ui/starmap/bg/${bgIndex("thekingonahill.scn") + 1}.jpg`);
    for (const f of ["TheKingOnAHill.SCN", "Sphere.SCN", "X.SCN"]) {
      expect(bgIndex(f)).toBeLessThan(9);
    }
  });

  it("moves 0.03 x the pan, in the same direction as the stars", () => {
    useGame.setState({ scenarioFile: "TheKingOnAHill.SCN" });
    render(<Screen />);
    const img = document.querySelector<HTMLElement>(".starmap__bg")!;
    const pic = img.querySelector("img")!;
    Object.defineProperty(pic, "naturalWidth", { value: 1920 });
    Object.defineProperty(pic, "naturalHeight", { value: 1200 });
    fireEvent.load(pic);
    expect(img.style.getPropertyValue("--bx")).toBe("0px");
    press(viewport(), 1, 300, 300);
    move(viewport(), 340, 300);
    release(viewport(), 1, 340, 300);
    expect(parseFloat(img.style.getPropertyValue("--bx"))).toBeCloseTo(40 * 0.03, 1);
  });
});

const viewButton = (title: string) => screen.getByTitle(title).querySelector(".button")!;

describe("view buttons beside Journal", () => {
  const pos = (n: string) => {
    const st = sysEl(n).style;
    return [st.getPropertyValue("--px"), st.getPropertyValue("--py")];
  };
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
    const before = sysEl("Vega").style.getPropertyValue("--px");
    hold("Pan left", 300);
    expect(sysEl("Vega").style.getPropertyValue("--px")).not.toBe(before);
    fireEvent.click(viewButton("Reset view"));
    expect(sysEl("Vega").style.getPropertyValue("--px")).toBe(before);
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
    const n = document.querySelectorAll(".starmap__label").length;
    expect(n).toBeGreaterThan(0);
    await u.click(screen.getByText("Aa"));
    expect(useGame.getState().settings.starNames).toBe(false);
    expect(document.querySelectorAll(".starmap__label").length).toBe(0);
    await u.click(screen.getByText("Aa"));
    expect(document.querySelectorAll(".starmap__label").length).toBe(n);
  });

  it("its tooltip follows the language", () => {
    setLang("uk");
    render(<Screen />);
    expect(screen.getByRole("switch", { name: "Назви зірок" })).toBeInTheDocument();
  });
});

describe("camera drags", () => {
  const pos = (n: string) => {
    const st = sysEl(n).style;
    return [st.getPropertyValue("--px"), st.getPropertyValue("--py")];
  };

  it("right drag rotates and does not open the menu or change the selection", () => {
    render(<Screen />);
    const before = pos("Vega");
    press(viewport(), 2, 300, 300);
    move(viewport(), 380, 330);
    release(viewport(), 2, 380, 330);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(pos("Vega")).not.toEqual(before);
    expect(document.querySelector(".starmap__system--selected")).toBeNull();
  });

  it("a right press that moves under 4 px is still a click", () => {
    render(<Screen />);
    press(sysEl("Sol"), 2, 300, 300);
    move(viewport(), 302, 301);
    release(sysEl("Sol"), 2, 302, 301);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("middle drag pans, by the pointer distance", () => {
    render(<Screen />);
    const [x0, y0] = pos("Sol").map(parseFloat);
    press(viewport(), 1, 300, 300);
    move(viewport(), 340, 280);
    release(viewport(), 1, 340, 280);
    const [x1, y1] = pos("Sol").map(parseFloat);
    expect(x1 - x0).toBeCloseTo(40);
    expect(y1 - y0).toBeCloseTo(-20);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("left drag draws a rubber band and selects the stars inside it, without panning", () => {
    render(<Screen />);
    const before = pos("Sol");
    const [sx, sy] = before.map(parseFloat);
    const [vx, vy] = pos("Vega").map(parseFloat);
    press(viewport(), 0, sx - 6, sy - 6);
    move(viewport(), sx + 6, sy + 6);
    expect(document.querySelector(".starmap__box")).not.toBeNull();
    release(viewport(), 0, sx + 6, sy + 6);
    expect(document.querySelector(".starmap__box")).toBeNull();
    expect(pos("Sol")).toEqual(before);
    expect(sysEl("Sol")).toHaveClass("starmap__system--selected");
    expect(sysEl("Vega")).not.toHaveClass("starmap__system--selected");
    // a box over an own star and a foreign one selects only the own star
    press(viewport(), 0, Math.min(sx, vx) - 6, Math.min(sy, vy) - 6);
    move(viewport(), Math.max(sx, vx) + 6, Math.max(sy, vy) + 6);
    release(viewport(), 0, Math.max(sx, vx) + 6, Math.max(sy, vy) + 6);
    expect(sysEl("Sol")).toHaveClass("starmap__system--selected");
    expect(sysEl("Vega")).not.toHaveClass("starmap__system--selected");
    // a box over two own stars selects both and the panel shows a count
    const [tx, ty] = pos("Tau Ceti").map(parseFloat);
    press(viewport(), 0, Math.min(sx, tx) - 6, Math.min(sy, ty) - 6);
    move(viewport(), Math.max(sx, tx) + 6, Math.max(sy, ty) + 6);
    release(viewport(), 0, Math.max(sx, tx) + 6, Math.max(sy, ty) + 6);
    expect(sysEl("Sol")).toHaveClass("starmap__system--selected");
    expect(sysEl("Tau Ceti")).toHaveClass("starmap__system--selected");
    expect(screen.getAllByText(/\d+ systems selected/).length).toBe(2); // panel and status line
    // an empty box clears; a plain click on empty space clears too
    press(viewport(), 0, 5, 5);
    move(viewport(), 15, 15);
    release(viewport(), 0, 15, 15);
    expect(document.querySelector(".starmap__system--selected")).toBeNull();
  });

  it("the markers are positioned by the same projection after a rotation, and picking still works", () => {
    render(<Screen />);
    press(viewport(), 2, 300, 300);
    move(viewport(), 400, 300);
    release(viewport(), 2, 400, 300);
    fireEvent.click(sysEl("Vega"));
    expect(sysEl("Vega")).toHaveClass("starmap__system--selected");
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
  it("is muted by a viewport class while a background picture is shown, full strength with background off", () => {
    render(<Screen />);
    const vp = () => document.querySelector(".starmap__viewport")!;
    act(() => game.setSetting("background", 0));
    expect(vp().className).toContain("starmap__viewport--bg");
    act(() => game.setSetting("background", -1));
    expect(vp().className).not.toContain("starmap__viewport--bg");
    expect(readFileSync(`${process.cwd()}/src/screens/starmap/StarMap/StarMap.css`, "utf8")).toMatch(
      /\.starmap__viewport--bg \.starmap__sky \{\s*opacity: 0\.25;\s*\}/,
    );
    act(() => game.setSetting("background", 0));
  });

  it("slides with rotation and pan, by less than the overscan", () => {
    render(<Screen />);
    const sky = () => document.querySelector<HTMLElement>(".starmap__sky")!;
    const shift = () => [
      parseFloat(sky().style.getPropertyValue("--sx")),
      parseFloat(sky().style.getPropertyValue("--sy")),
    ];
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
  const px = (id: number) => {
    const st = document.querySelector<HTMLElement>(`[data-sys="${id}"]`)!.style;
    return [parseFloat(st.getPropertyValue("--px")), parseFloat(st.getPropertyValue("--py"))];
  };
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
    expect(document.querySelector(".starmap__system")).not.toBeNull();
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

  it("the sky is the shared Starfield canvas inside the sliding layer", () => {
    render(<Screen />);
    expect(document.querySelector(".starmap__sky > canvas.starfield")).not.toBeNull();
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
    await u.click(sysEl("Sirius"));
    expect(screen.getByText(/Sirius - Sharatars/)).toBeTruthy();
    act(() => setLang("uk"));
    expect(screen.getByText(/Sirius - Шаратари/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("Sharatars");
  });
});
