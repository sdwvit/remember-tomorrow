// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

// store.ts fetches at import time, before any beforeEach runs
vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
});
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Settings } from "./Settings";
import { stubBattle } from "../../../test/stubBattle";
import { useGame, game } from "../../../app/store";
import { host } from "../../../host/host";
import { loadSettings, saveSettings } from "../../../app/persist";

const defaults = () => useGame.getState().settings;
const base = { ...defaults() };
const open = () => render(<Settings />) && game.options();

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({ settings: { ...base }, settingsOpen: false });
});

describe("Settings dialog", () => {
  it("renders nothing until opened", () => {
    render(<Settings />);
    expect(screen.queryByText("Settings")).toBeNull();
    game.options();
    return waitFor(() =>
      expect(screen.getByText("Settings")).toBeInTheDocument(),
    );
  });

  it("the Sound tab changes the music and sound volume (0..100 %, defaults 97 / 100)", async () => {
    const u = userEvent.setup();
    open();
    expect(useGame.getState().settings).toMatchObject({
      musicPercent: 97,
      soundPercent: 100,
    });
    await u.click(await screen.findByText("Sound"));
    const row = screen
      .getByText("Music volume")
      .closest(".settings__row") as HTMLElement;
    const slider = row.querySelector("input[type=range]") as HTMLInputElement;
    expect(slider.max).toBe("100");
    fireEvent.change(slider, { target: { value: "40" } });
    expect(useGame.getState().settings.musicPercent).toBe(40);
    expect(useGame.getState().settings.soundPercent).toBe(100);
  });

  it("has five tabs and each shows its own rows", async () => {
    const u = userEvent.setup();
    open();
    for (const [tab, row] of [
      ["Display", "Full screen"],
      ["Map", "Depth shade"],
      ["Sound", "Music volume"],
      ["Gameplay", "Attitude recovery"],
      ["Battle", "Show projectiles"],
    ]) {
      await u.click(await screen.findByText(tab));
      expect(screen.getByText(row)).toBeInTheDocument();
    }
    await u.click(screen.getByText("Display"));
    expect(screen.queryByText("Attitude recovery")).toBeNull();
    expect(document.querySelectorAll(".settings__row")).toHaveLength(1); // Full screen only
    for (const gone of ["Scaling", "Window size", "Widescreen (next launch)"])
      expect(screen.queryByText(gone)).toBeNull();
  });

  it("toggle updates the store and flips On/Off", async () => {
    const u = userEvent.setup();
    open();
    // Display tab: Full screen starts Off
    expect(useGame.getState().settings.fullscreen).toBe(false);
    const row = (await screen.findByText("Full screen")).closest(
      ".settings__row",
    ) as HTMLElement;
    expect(row).toHaveTextContent("Off");
    await u.click(within(row).getByText("Off"));
    expect(useGame.getState().settings.fullscreen).toBe(true);
    expect(row).toHaveTextContent("On");
  });

  it("choice buttons set the value", async () => {
    const u = userEvent.setup();
    open();
    await u.click(await screen.findByText("Gameplay"));
    await u.click(screen.getByText("Українська"));
    expect(useGame.getState().settings.language).toBe("uk");
  });

  it("the Gameplay tab has three first-contact choices (8 / 4 default / 2 ticks), kept in the store only", async () => {
    const u = userEvent.setup();
    const dispatch = vi.spyOn(host, "dispatch").mockReturnValue(null);
    open();
    expect(useGame.getState().settings.contactCheckEvery).toBe(4);
    await u.click(await screen.findByText("Gameplay"));
    expect(screen.getByText("AI checks frequency")).toBeInTheDocument();
    await u.click(screen.getByText("Less often"));
    expect(useGame.getState().settings.contactCheckEvery).toBe(8);
    await u.click(screen.getByText("Often"));
    expect(useGame.getState().settings.contactCheckEvery).toBe(2);
    await u.click(screen.getByText("Normal"));
    expect(useGame.getState().settings.contactCheckEvery).toBe(4);
    expect(dispatch).not.toHaveBeenCalled(); // the host clock reads the setting; no engine command
  });

  it("the Battle tab holds the battle settings and each row writes the store", async () => {
    const u = userEvent.setup();
    open();
    const st = () => useGame.getState().settings;
    expect([
      st().battleSpeed,
      st().battleStartPaused,
      st().battleShowProjectiles,
      st().battleShowOrders,
    ]).toEqual([1, false, true, true]);
    await u.click(await screen.findByText("Battle"));
    for (const r of [
      "Battle speed",
      "Start battles paused",
      "Show projectiles",
      "Show move orders",
    ])
      expect(screen.getByText(r)).toBeInTheDocument();
    await u.click(screen.getByText("x4"));
    expect(st().battleSpeed).toBe(4);
    const row = (name: string) =>
      screen.getByText(name).closest(".settings__row") as HTMLElement;
    await u.click(within(row("Start battles paused")).getByText("Off"));
    expect(st().battleStartPaused).toBe(true);
    await u.click(within(row("Show projectiles")).getByText("On"));
    expect(st().battleShowProjectiles).toBe(false);
    await u.click(within(row("Show move orders")).getByText("On"));
    expect(st().battleShowOrders).toBe(false);
  });

  it("the battle preview backdrop mounts only on the Battle tab, and not over a real battle", async () => {
    const u = userEvent.setup();
    open();
    expect(screen.queryByTestId("battle-preview")).toBeNull();
    await u.click(await screen.findByText("Battle"));
    expect(screen.getByTestId("battle-preview")).toBeInTheDocument();
    expect(document.querySelector(".settings--preview")).not.toBeNull();
    await u.click(screen.getByText("Gameplay"));
    expect(screen.queryByTestId("battle-preview")).toBeNull();
    useGame.setState({ battle: stubBattle() });
    await u.click(screen.getByText("Battle"));
    expect(screen.queryByTestId("battle-preview")).toBeNull(); // the open battle behind the dialog already shows the settings
    useGame.setState({ battle: null });
  });

  it("slider sets depthShade and shows the percentage", async () => {
    const u = userEvent.setup();
    open();
    await u.click(await screen.findByText("Map"));
    expect(screen.getByText("50%")).toBeInTheDocument();
    fireEvent.change(document.querySelector("input[type=range]")!, {
      target: { value: "80" },
    });
    expect(useGame.getState().settings.depthShade).toBe(80);
    expect(screen.getByText("80%")).toBeInTheDocument();
  });

  it("language choice switches the copy to uk and back, and offers no Russian", async () => {
    const u = userEvent.setup();
    open();
    await u.click(await screen.findByText("Gameplay"));
    expect(screen.queryByText("Русский")).toBeNull();
    await u.click(screen.getByText("Українська"));
    expect(useGame.getState().settings.language).toBe("uk");
    expect(screen.getByText("Налаштування")).toBeInTheDocument();
    expect(screen.getByText("Закрити")).toBeInTheDocument();
    expect(screen.getByText("Мова")).toBeInTheDocument();
    await u.click(screen.getByText("English"));
    expect(screen.getByText("Settings")).toBeInTheDocument();
  });

  it("Escape closes", async () => {
    open();
    await screen.findByText("Settings");
    await userEvent.setup().keyboard("{Escape}");
    expect(useGame.getState().settingsOpen).toBe(false);
    expect(screen.queryByText("Settings")).toBeNull();
  });

  it("Close button closes", async () => {
    open();
    await userEvent.setup().click(await screen.findByText("Close"));
    expect(useGame.getState().settingsOpen).toBe(false);
  });

  it("clicking the backdrop closes, clicking inside does not", async () => {
    const u = userEvent.setup();
    open();
    await u.click(await screen.findByText("Settings"));
    expect(useGame.getState().settingsOpen).toBe(true);
    await u.click(document.querySelector(".settings")!);
    expect(useGame.getState().settingsOpen).toBe(false);
  });
});

