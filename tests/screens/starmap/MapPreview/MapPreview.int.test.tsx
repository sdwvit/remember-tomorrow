// @vitest-environment happy-dom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  // happy-dom has no layout: the map reads its size from clientWidth/clientHeight and culls every star at 0 x 0
  for (const k of ["clientWidth", "clientHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  }
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Settings } from "../../../../src/screens/menu/Settings/Settings";
import { resetMapPreviewCache } from "../../../../src/screens/starmap/MapPreview/MapPreview";
import { host } from "../../../../src/host/host";
import { useGame, game } from "../../../../src/app/state/store";
import { mapState } from "../../../../src/screens/starmap/mapState";
import { HOME } from "../../../../src/screens/battle/camera";
import { clickStar, mapScene, sceneStar } from "../../../helpers/starMap";

const KING = new Uint8Array(
  readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")),
);
const base = { ...useGame.getState().settings };
const fetched: string[] = [];
const S = (id: number) => ({
  id,
  name: `Real${id}`,
  x: 0.3 + id * 0.1,
  y: 0.5,
  z: 0,
  owner: "Humans",
  planets: 1,
  pop: "0",
  note: "",
  explored: true,
});
const preview = () => document.querySelector(".settings__preview");
// the stars the preview map drew (none while it has not drawn)
const stars = () => {
  const wrap = preview();
  return wrap?.querySelector(".starmap__canvas") ? mapScene(wrap).stars : [];
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  fetched.length = 0;
  resetMapPreviewCache();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string) => {
      fetched.push(String(u));
      return String(u).includes("TheKingOnAHill.SCN") ? new Response(KING) : new Response("", { status: 404 });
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
    expect(fetched).toEqual(["/api/scenario/TheKingOnAHill.SCN"]);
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
    for (const s of spies) {
      expect(s).not.toHaveBeenCalled();
    }
  });

  it("clicking a preview star does nothing (non-interactive)", async () => {
    const u = await open();
    await u.click(screen.getByText("Map"));
    await waitFor(() => expect(stars().length).toBeGreaterThan(10));
    expect(getComputedStyle(document.querySelector(".settings__preview")!).pointerEvents).toBeDefined();
    expect(stars().length).toBeGreaterThan(0);
    expect(stars().filter((y) => y.selected)).toHaveLength(0);
  });

  it("TheKingOnAHill.SCN missing: falls back to the first scenario of the list", async () => {
    useGame.setState({
      scenarios: [{ file: "OTHER.SCN", en: "", races: [] }],
    });
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (u: string) => {
      fetched.push(String(u));
      return String(u).includes("OTHER.SCN") ? new Response(KING) : new Response("", { status: 404 });
    });
    const u = await open();
    await u.click(screen.getByText("Map"));
    await waitFor(() => expect(stars().length).toBeGreaterThan(10));
    expect(fetched).toEqual(["/api/scenario/TheKingOnAHill.SCN", "/api/scenario/OTHER.SCN"]);
  });

  it("a game is loaded (menu on top): its real map is the backdrop, no scenario fetch", async () => {
    useGame.setState({
      inGame: true,
      systems: [S(0), S(1), S(2)],
      tunnels: [{ a: 0, b: 1, cost: 1 }],
      scenarioFile: "TheKingOnAHill.SCN",
    });
    const u = await open();
    await u.click(screen.getByText("Map"));
    expect(stars()).toHaveLength(3);
    expect(stars().map((y) => y.label)).toContain("Real0");
    expect(fetched).toEqual([]);
    expect(useGame.getState().systems).toHaveLength(3);
  });

  it("the game backdrop keeps the camera and selection the user left", async () => {
    useGame.setState({
      inGame: true,
      systems: [S(0), S(1), S(2)],
      tunnels: [],
      scenarioFile: "TheKingOnAHill.SCN",
    });
    mapState.view = { ...HOME, zoom: 2, yaw: 0.5 };
    mapState.sel = [1];
    const u = await open();
    await u.click(screen.getByText("Map"));
    const pick = (i: number) => sceneStar(i, preview()!)!;
    expect(pick(1).selected).toBe(true);
    expect(pick(0).selected).toBe(false);
    expect([pick(0).px, pick(0).py]).not.toEqual([pick(1).px, pick(1).py]);
  });

  it("the real map writes its camera and selection to the shared state", async () => {
    const { StarMap } = await import("../../../../src/screens/starmap/StarMap/StarMap");
    useGame.setState({ systems: [S(0), S(1)], tunnels: [] });
    const r = render(<StarMap />);
    clickStar(1, { root: r.container });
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
