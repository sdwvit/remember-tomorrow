// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async (u: string) =>
    new Response(String(u).includes("win.en") ? "You rule the galaxy." : "")) as typeof fetch;
  for (const k of ["clientWidth", "clientHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  }
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }

    disconnect() {}
  } as never;
});
import { AgCharts } from "ag-charts-community";
vi.mock("../../../../src/screens/menu/GameOver/raceMarker", () => ({
  raceMarker: async (race: { code: string }) => race.code,
}));
vi.mock("../../../../src/audio", async (orig) => ({
  ...(await orig<typeof import("../../../../src/audio")>()),
  setGameOverMusic: vi.fn(),
}));
import { render, screen, fireEvent, act } from "@testing-library/react";
import { Screen } from "../../../../src/components/Screen/Screen";
import { useGame } from "../../../../src/app/state/store";
import { host } from "../../../../src/host/host";
import { setGameOverMusic } from "../../../../src/audio";

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (async (u: string) => new Response(String(u).includes("win.en") ? "You rule the galaxy." : "")) as never,
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "starmap",
    inGame: true,
    gameOver: null,
    victory: undefined,
    victorySummary: undefined,
    settings: { ...useGame.getState().settings, language: "en" },
  });
});

describe("game-over screen", () => {
  it.each(["technology", "conquest", "surrender"] as const)("shows the %s recap with each rival in one group", async (condition) => {
    const updateDelta = vi.fn();
    vi.spyOn(AgCharts, "create")
      .mockClear()
      .mockReturnValue({ updateDelta, destroy: vi.fn() } as never);
    useGame.setState({
      gameOver: condition === "surrender" ? "failure" : "victory",
      victory: condition === "surrender" ? undefined : { winner: 0, condition },
      victorySummary: {
        startTurn: 28000,
        elapsedTurns: 300,
        history: [
          { samples: [] },
          {
            end: "Merged",
            unlocks: [[28000, ["DREDNOUGHT"]]],
            samples: [
              [28000, 100, 10, 42],
              [28300, 200, 20, 85],
            ],
          },
        ],
        totalTechnologies: 60,
        colonies: 3,
        population: 123456789,
        ships: 0,
        technologies: 42,
        merged: [{ race: 1, into: 0 }],
        eliminated: [2],
        survivors: condition === "conquest" ? [] : [{ race: 3, band: "friendly" }],
      },
    });
    render(<Screen />);
    if (condition === "surrender") expect(screen.getByText("Defeat")).toBeTruthy();
    expect(screen.getByText("Years elapsed").nextElementSibling?.textContent).toBe("2.5");
    expect(screen.getByText("Technologies").nextElementSibling?.textContent).toBe("70% 42/60");
    fireEvent.click(screen.getByRole("button", { name: "Fleet power" }));
    expect(screen.getByRole("button", { name: "Fleet power" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Score" }));

    await vi.waitFor(() =>
      expect(AgCharts.create).toHaveBeenCalledWith(
        expect.objectContaining({
          axes: {
            x: expect.objectContaining({ gridLine: { enabled: false }, line: { enabled: true } }),
            y: expect.objectContaining({ gridLine: { enabled: false }, line: { enabled: true } }),
          },
          series: [
            expect.objectContaining({
              marker: expect.objectContaining({
                fill: expect.objectContaining({ type: "image", url: "ERIAN" }),
              }),
              interpolation: { type: "smooth" },
              data: [
                expect.objectContaining({ value: 42, technologies: ["DREDNOUGHT"] }),
                expect.objectContaining({ value: 85 }),
              ],
            }),
          ],
        }),
      ),
    );
    const options = vi.mocked(AgCharts.create).mock.calls.at(-1)![0] as unknown as {
      series: { label: { formatter: (params: { datum: { last: boolean } }) => string } }[];
    };
    const { formatter } = options.series[0].label;
    expect(formatter({ datum: { last: true } })).toBe("→ Sharatars");
    expect(formatter({ datum: { last: false } })).toBe("");
    const chart = document.querySelector(".gameover__chart")!;
    expect(chart.nextElementSibling).toBeNull();
    expect(
      fireEvent(chart, Object.assign(new MouseEvent("wheel", { clientX: 600, cancelable: true }), { deltaY: -100 })),
    ).toBe(false);
    await new Promise(requestAnimationFrame);
    expect(updateDelta).toHaveBeenLastCalledWith({ axes: { x: { type: "number", min: 100, max: 250 } } });
    fireEvent.mouseDown(chart, { button: 0, clientX: 600 });
    fireEvent.mouseMove(window, { buttons: 1, clientX: 450 });
    await new Promise(requestAnimationFrame);
    expect(updateDelta).toHaveBeenLastCalledWith({ axes: { x: { type: "number", min: 125, max: 275 } } });
    fireEvent.mouseMove(window, { buttons: 1, clientX: 0 });
    await new Promise(requestAnimationFrame);
    expect(updateDelta).toHaveBeenLastCalledWith({ axes: { x: { type: "number", min: 150, max: 300 } } });
    fireEvent.mouseMove(window, { buttons: 1, clientX: 1300 });
    await new Promise(requestAnimationFrame);
    expect(updateDelta).toHaveBeenLastCalledWith({ axes: { x: { type: "number", min: 0, max: 150 } } });
    fireEvent.mouseUp(window);
    fireEvent(chart, Object.assign(new MouseEvent("wheel", { clientX: 600 }), { deltaY: 100 }));
    await new Promise(requestAnimationFrame);
    expect(updateDelta).toHaveBeenLastCalledWith({ axes: { x: { type: "number", min: 0, max: 300 } } });
    if (condition !== "technology") {
      fireEvent.click(screen.getByRole("button", { name: "Epilogue" }));
    }
    expect(screen.getByText("Population", { selector: "dt" }).nextElementSibling?.textContent).toBe("123,456,789");
    expect(screen.getByText("Ships").nextElementSibling?.textContent).toBe("0");
    expect(screen.queryByText(/^Merged|^Eliminated/)).toBeNull();
    if (condition === "conquest") {
      expect(document.querySelector(".gameover__rivals")).toBeNull();
    } else {
      expect(screen.getByText("Surviving rivals (1)").nextElementSibling?.textContent).toBe("Gavakens — Friendly");
    }
    expect(!!screen.queryByText(/final battle/i)).toBe(condition === "conquest");
    act(() => useGame.setState({ settings: { ...useGame.getState().settings, language: "uk" } }));
    expect(screen.getByText("Минуло років")).toBeTruthy();
    if (condition === "technology") expect(screen.getByText(/— Дружні/)).toBeTruthy();
  });
  it("names the empire that opened the Gate", () => {
    useGame.setState({ gameOver: "failure", victory: { winner: 0, condition: "technology" } });
    render(<Screen />);
    expect(screen.getByText("Sharatars — Technology victory")).toBeTruthy();
  });
  it("is absent while the game runs", () => {
    render(<Screen />);
    expect(document.querySelector(".gameover")).toBeNull();
  });
  it("victory: COL4NEW backdrop, story text, victory music; a click terminates the game and opens the menu", async () => {
    const terminate = vi.spyOn(host, "terminate").mockResolvedValue(undefined as never);
    useGame.setState({ gameOver: "victory" });
    render(<Screen />);
    expect(screen.getByRole("dialog").style.backgroundImage).toContain("/ui/menu/gameover/COL4NEW.jpg");
    expect(screen.getByText(/final battle/i)).toBeTruthy();
    expect(setGameOverMusic).toHaveBeenCalledWith("victory");
    await act(async () => {
      fireEvent.click(document.querySelector(".gameover")!);
    });
    expect(terminate).toHaveBeenCalled();
    expect(useGame.getState().screen).toBe("menu");
    expect(useGame.getState().gameOver).toBeNull();
    expect(document.querySelector(".gameover")).toBeNull();
    expect(setGameOverMusic).toHaveBeenLastCalledWith(null); // the click ends the game over music
  });
  it("failure: PERNEW backdrop", () => {
    useGame.setState({ gameOver: "failure" });
    render(<Screen />);
    expect(screen.getByRole("dialog").style.backgroundImage).toContain("/ui/menu/gameover/PERNEW.jpg");
    expect(setGameOverMusic).toHaveBeenCalledWith("failure");
  });
});
