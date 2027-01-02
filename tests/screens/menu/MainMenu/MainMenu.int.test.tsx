import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MainMenu, menuScale } from "../../../../src/screens/menu/MainMenu/MainMenu";
import { loadSlotRecord, saveSlot, deleteSlot } from "../../../../src/app/state/persist";
import { game, useGame, refreshSlots } from "../../../../src/app/state/store";
import { host } from "../../../../src/host/host";

// The rows the dev server returns for game/SCENARIO (shape: file, ru, en, races).
const ALL = ["SHARA", "ERIAN", "GAVAK", "MAGEL", "HUMAN", "VAGAL"];
const SCENARIOS = [
  { file: "Split2.SCN", ru: "Дизъюнкция", en: "Split 2", races: ALL },
  {
    file: "TheKingOnAHill.SCN",
    ru: "Король на холме",
    en: "The King On a Hill",
    races: ["HUMAN"],
  },
  {
    file: "Tryptophan.SCN",
    ru: "Триптофан",
    en: "Tryptophan",
    races: ["HUMAN", "VAGAL"],
  },
];
const RACE_ART = {
  HUMAN: "/ui/common/races/HUMAN.jpg",
  VAGAL: "/ui/common/races/VAGAL.jpg",
  SHARA: "/ui/common/races/SHARA.jpg",
  MAGEL: "/ui/common/races/MAGEL.png",
  ERIAN: "/ui/common/races/ERIAN.jpg",
  GAVAK: "/ui/common/races/GAVAK.jpg",
} as const;
const RACE_LABEL = {
  HUMAN: "Humans",
  VAGAL: "Vagals",
  SHARA: "Sharatars",
  MAGEL: "Magellans",
  ERIAN: "Erians",
  GAVAK: "Gavaks",
};

const art = (src: string) => document.querySelector(`img[src="${src}"]`) as HTMLImageElement;
const raceButton = (r: keyof typeof RACE_ART) => art(RACE_ART[r]).closest(".button") as HTMLElement;
const textButton = (t: string) => screen.getByText(t).closest(".button") as HTMLElement;
const slotButton = (n: number) => art(`/ui/menu/slots/${n}.jpg`).closest(".button") as HTMLElement;
const isInert = (el: HTMLElement) => el.classList.contains("is-disabled");

const setup = () => {
  const user = userEvent.setup();
  render(<MainMenu />);
  return user;
};
const withScenarios = () => useGame.setState({ scenarios: SCENARIOS });

beforeEach(() => {
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({ screen: "menu", settingsOpen: false });
});

describe("MainMenu races", () => {
  it("with no scenario picked all six race buttons are inert: no hover label, no press", async () => {
    withScenarios();
    const user = setup();
    for (const r of Object.keys(RACE_ART) as (keyof typeof RACE_ART)[]) {
      expect(isInert(raceButton(r))).toBe(true);
      await user.hover(raceButton(r));
      expect(screen.queryByText(RACE_LABEL[r])).toBeNull();
    }
    // pressing a race does nothing: starting is still impossible and the choice stays on the default
    await user.click(raceButton("VAGAL"));
    expect(art(RACE_ART.VAGAL)).toHaveClass("is-inert");
  });

  it("picking TheKingOnAHill.SCN makes only Humans playable and Humans stay selected", async () => {
    withScenarios();
    const spy = vi.spyOn(game, "newGame");
    const user = setup();
    await user.click(screen.getByText("The King On a Hill"));
    for (const r of Object.keys(RACE_ART) as (keyof typeof RACE_ART)[]) {
      expect(isInert(raceButton(r))).toBe(r !== "HUMAN");
    }
    expect(art(RACE_ART.HUMAN)).toHaveClass("is-active"); // selected
    await user.hover(raceButton("HUMAN"));
    expect(screen.getByText("Humans")).toBeInTheDocument();
    await user.click(raceButton("VAGAL")); // inert: ignored
    await user.click(textButton("New game"));
    await user.click(slotButton(2)); // New game asks for the slot the game occupies
    expect(spy).toHaveBeenCalledWith({
      scenario: "TheKingOnAHill.SCN",
      race: "HUMAN",
      level: "NORM",
      slot: 2,
    });
  });

  it("a scenario with two races lets the player switch, and the pick goes to New game", async () => {
    withScenarios();
    const spy = vi.spyOn(game, "newGame");
    const user = setup();
    await user.click(screen.getByText("Tryptophan"));
    expect(isInert(raceButton("VAGAL"))).toBe(false);
    expect(isInert(raceButton("SHARA"))).toBe(true);
    await user.click(raceButton("VAGAL"));
    await user.click(textButton("New game"));
    await user.click(slotButton(2)); // New game asks for the slot the game occupies
    expect(spy).toHaveBeenCalledWith({
      scenario: "Tryptophan.SCN",
      race: "VAGAL",
      level: "NORM",
      slot: 2,
    });
  });

  it("switching to a scenario that excludes the selected race moves the choice to its first race", async () => {
    withScenarios();
    const spy = vi.spyOn(game, "newGame");
    const user = setup();
    await user.click(screen.getByText("Tryptophan"));
    await user.click(raceButton("VAGAL"));
    await user.click(screen.getByText("The King On a Hill"));
    await user.click(textButton("New game"));
    await user.click(slotButton(2)); // New game asks for the slot the game occupies
    expect(spy).toHaveBeenCalledWith({
      scenario: "TheKingOnAHill.SCN",
      race: "HUMAN",
      level: "NORM",
      slot: 2,
    });
  });
});