describe("persistence", () => {
  it("changes reach IndexedDB and a fresh store restores them", async () => {
    // the first change after import is only saved once hydration finished
    await new Promise((r) => setTimeout(r, 50));
    game.setSetting("depthShade", 30);
    game.setSetting("language", "uk");
    await waitFor(async () =>
      expect(await loadSettings()).toMatchObject({
        depthShade: 30,
        language: "uk",
      }),
    );

    vi.resetModules();
    const fresh = await import("../../../app/store");
    expect(fresh.useGame).not.toBe(useGame);
    await waitFor(() =>
      expect(fresh.useGame.getState().settings).toMatchObject({
        depthShade: 30,
        language: "uk",
      }),
    );
    // untouched keys keep their defaults
    expect(fresh.useGame.getState().settings.mapContrast).toBe(
      base.mapContrast,
    );
  });

  it("old persisted keys that are no longer settings are ignored on hydrate", async () => {
    await saveSettings({
      scaling: 2,
      widescreen: false,
      windowSize: 3,
      depthShade: 40,
      uiZoom: 4,
      frameArt: false,
      oldGraphics: true,
    });
    vi.resetModules();
    const fresh = await import("../../../app/store");
    await waitFor(() =>
      expect(fresh.useGame.getState().settings.depthShade).toBe(40),
    );
    const s = fresh.useGame.getState().settings;
    expect(s).not.toHaveProperty("scaling");
    expect(s).not.toHaveProperty("widescreen");
    expect(s).not.toHaveProperty("windowSize");
    for (const k of ["uiZoom", "frameArt", "oldGraphics"])
      expect(s).not.toHaveProperty(k);
  });

  it("an old persisted Russian language becomes Ukrainian on hydrate", async () => {
    await saveSettings({ language: "ru", depthShade: 20 });
    vi.resetModules();
    const fresh = await import("../../../app/store");
    await waitFor(() =>
      expect(fresh.useGame.getState().settings.depthShade).toBe(20),
    );
    expect(fresh.useGame.getState().settings.language).toBe("uk");
  });

  it("old saves with the native 0..128 volumes become percent on hydrate", async () => {
    await saveSettings({ musicVolume: 64, soundVolume: 128, depthShade: 25 });
    vi.resetModules();
    const fresh = await import("../../../app/store");
    await waitFor(() =>
      expect(fresh.useGame.getState().settings.depthShade).toBe(25),
    );
    const st = fresh.useGame.getState().settings;
    expect(st.musicPercent).toBe(50);
    expect(st.soundPercent).toBe(100);
    expect(st).not.toHaveProperty("musicVolume");
  });

  it("Notifications tab: one Pause toggle per kind, off by default, sends setNotification, disabled when no game runs", async () => {
    const u = userEvent.setup();
    const dispatch = vi.spyOn(host, "dispatch").mockReturnValue(null);
    useGame.setState({ inGame: false, notifications: {} });
    open();
    await u.click(await screen.findByText("Notifications"));
    const row = () =>
      screen
        .getByText("Building built")
        .closest(".settings__row") as HTMLElement;
    const btn = () =>
      within(row()).getByText("Off").closest(".button") as HTMLElement;
    expect(
      screen.getByText("Available while a game is running"),
    ).toBeInTheDocument();
    await u.click(btn());
    expect(dispatch).not.toHaveBeenCalled(); // no game: disabled
    useGame.setState({ inGame: true });
    await u.click(btn());
    expect(dispatch).toHaveBeenCalledWith({
      type: "setNotification",
      kind: 5,
      pause: true,
    });
  });
});
