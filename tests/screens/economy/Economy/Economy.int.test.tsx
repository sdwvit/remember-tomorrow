import { render, screen, act, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mapState } from "../../../../src/screens/starmap/mapState";
import { Economy } from "../../../../src/screens/economy/Economy/Economy";
import { game, useGame } from "../../../../src/app/state/store";

const econ = (over = {}) => ({
  empire: 3,
  stock: [10, 20, 30, 40, 50, 60.5, 0, 0, 0, 0, 0, 0, 0],
  food: 12,
  reserve: 0,
  freeStock: 0,
  production: 0,
  stockTotal: 0,
  specialists: 0,
  deficit: 2,
  prodMod: 1.29,
  sciMod: 0.9,
  popMod: 1,
  resources: [true, false, true, false, false, true],
  queue: [3, 0x70],
  ...over,
});
const sys = (econOver = {}) =>
  [
    {
      id: 1,
      name: "Sirius",
      x: 0,
      y: 0,
      owner: "",
      planets: 2,
      pop: "",
      note: "",
      planetList: [
        { id: 7, type: "Normal", n: 1, owner: "Humans", home: true },
        { id: 8, type: "Normal", n: 1, owner: "Vagals", home: false },
      ],
      planetEcon: [
        { id: 7, name: "Terra", econ: econ(econOver) },
        { id: 8, name: "Luna", econ: econ({ queue: [] }) },
      ],
    },
  ] as never;

beforeEach(() =>
  useGame.setState({
    playerRace: "Humans",
    screen: "economy",
    economyPlanetId: 7,
    systems: sys(),
    date: "2030-02-04",
    settings: { ...useGame.getState().settings, language: "en" },
  }),
);

// the windows from bottom to top (stacking is by z-index; the DOM order is fixed)
const stack = () =>
  screen
    .getAllByRole("dialog")
    .sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex))
    .map((d) => d.getAttribute("aria-label"));
const nav = (label: string) => within(document.querySelector(".eco__nav") as HTMLElement).getByText(label);

