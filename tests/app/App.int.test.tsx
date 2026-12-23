// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

// store.ts fetches at import time, before any beforeEach runs
vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
});
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Screen } from "../../src/components/Screen/Screen";
import { useGame } from "../../src/app/state/store";
import { host } from "../../src/host/host";

const scenarios = [
  {
    file: "TheKingOnAHill.SCN",
    ru: "Король на холме",
    en: "The King On a Hill",
    races: ["HUMAN"],
  },
  {
    file: "Split2.SCN",
    ru: "Дизъюнкция",
    en: "Split 2",
    races: ["SHARA", "HUMAN"],
  },
];
const slots = (dated: number[]) =>
  Array.from({ length: 8 }, (_, i) => ({
    n: i + 1,
    date: dated.includes(i + 1) ? "2026-01-01 10:00" : null,
  }));

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "menu",
    inGame: false,
    slotsMode: null,
    settingsOpen: false,
    scenarios,
    slots: slots([]),
  });
});

describe("screen switch", () => {
  it("starts on the menu", () => {
    render(<Screen />);
    expect(screen.getByText("Scenarios")).toBeInTheDocument();
    expect(screen.queryByText("Star map")).toBeNull();
  });

  it("New game does nothing until a scenario is picked, then opens the star map", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    await u.click(screen.getByText("Select scenario for new game"));
    expect(useGame.getState().screen).toBe("menu");
    await u.click(screen.getByText("The King On a Hill"));
    await u.click(screen.getByText("New game"));
    expect(useGame.getState().screen).toBe("menu"); // first the save slot the game occupies
    await u.click(document.querySelector('img[src$="/ui/menu/slots/1.jpg"]')!.closest(".button") as HTMLElement);
    expect(useGame.getState()).toMatchObject({
      screen: "starmap",
      inGame: true,
    });
    await waitFor(() => expect(screen.getByText("Menu")).toBeInTheDocument());
    expect(screen.queryByText("Scenarios")).toBeNull();
  });

  it("clicking the picked scenario again deselects it", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    await u.click(screen.getByText("Split 2"));
    await u.click(screen.getByText("Split 2"));
    await u.click(screen.getByText("Select scenario for new game"));
    expect(useGame.getState().screen).toBe("menu");
  });

  it("Esc on the star map returns to the menu", async () => {
    const u = userEvent.setup();
    useGame.setState({ screen: "starmap", inGame: true });
    render(<Screen />);
    await screen.findByText("Menu");
    await u.keyboard("{Escape}");
    expect(useGame.getState().screen).toBe("menu");
    expect(await screen.findByText("Scenarios")).toBeInTheDocument();
  });

  it("the Menu button on the star map returns to the menu", async () => {
    useGame.setState({ screen: "starmap", inGame: true });
    render(<Screen />);
    await userEvent.setup().click(await screen.findByText("Menu"));
    expect(useGame.getState().screen).toBe("menu");
  });

  it("Continue is inert without saves", async () => {
    render(<Screen />);
    await userEvent.setup().click(screen.getByText("Continue"));
    expect(useGame.getState().screen).toBe("menu");
  });

  it("Continue with no autosave loads the newest slot and opens the star map", async () => {
    vi.spyOn(host, "restore").mockResolvedValue(false);
    const load = vi.spyOn(host, "loadFromSlot").mockResolvedValue(true);
    useGame.setState({ slots: slots([3]) });
    render(<Screen />);
    await userEvent.setup().click(screen.getByText("Continue"));
    await vi.waitFor(() => expect(useGame.getState()).toMatchObject({ screen: "starmap", inGame: true }));
    expect(load).toHaveBeenCalledWith(3);
  });

  it("Continue stays on the menu when nothing can be loaded", async () => {
    vi.spyOn(host, "restore").mockResolvedValue(false);
    vi.spyOn(host, "loadFromSlot").mockResolvedValue(false);
    useGame.setState({ slots: slots([3]) });
    render(<Screen />);
    await userEvent.setup().click(screen.getByText("Continue"));
    await new Promise((r) => setTimeout(r, 20));
    expect(useGame.getState().screen).toBe("menu");
  });

  it("Load game activates slots; picking a dated slot opens the star map", async () => {
    const u = userEvent.setup();
    vi.spyOn(host, "loadFromSlot").mockResolvedValue(true);
    useGame.setState({ slots: slots([2]) });
    const { container } = render(<Screen />);
    const img = (n: number) => container.querySelector(`img[src="/ui/menu/slots/${n}.jpg"]`)!;
    await u.click(img(2)); // inert before Load game
    expect(useGame.getState().screen).toBe("menu");
    await u.click(screen.getByText("Load game"));
    await u.click(img(1)); // empty slot stays inert
    expect(useGame.getState().screen).toBe("menu");
    await u.click(img(2));
    await waitFor(() =>
      expect(useGame.getState()).toMatchObject({
        screen: "starmap",
        inGame: true,
        slotsMode: null,
      }),
    );
  });

  it("Save game is not drawn before a game, works after", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    expect(screen.queryByText("Save game")).toBeNull();
    act(() => useGame.setState({ inGame: true }));
    await u.click(screen.getByText("Save game"));
    expect(useGame.getState().slotsMode).toBe("save");
  });

  it("Settings button opens the dialog on the menu", async () => {
    render(<Screen />);
    await userEvent.setup().click(screen.getByText("Settings"));
    expect(useGame.getState().settingsOpen).toBe(true);
  });
});