describe("MainMenu buttons", () => {
  it("New game is disabled until a scenario is picked, and un-picking disables it again", async () => {
    withScenarios();
    const spy = vi.spyOn(game, "newGame");
    const user = setup();
    expect(isInert(textButton("Select scenario for new game"))).toBe(true);
    await user.click(textButton("Select scenario for new game"));
    expect(spy).not.toHaveBeenCalled();
    expect(useGame.getState().screen).toBe("menu");

    await user.click(screen.getByText("Split 2"));
    expect(isInert(textButton("New game"))).toBe(false);
    await user.click(textButton("New game"));
    expect(spy).not.toHaveBeenCalled(); // the slot comes first
    expect(useGame.getState().slotsMode).toBe("new");
    expect(screen.getByText("Pick a save slot for the new game")).toBeInTheDocument();
    await user.click(slotButton(5));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({ slot: 5 });
    expect(useGame.getState().screen).toBe("starmap");

    useGame.setState({ screen: "menu", inGame: false }); // New game started a game: the menu would now offer Terminate game
    await user.click(screen.getByText("Split 2")); // second click un-picks
    expect(isInert(textButton("Select scenario for new game"))).toBe(true);
  });

  it("offers surrender separately from terminating the game", async () => {
    const surrender = vi.spyOn(host, "surrender").mockImplementation(() => {});
    const terminate = vi.spyOn(host, "terminate");
    useGame.setState({ inGame: true });
    const user = setup();
    await user.click(textButton("Surrender"));
    expect(surrender).toHaveBeenCalledOnce();
    expect(terminate).not.toHaveBeenCalled();
  });

  it("Save game and Terminate game exist only in a game; Terminate ends it and both disappear", async () => {
    const spy = vi
      .spyOn(game, "terminateGame")
      .mockImplementation(() => useGame.setState({ screen: "menu", inGame: false }));
    useGame.setState({ inGame: true });
    const user = setup();
    expect(isInert(textButton("Terminate game"))).toBe(false);
    expect(isInert(textButton("Save game"))).toBe(false);
    expect(screen.queryByText("New game")).toBeNull();
    expect(screen.queryByText("Select scenario for new game")).toBeNull();
    await user.click(textButton("Terminate game"));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(useGame.getState().screen).toBe("menu");
    expect(screen.queryByText("Terminate game")).toBeNull();
    expect(screen.queryByText("Surrender")).toBeNull();
    expect(screen.queryByText("Save game")).toBeNull();
    expect(isInert(textButton("Select scenario for new game"))).toBe(true); // nothing picked again
  });

  it("Continue is disabled with no save and enabled with a dated slot", async () => {
    const spy = vi.spyOn(game, "continueGame");
    vi.spyOn(host, "restore").mockResolvedValue(false);
    vi.spyOn(host, "loadFromSlot").mockResolvedValue(true);
    const user = setup();
    expect(isInert(textButton("Continue"))).toBe(true);
    await user.click(textButton("Continue"));
    expect(spy).not.toHaveBeenCalled();

    act(() =>
      useGame.setState((g) => ({
        slots: g.slots.map((s) => (s.n === 2 ? { ...s, date: "2026-12-02 20:11" } : s)),
      })),
    );
    expect(isInert(textButton("Continue"))).toBe(false);
    await user.click(textButton("Continue"));
    expect(spy).toHaveBeenCalled();
    await waitFor(() => expect(useGame.getState().screen).toBe("starmap")); // the map opens once the slot is loaded
  });

  it("Save game is not drawn at the title menu", () => {
    setup();
    expect(screen.queryByText("Save game")).toBeNull();
  });
});

