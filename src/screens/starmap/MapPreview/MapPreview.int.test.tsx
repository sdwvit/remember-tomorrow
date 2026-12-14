// @vitest-environment happy-dom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Settings } from "../../menu/Settings/Settings";
import { resetMapPreviewCache } from "./MapPreview";
import { host } from "../../../host/host";
import { useGame, game } from "../../../app/store";
import { mapState } from "../mapState";
import { HOME } from "../../battle/camera";

const KING = new Uint8Array(
  readFileSync(resolve(__dirname, "../../../../../game/SCENARIO/KING.SCN")),
);
const base = { ...useGame.getState().settings };
const fetched: string[] = [];
const S = (id: number) => ({
  id,
  name: `Real${id}`,
  x: 0.3 + id * 0.1,
  y: 0.5,
  z: 0,
  owner: "Чуловеки",
  planets: 1,
  pop: "0",
  note: "",
  explored: true,
});
const stars = () =>
  document.querySelectorAll(".settings__preview .starmap__system");

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  fetched.length = 0;
  resetMapPreviewCache();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string) => {
      fetched.push(String(u));
      return String(u).includes("KING.SCN")
        ? new Response(KING)
        : new Response("", { status: 404 });
    }),
  );
  useGame.setState({
    settings: { ...base },
    settingsOpen: false,
    screen: "menu",
    inGame: false,
    systems: [],
    tunnels: [],
    scenarios: [],
  });
});
afterEach(() => vi.unstubAllGlobals());

const open = async () => {
  const u = userEvent.setup();
  render(<Settings />);
  act(() => game.options());
  return u;
};

describe("Settings: map preview behind the dialog", () => {
  it("no game: the Map category shows the sample scenario; other categories and Close remove it", async () => {
    const u = await open();
    expect(document.querySelector(".settings__preview")).toBeNull(); // Display tab
    await u.click(screen.getByText("Map"));
    await waitFor(() => expect(stars().length).toBeGreaterThan(10));
    expect(fetched).toEqual(["/api/scenario/KING.SCN"]);
    const wrap = document.querySelector(".settings__preview")!;
    expect(wrap.hasAttribute("inert")).toBe(true);
    await u.click(screen.getByText("Gameplay"));
    expect(document.querySelector(".settings__preview")).toBeNull();
    await u.click(screen.getByText("Map"));
    await waitFor(() => expect(stars().length).toBeGreaterThan(10));
    await u.click(screen.getByText("Close"));
    expect(document.querySelector(".settings__preview")).toBeNull();
  });

  it("the preview touches no host, screen, game flag or save: only the settings change", async () => {
    const spies = [vi.spyOn(host, "newGame"), vi.spyOn(host, "dispatch")];
    const u = await open();
    await u.click(screen.getByText("Map"));
    await waitFor(() => expect(stars().length).toBeGreaterThan(10));
    await u.click(screen.getByText("High"));
    await u.keyboard("{Escape}"); // closes the dialog, must not leave the screen (the preview has no key handler)
    const g = useGame.getState();
    expect(g.screen).toBe("menu");
    expect(g.inGame).toBe(false);
    expect(g.systems).toEqual([]);
    expect(g.settings.mapContrast).toBe(2);
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });

  it("clicking a preview star does nothing (non-interactive)", async () => {
    const u = await open();
    await u.click(screen.getByText("Map"));
    await waitFor(() => expect(stars().length).toBeGreaterThan(10));
    expect(
      getComputedStyle(document.querySelector(".settings__preview")!)
        .pointerEvents,
    ).toBeDefined();
    expect(
      document.querySelector(".settings__preview [data-sys]"),
    ).not.toBeNull();
    expect(
      document.querySelectorAll(
        ".settings__preview .starmap__system--selected",
      ),
    ).toHaveLength(0);
  });

  it("KING.SCN missing: falls back to the first scenario of the list", async () => {
    useGame.setState({
      scenarios: [{ file: "OTHER.SCN", ru: "", en: "", races: [] }],
    });
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      async (u: string) => {
        fetched.push(String(u));
        return String(u).includes("OTHER.SCN")
          ? new Response(KING)
          : new Response("", { status: 404 });
      },
    );
    const u = await open();
    await u.click(screen.getByText("Map"));
    await waitFor(() => expect(stars().length).toBeGreaterThan(10));
    expect(fetched).toEqual([
      "/api/scenario/KING.SCN",
      "/api/scenario/OTHER.SCN",
    ]);
  });

  it("a game is loaded (menu on top): its real map is the backdrop, no scenario fetch", async () => {
    useGame.setState({
      inGame: true,
      systems: [S(0), S(1), S(2)],
      tunnels: [{ a: 0, b: 1, cost: 1 }],
      scenarioFile: "KING.SCN",
    });
    const u = await open();
    await u.click(screen.getByText("Map"));
    expect(stars()).toHaveLength(3);
    expect(document.querySelector(".settings__preview")!.textContent).toContain(
      "Real0",
    );
    expect(fetched).toEqual([]);
    expect(useGame.getState().systems).toHaveLength(3);
  });

  it("the game backdrop keeps the camera and selection the user left", async () => {
    useGame.setState({
      inGame: true,
      systems: [S(0), S(1), S(2)],
      tunnels: [],
      scenarioFile: "KING.SCN",
    });
    mapState.view = { ...HOME, zoom: 2, yaw: 0.5 };
    mapState.sel = [1];
    const u = await open();
    await u.click(screen.getByText("Map"));
    const pick = (i: number) =>
      document.querySelector<HTMLElement>(
        `.settings__preview [data-sys="${i}"]`,
      )!;
    expect(pick(1).className).toMatch(/selected/);
    expect(pick(0).className).not.toMatch(/selected/);
    expect(pick(0).getAttribute("style")).not.toBe(
      pick(1).getAttribute("style"),
    );
  });

  it("the real map writes its camera and selection to the shared state", async () => {
    const { StarMap } = await import("../StarMap/StarMap");
    useGame.setState({ systems: [S(0), S(1)], tunnels: [] });
    const r = render(<StarMap />);
    await userEvent
      .setup()
      .click(r.container.querySelector<HTMLElement>('[data-sys="1"]')!);
    expect(mapState.sel).toEqual([1]);
    r.unmount();
  });

  it("on the real star map there is no preview (it is already behind the dialog)", async () => {
    useGame.setState({ screen: "starmap", inGame: true, systems: [S(0)] });
    const u = await open();
    await u.click(screen.getByText("Map"));
    expect(document.querySelector(".settings__preview")).toBeNull();
    expect(fetched).toEqual([]);
  });
});
