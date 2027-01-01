import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StarPanel, leaderSrc } from "../../../../src/screens/starmap/StarPanel/StarPanel";
import { useGame, type StarSystem } from "../../../../src/app/state/store";
import type { PlanetEconView } from "../../../../src/game/engine";

const econ = (o: Partial<PlanetEconView>): PlanetEconView => ({
  empire: 6,
  stock: [],
  food: 0,
  reserve: 0,
  freeStock: 9737,
  production: 0,
  stockTotal: 13577,
  specialists: 0,
  deficit: 0,
  prodMod: 1.29,
  sciMod: 1,
  popMod: 1.2,
  resources: [true, true, false, false, false, true],
  queue: [],
  plannedProduction: 0,
  orders: 0,
  ...o,
});
const own: StarSystem = {
  id: 0,
  name: "Sun",
  x: 0,
  y: 0,
  owner: "Земляне",
  planets: 2,
  pop: "",
  note: "",
  explored: true,
  planetList: [
    { id: 1, type: "Rich", n: 2, owner: "Земляне", home: true },
    { id: 2, type: "Normal", n: 2, owner: "Земляне", home: true },
  ],
  planetEcon: [
    { id: 1, name: "a", econ: econ({}) },
    { id: 2, name: "b", econ: econ({ sciMod: 1.2, prodMod: 1 }) },
  ],
};
const enemy: StarSystem = {
  id: 1,
  name: "Zeta Virginis",
  x: 0,
  y: 0,
  owner: "Urgans",
  planets: 1,
  pop: "",
  note: "",
  explored: true,
  planetList: [{ id: 3, type: "Normal", n: 2, owner: "Urgans", home: false }],
  planetEcon: [
    {
      id: 3,
      name: "c",
      econ: econ({ empire: 8, prodMod: 1.04, sciMod: 0.95, popMod: 1.04 }),
    },
  ],
};

beforeEach(() => useGame.setState((g) => ({ settings: { ...g.settings, language: "en" } })));
afterEach(() => vi.useRealTimers());