describe("Economy screen", () => {
  // the stats come from the engine (planetStats); the test has no engine, so stub it with numbers derived from the planet
  beforeEach(
    () =>
      void vi.spyOn(game, "planetStats").mockImplementation((id) => ({
        workers: 100 + id,
        workersPerYear: 8.4,
        population: 4567,
        populationPerYear: 8.4,
        production: id === 7 ? 29 : 50,
        science: 12,
        partnerScience: 0,
      })),
  );
  it("sorts spaceport fleets by monthly upkeep and opens the chosen fleet", async ({ onTestFinished }) => {
    const u = userEvent.setup();
    const fleets = vi.spyOn(game, "spaceportFleets").mockReturnValue([
      { fleetId: 8, name: "Alpha", ships: 10, model: "A", speed: 5, range: 12, upkeep: [0.05, 1, 1, 1, 1, 10] },
      { fleetId: 9, name: "Beta", ships: 2, model: "B", speed: null, range: null, upkeep: [0.125, 1, 1, 1, 1, 2] },
    ]);
    const open = vi.spyOn(game, "toStarMap").mockImplementation(() => {});
    onTestFinished(() => {
      fleets.mockRestore();
      open.mockRestore();
    });
    render(<Economy />);
    await u.click(nav("Spaceport"));
    const grid = within(screen.getByRole("dialog", { name: "Spaceport" }));
    const first = () => grid.getByText("Beta").closest(".ag-row")?.getAttribute("row-index");
    expect(await grid.findByText("0.125")).toBeTruthy();
    await u.click(grid.getByText("Provisions"));
    await waitFor(() => expect(first()).toBe("0"));
    await u.click(grid.getByText("Provisions"));
    await waitFor(() => expect(first()).toBe("1"));
    await u.click(grid.getByText("Ships"));
    await waitFor(() => expect(first()).toBe("0"));
    const previous = mapState.focusFleet;
    await u.click(grid.getByText("Beta"));
    expect(open).toHaveBeenCalled();
    expect(mapState.focusFleet).toBe(9);
    mapState.focusFleet = previous;
  });
  it("shows the chosen planet: name, date, stock, research and production plates", () => {
    render(<Economy />);
    expect(screen.getByText("Sirius-1")).toBeTruthy();
    expect(screen.getByText("February")).toBeTruthy();
    expect(screen.getByText("60.5")).toBeTruthy(); // stock[5] = last row (Provisions)
    expect(screen.getByText("107 (+8/yr)")).toBeTruthy(); // workers and their yearly growth
    expect(screen.getByText("4567 (+8/yr)")).toBeTruthy();
    expect(screen.getByText("29 (22 +29%)")).toBeTruthy(); // production per month
    expect(screen.getByText("12 (13 -10%)")).toBeTruthy(); // science points
    for (const n of ["Burmiton", "Riidium", "Metal", "Organics", "Plutonium", "Provisions"]) {
      expect(screen.getByText(n)).toBeTruthy();
    }
  });
  it("follows the planet id, refreshes with the tick, and shows the first planet when none is chosen", () => {
    render(<Economy />);
    act(() => game.openPlanet(8));
    expect(screen.getByText("Sirius-2")).toBeTruthy();
    act(() => useGame.setState({ economyPlanetId: null }));
    expect(screen.getByText("Sirius-1")).toBeTruthy();
    act(() => useGame.setState({ economyPlanetId: 8 }));
    expect(screen.getAllByText("50 (39 +29%)").length).toBeGreaterThan(0);
  });
  it("the time readout toggles the pause", async () => {
    const set = vi.spyOn(game, "setPaused").mockReturnValue(undefined as never);
    useGame.setState({ paused: true });
    render(<Economy />);
    await userEvent.setup().click(screen.getByText("February"));
    expect(set).toHaveBeenCalledWith(false);
  });
  it("Space pauses and resumes the game", async () => {
    const set = vi.spyOn(game, "setPaused").mockReturnValue(undefined as never);
    useGame.setState({ paused: false });
    render(<Economy />);
    await userEvent.setup().keyboard(" ");
    expect(set).toHaveBeenCalledWith(true);
  });
  it("Back and Escape return to the star map", async () => {
    render(<Economy />);
    const u = userEvent.setup();
    await u.click(screen.getByText("Back"));
    expect(useGame.getState().screen).toBe("starmap");
    useGame.setState({ screen: "economy" });
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("starmap");
  });
  it("each section button opens its own floating list window (three at once); the close box and Escape close the top one before leaving the screen", async () => {
    render(<Economy />);
    const u = userEvent.setup();
    expect(screen.queryByRole("dialog")).toBeNull();
    await u.click(nav("Construction"));
    expect(screen.getByRole("dialog", { name: "Choose project" })).toBeTruthy();
    await u.click(nav("Spaceport"));
    await u.click(nav("Planet list"));
    expect(stack()).toEqual(["Choose project", "Spaceport", "Planet list"]);
    await u.click(nav("Spaceport")); // the button toggles its own window
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    await u.click(nav("Spaceport"));
    await u.keyboard("{Escape}"); // closes the top (last opened) window only
    expect(stack()).toEqual(["Choose project", "Planet list"]);
    expect(useGame.getState().screen).toBe("economy");
    await u.pointer({
      target: screen.getByRole("dialog", { name: "Choose project" }),
      keys: "[MouseLeft>]",
    }); // a press raises its window
    expect(stack()).toEqual(["Planet list", "Choose project"]);
    const close = screen.getAllByRole("button", { name: "Close" });
    await u.click(close[0]);
    await u.click(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(screen.queryByRole("dialog")).toBeNull();
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("starmap");
  });
  it.each([0, 120])("shows hangar capacity only when positive (%i)", async (hangarLimit) => {
    vi.spyOn(game, "projectMenu").mockReturnValue([{ id: "ship", label: "Build ship", enabled: true }]);
    vi.spyOn(game, "projectChoices").mockReturnValue([
      {
        id: "design:0",
        label: "Carrier",
        enabled: true,
        design: {
          bodyId: 0,
          speed: 3,
          range: 4,
          armor: 5,
          shields: 6,
          scanner: 7,
          colony: 0,
          descent: 0,
          hangarLimit,
          months: 2,
          costs: [],
        },
      },
    ]);
    render(<Economy />);
    const u = userEvent.setup();
    await u.click(nav("Construction"));
    await u.dblClick(screen.getByText("Build ship"));
    const preview = within(screen.getByRole("dialog", { name: "Carrier" }));
    expect(preview.getByText("Scanner")).toBeTruthy();
    expect(preview.queryByText("Hangar")?.nextElementSibling?.textContent).toBe(hangarLimit ? "120" : undefined);
  });
  it("Ukrainian", () => {
    useGame.setState({
      settings: { ...useGame.getState().settings, language: "uk" },
    });
    render(<Economy />);
    expect(screen.getByText("Виробництво")).toBeTruthy();
    expect(screen.getByText("Провізія")).toBeTruthy();
  });
  it("queue: first click selects (greyed), right click undoes, second click removes the order", async () => {
    vi.spyOn(game, "planetQueue").mockReturnValue([
      {
        index: 0,
        name: "Planetary Factory",
        monthsLeft: 23,
        lacking: false,
        missing: [],
        ship: false,
      },
      {
        index: 2,
        name: "Laboratory",
        monthsLeft: 30,
        lacking: false,
        missing: [],
        ship: false,
      },
    ] as never);
    const cancel = vi.spyOn(game, "cancelProject").mockReturnValue(undefined as never);
    render(<Economy />);
    const u = userEvent.setup();
    const row = screen.getByText("Planetary Factory 23mo.");
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("Planetary Factory"); // first item on top
    await u.click(row);
    expect(row.className).toContain("is-chosen");
    await u.pointer({ target: row, keys: "[MouseRight]" });
    expect(row.className).not.toContain("is-chosen");
    await u.click(row);
    await u.click(row);
    expect(cancel).toHaveBeenCalledWith(7, 0);
  });
  it("keeps the colony camera spacing and moves completed buildings down half a row", () => {
    vi.spyOn(game, "planetBuildings").mockReturnValue({
      buildings: [
        { kind: 10, label: "Academy", built: 1, queued: [] },
        { kind: 3, label: "Organics Mine", built: 1, queued: [] },
      ],
      shipOrders: [],
    });
    render(<Economy />);
    const academy = screen.getByRole("button", { name: "Academy" });
    expect(academy.querySelector("img")?.src).toContain("academy.png");
    expect(academy.style.gridRow).toBe("225 / span 84");
    expect(academy.style.gridColumn).toBe("402 / span 119");
    const organic = screen.getByRole("button", { name: "Organics Mine" });
    expect(organic.style.gridColumn).toBe("192 / span 136");
    expect(organic.style.gridRow).toBe("233 / span 123");
  });
  it("a building sprite opens its window with the engine's rows; Information shows the text, Destroy runs the action", async () => {
    vi.spyOn(game, "planetBuildings").mockReturnValue({
      buildings: [{ kind: 8, label: "Planetary Factory", built: 2, queued: [] }],
      shipOrders: [],
    } as never);
    const menu = vi.spyOn(game, "buildingMenu").mockReturnValue([
      { id: "info", label: "Information", enabled: true },
      { id: "destroyOne", label: "Destroy one", enabled: true },
      { id: "destroyAll", label: "Destroy all", enabled: false },
    ]);
    vi.spyOn(game, "buildingInfo").mockReturnValue({
      title: "PLANETARY FACTORIES",
      text: "Factories for building",
    });
    const act2 = vi.spyOn(game, "buildingAction").mockReturnValue(undefined as never);
    render(<Economy />);
    const u = userEvent.setup();
    screen.getByRole("button", { name: "Planetary Factory" }).focus();
    await u.keyboard("{Enter}");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Information", "Destroy one"]);
    await u.click(screen.getByText("Information"));
    const info = screen.getByRole("dialog", { name: "PLANETARY FACTORIES" });
    expect(within(info).getByText("Factories for building")).toBeTruthy();
    const spin = info.querySelector<HTMLElement>(".shipprev__spin--strip");
    expect(spin?.style.backgroundImage).toContain("/ui/economy/buildings/factory_spin.png");
    await u.click(screen.getByText("Destroy one"));
    expect(act2).toHaveBeenCalledWith(7, 8, "destroyOne");
    expect(menu).toHaveBeenCalled();
  });
  it("no sprite for a building that is only queued", () => {
    vi.spyOn(game, "planetBuildings").mockReturnValue({
      buildings: [
        {
          kind: 6,
          label: "Laboratory",
          built: 0,
          queued: [{ monthsLeft: 3 }],
        },
      ],
      shipOrders: [],
    } as never);
    render(<Economy />);
    expect(screen.queryByRole("button", { name: "Laboratory" })).toBeNull();
  });
});