describe("MainMenu save slots", () => {
  const dated = () =>
    useGame.setState((g) => ({
      slots: g.slots.map((s) => (s.n === 3 ? { ...s, date: "2026-12-03 10:00" } : s)),
    }));

  it("slots are inert until Load game, then only a dated slot loads and the screen switches to the star map", async () => {
    dated();
    vi.spyOn(host, "loadFromSlot").mockResolvedValue(true);
    const spy = vi.spyOn(game, "loadSlot");
    const user = setup();

    await user.click(slotButton(3)); // not armed yet
    expect(spy).not.toHaveBeenCalled();
    expect(useGame.getState().screen).toBe("menu");

    await user.click(textButton("Load game"));
    expect(useGame.getState().slotsMode).toBe("load");
    await user.click(slotButton(1)); // empty slot stays inert
    expect(spy).not.toHaveBeenCalled();

    await user.hover(slotButton(3));
    expect(screen.getByText("2026-12-03 10:00")).toBeInTheDocument();
    await user.click(slotButton(3));
    expect(spy).toHaveBeenCalledWith(3);
    await waitFor(() => expect(useGame.getState().screen).toBe("starmap"));
    expect(useGame.getState().slotsMode).toBe(null);
  });
});

describe("MainMenu language", () => {
  it("en / uk change the button copy", () => {
    render(<MainMenu />);
    const copy = () => ["Select scenario for new game", "Load game", "Continue"].map((k) => screen.queryByText(k));
    expect(copy().every(Boolean)).toBe(true);

    act(() => game.setSetting("language", "uk"));
    expect(screen.getByText("Оберіть сценарій для нової гри")).toBeInTheDocument();
    expect(screen.getByText("Завантажити гру")).toBeInTheDocument();
    expect(screen.queryByText("Select scenario for new game")).toBeNull();

    act(() => game.setSetting("language", "en"));
    expect(screen.getByText("Select scenario for new game")).toBeInTheDocument();
  });

  it("scenario names are English in every language, never Russian", () => {
    withScenarios();
    render(<MainMenu />);
    expect(screen.getByText("The King On a Hill")).toBeInTheDocument();
    expect(screen.queryByText("Король на холме")).toBeNull();
    act(() => game.setSetting("language", "uk"));
    expect(screen.getByText("The King On a Hill")).toBeInTheDocument();
    expect(screen.queryByText("Король на холме")).toBeNull();
  });

  it("race hover labels follow the language", async () => {
    withScenarios();
    const user = setup();
    await user.click(screen.getByText("Split 2"));
    act(() => game.setSetting("language", "uk"));
    await user.hover(raceButton("HUMAN"));
    expect(screen.getByText("Люди")).toBeInTheDocument();
  });
});

describe("menu picture scale", () => {
  it("is 1 at full size, follows the smaller of height and width, and hides the art when too small", () => {
    expect(menuScale(1920, 1200).k).toBe(1);
    expect(menuScale(1344, 840).k).toBeCloseTo(0.69, 2);
    expect(menuScale(1024, 600).k).toBeLessThan(0.6);
    expect(menuScale(1024, 700).races).toBe(true);
    expect(menuScale(1280, 720).k).toBeGreaterThan(menuScale(1024, 600).k);
    expect(menuScale(700, 900)).toMatchObject({ races: false, slots: true });
    expect(menuScale(500, 300)).toMatchObject({ races: false, slots: false });
  });
});