describe("StarPanel", () => {
  it.each(["Normal1", "Normal2", "Normal3", "normal1"])("labels %s as Normal", (type) => {
    const system = { ...enemy, planetList: [{ ...enemy.planetList![0], type }] };
    render(<StarPanel system={system} playerRace="Земляне" />);
    expect(screen.getByText("(Normal)")).toBeTruthy();
  });

  it("loads planet sprites under the GitHub Pages base", ({ onTestFinished }) => {
    vi.stubEnv("BASE_URL", "/remember-tomorrow/");
    onTestFinished(() => vi.unstubAllEnvs());
    render(<StarPanel system={own} playerRace="Земляне" />);
    const sphere = document.querySelector<HTMLElement>(".starpanel__sphere");
    expect(sphere?.style.backgroundImage).toContain("/remember-tomorrow/ui/economy/planets/planet");
  });

  it("own star: Pop/Free numbers and the modifier rows, roman numerals", () => {
    render(<StarPanel system={own} playerRace="Земляне" />);
    expect(document.querySelectorAll(".starpanel__planet")).toHaveLength(2);
    expect(screen.getByText("Sun-I")).toBeTruthy();
    expect(screen.getAllByText("(Rich)")).toHaveLength(1);
    expect(screen.getAllByText("Population: 13577")).toHaveLength(2);
    expect(screen.getAllByText("Free: 9737")).toHaveLength(2);
    expect(screen.getByText("Production: +29%")).toBeTruthy();
    expect(screen.getAllByText("Growth: +20%")).toHaveLength(2);
    expect(screen.getByText("Science: +20%")).toBeTruthy();
  });
  it("explored enemy star: no Pop/Free numbers, negative values keep their minus", () => {
    render(<StarPanel system={enemy} playerRace="Земляне" />);
    expect(screen.getByText("(Normal)")).toBeTruthy();
    expect(screen.queryByText(/Free:/)).toBeNull();
    expect(screen.queryByText(/^Population: \d/)).toBeNull();
    expect(screen.getByText("Production: +4%")).toBeTruthy();
    expect(screen.getByText("Science: -5%")).toBeTruthy();
    expect(screen.getByText("Growth: +4%")).toBeTruthy();
  });
  it("unexplored enemy star: panel only says Unknown system", () => {
    render(<StarPanel system={{ ...enemy, explored: false }} playerRace="Земляне" />);
    expect(document.querySelector(".starpanel--empty")!.textContent).toBe("Unknown system");
    expect(document.querySelector(".starpanel__planet")).toBeNull();
  });
  it("a planet sphere turns through a CSS animation on hover only (no JS timer)", () => {
    const css = readFileSync("src/screens/starmap/StarPanel/StarPanel.css", "utf8");
    expect(css).toMatch(
      /\.starpanel__body:hover \.starpanel__sphere\s*\{[^}]*animation:[^}]*steps\(var\(--frames, 31\)\)/,
    );
    expect(css).toMatch(/@keyframes starpanel-spin/);
    render(<StarPanel system={enemy} playerRace="Земляне" />);
    expect(document.querySelector(".starpanel__sphere")).toBeTruthy();
  });
  it("the strip frame count is one CSS variable: 32 for the rich planet's Earth, 31 for the other movies", () => {
    render(
      <StarPanel
        system={{
          ...enemy,
          planetList: [
            { type: "Rich", id: 1 },
            { type: "Poor", id: 2 },
          ] as never,
        }}
        playerRace="Земляне"
      />,
    );
    const f = [...document.querySelectorAll<HTMLElement>(".starpanel__sphere")].map((e) =>
      e.style.getPropertyValue("--frames"),
    );
    expect(f).toEqual(["32", "31"]);
  });
  it("cycles through all five normal planet sprites by planet id", () => {
    render(
      <StarPanel
        system={{
          ...enemy,
          planetList: Array.from({ length: 6 }, (_, id) => ({ type: "Normal", id, n: 1, owner: "Urgans", home: false })),
        }}
        playerRace="Земляне"
      />,
    );
    const movies = [...document.querySelectorAll<HTMLElement>(".starpanel__sphere")].map((el) => el.dataset.movie);
    expect(movies).toEqual(["4", "1", "0", "2", "6", "4"]);
  });
});

describe("StarPanel click", () => {
  it("clicking an own planet opens its economy screen; other planets do nothing", () => {
    useGame.setState({ screen: "starmap", economyPlanetId: null });
    const { unmount } = render(<StarPanel system={own} playerRace="Земляне" />);
    const blocks = document.querySelectorAll(".starpanel__planet");
    fireEvent.click(blocks[1]);
    expect(useGame.getState().screen).toBe("economy");
    expect(useGame.getState().economyPlanetId).toBe(2);
    unmount();
    useGame.setState({ screen: "starmap", economyPlanetId: null });
    render(<StarPanel system={enemy} playerRace="Земляне" />);
    fireEvent.click(document.querySelector(".starpanel__planet")!);
    expect(useGame.getState().screen).toBe("starmap");
  });
});

describe("StarPanel leader", () => {
  it("uses a /races picture for every empire", () => {
    render(<StarPanel system={own} playerRace="Земляне" />);
    expect(document.querySelector(".starpanel__leader")!.getAttribute("src")).toBe("/ui/common/races/HUMAN.jpg"); // empire 6
    document.body.innerHTML = "";
    render(<StarPanel system={enemy} playerRace="Земляне" />);
    expect(document.querySelector(".starpanel__leader")!.getAttribute("src")).toBe("/ui/common/races/URGAN.jpg"); // Urgan: user-supplied picture
    for (let e = 0; e < 9; e++) {
      expect(leaderSrc(e)).toMatch(/^\/ui\/common\/races\//);
    } // all nine empires, incl. Dril (2) and Logan (4)
  });
});