describe("menu in a game and slot modes", () => {
  const dated = () =>
    useGame.setState((g) => ({
      slots: g.slots.map((x) => (x.n === 3 ? { ...x, date: "2026-12-03 10:00" } : x)),
    }));
  const inRunning = () => {
    withScenarios();
    useGame.setState({
      inGame: true,
      running: { scenario: "Tryptophan.SCN", race: "VAGAL", level: "HARD" },
    });
  };
  it("shows the running game: its scenario, race and level are lit, nothing can be picked", async () => {
    inRunning();
    const user = setup();
    expect(screen.getByText("Tryptophan").className).toContain("is-picked");
    expect(screen.getByText("Split 2").className).not.toContain("is-picked");
    const photo = (r: keyof typeof RACE_ART) => art(RACE_ART[r]).className;
    expect(photo("VAGAL")).toContain("is-active");
    expect(photo("HUMAN")).toContain("is-inert");
    await user.click(screen.getByText("Split 2"));
    expect(screen.getByText("Tryptophan").className).toContain("is-picked");
    expect(screen.getByText("Terminate game")).toBeTruthy();
  });
  it("Save game: every slot is active with a label (date or Empty); a press saves and the slots go inert", async () => {
    dated();
    useGame.setState({ inGame: true });
    const spy = vi.spyOn(game, "pressSlot").mockImplementation(() => useGame.setState({ slotsMode: null }));
    const user = setup();
    expect(isInert(slotButton(1))).toBe(true);
    await user.click(textButton("Save game"));
    expect(useGame.getState().slotsMode).toBe("save");
    expect(isInert(slotButton(1))).toBe(false);
    expect(screen.getAllByText("Empty").length).toBe(7);
    expect(screen.getByText("2026-12-03 10:00")).toBeTruthy();
    await user.click(slotButton(1));
    expect(spy).toHaveBeenCalledWith(1);
    expect(isInert(slotButton(1))).toBe(true);
    expect(screen.queryByText("Empty")).toBeNull();
  });
  it("Load game allows restoring when every slot is empty", async () => {
    const user = setup();
    expect(isInert(textButton("Load game"))).toBe(false);
    await user.click(textButton("Load game"));
    expect(useGame.getState().slotsMode).toBe("load");
    await user.pointer({ target: art("/ui/menu/slots/8.jpg"), keys: "[MouseRight]" });
    expect(screen.getByText("Backup").hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Restore from backup").hasAttribute("disabled")).toBe(false);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useGame.getState().slotsMode).toBe("load");
  });
  it("Load game: only filled slots are active, labels on hover; Save / Load again or leaving cancels the mode", async () => {
    dated();
    useGame.setState({ inGame: true });
    const user = setup();
    await user.click(textButton("Load game"));
    expect(useGame.getState().slotsMode).toBe("load");
    expect(isInert(slotButton(3))).toBe(false);
    expect(isInert(slotButton(1))).toBe(true);
    expect(screen.queryByText("Empty")).toBeNull();
    expect(isInert(textButton("Load game"))).toBe(true);
    await user.click(textButton("Load game")); // inert: stays in load mode
    expect(useGame.getState().slotsMode).toBe("load");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(useGame.getState().slotsMode).toBe(null);
    await user.click(textButton("Load game"));
    cleanup();
    expect(useGame.getState().slotsMode).toBe(null);
  });
});

describe("slot mode exit", () => {
  it.each(["Load game", "Save game"])(
    "%s open: every other menu control is inert, only the slots stay active; Esc leaves",
    async (opener) => {
      useGame.setState((g) => ({
        slots: g.slots.map((x) => (x.n === 3 ? { ...x, date: "2026-12-03 10:00" } : x)),
      }));
      withScenarios();
      useGame.setState({
        inGame: true,
        running: { scenario: "Tryptophan.SCN", race: "VAGAL", level: "HARD" },
      });
      const user = setup();
      await user.click(textButton(opener));
      const other = opener === "Load game" ? "Save game" : "Load game";
      for (const b of ["Terminate game", "Surrender", "Continue", "Settings", other, opener]) {
        expect(isInert(textButton(b)), b).toBe(true);
      }
      expect(isInert(textButton(opener))).toBe(true);
      expect(isInert(slotButton(3))).toBe(false);
      await user.click(textButton(opener));
      expect(useGame.getState().slotsMode).not.toBe(null);
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(useGame.getState().slotsMode).toBe(null);
      expect(isInert(textButton("Settings"))).toBe(false);
      expect(screen.queryByText("Exit")).toBeNull(); // the menu has no Exit button
    },
  );
  it("Escape leaves load mode", async () => {
    const { unmount } = render(<MainMenu />);
    act(() => game.loadGame());
    expect(useGame.getState().slotsMode).toBe("load");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(useGame.getState().slotsMode).toBeNull();
    unmount();
  });
});

it("downloads the complete slot, deletes after confirmation and restores the original record", async () => {
  await saveSlot(
    8,
    { scenarioFile: "Split2.SCN", engine: { version: 1, scenario: "YWJj", seed: 1, revision: 0 } },
    undefined,
    { slot: 8 },
  );
  const original = await loadSlotRecord(8);
  await refreshSlots();
  const user = setup();
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const blob = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  vi.stubGlobal("confirm", confirm);
  const open = () => user.pointer({ target: art("/ui/menu/slots/8.jpg"), keys: "[MouseRight]" });
  await user.click(textButton("Load game"));
  await open();
  await user.click(screen.getByText("Backup"));
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  expect((download.mock.instances[0] as HTMLAnchorElement).download).toBe("slot8.json");
  const json = await (blob.mock.calls[0][0] as Blob).text();
  expect(JSON.parse(json)).toEqual(original);
  await open();
  await user.click(screen.getByText("Backup & Delete"));
  await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
  expect(await loadSlotRecord(8)).toEqual(original);
  await open();
  await user.click(screen.getByText("Backup & Delete"));
  await waitFor(() => expect(isInert(slotButton(8))).toBe(true));
  expect(await loadSlotRecord(8)).toBeNull();
  const picker = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  await open();
  await user.click(screen.getByText("Restore from backup"));
  await user.upload(
    picker.mock.instances[0] as HTMLInputElement,
    new File([json], "slot8.json", { type: "application/json" }),
  );
  await waitFor(() => expect(isInert(slotButton(8))).toBe(false));
  expect(await loadSlotRecord(8)).toEqual(original);
  confirm.mockReturnValueOnce(false);
  await open();
  await user.click(screen.getByText("Restore from backup"));
  const replacement = JSON.stringify({ ...original, date: "2026-01-01 12:00" });
  await user.upload(
    picker.mock.instances[1] as HTMLInputElement,
    new File([replacement], "slot8.json", { type: "application/json" }),
  );
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(3));
  expect(await loadSlotRecord(8)).toEqual(original);
  vi.unstubAllGlobals();
  await deleteSlot(8);
});

it("restores menu choices and custom difficulty when scenarios arrive after reload", async () => {
  history.replaceState(null, "", "/?other=keep#section");
  withScenarios();
  const preview = vi.spyOn(game, "previewAiSetup").mockImplementation(() => new Promise(() => {}));
  const user = setup();
  await user.click(screen.getByText("Split 2"));
  await user.click(raceButton("VAGAL"));
  await user.pointer({
    target: document.querySelector('img[src*="levels/HARD"]')!,
    keys: "[MouseRight]",
  });
  expect(screen.queryByRole("dialog", { name: "Custom difficulty" })).toBeNull();
  await user.click(screen.getByRole("menuitem", { name: "Custom difficulty" }));
  expect(screen.queryByRole("menu")).toBeNull();
  expect(Object.fromEntries(new URLSearchParams(location.search))).toEqual({
    other: "keep",
    scenario: "Split2",
    race: "VAGAL",
    difficulty: "HARD",
    custom: "1",
  });
  expect(location.hash).toBe("#section");
  cleanup();
  useGame.setState({ scenarios: [] });
  preview.mockClear();
  setup();
  act(withScenarios);
  expect(screen.getByRole("dialog", { name: "Custom difficulty" })).toBeInTheDocument();
  expect(preview).toHaveBeenCalledWith({ scenario: "Split2.SCN", race: "VAGAL", level: "HARD" });
  await user.keyboard("{Escape}");
  expect(new URLSearchParams(location.search).has("custom")).toBe(false);
  await user.click(screen.getByText("The King On a Hill"));
  expect(new URLSearchParams(location.search).get("race")).toBe("HUMAN");
  await user.click(screen.getByText("The King On a Hill"));
  expect(location.search).toBe("?other=keep");
});
