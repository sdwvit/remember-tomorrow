// @vitest-environment happy-dom
// Custom difficulty against the real engine: choose Custom difficulty from the context menu, change an AI knob, start, and the override is in the engine state.
import { beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() => ({
    fillRect() {},
    clearRect() {},
    strokeRect() {},
  })) as never;
});
import type { DesignEdit } from "../../src/screens/constructor/Constructor/Constructor";
vi.mock("../../src/screens/constructor/Constructor/Constructor", () => ({
  Constructor: ({ edit }: { edit: DesignEdit }) => (
    <button onClick={() => edit.onSave({ ...edit.draft, name: "Test variant" })}>Save variant</button>
  ),
}));
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import { BODY_TYPE_NAMES, WIDTH_OF_TYPE } from "../../src/game/ships/hulls";
import { RACES } from "../../src/game/engine/races";
import { createHost } from "../../src/host/host";
import { MainMenu } from "../../src/screens/menu/MainMenu/MainMenu";
import { game, useGame } from "../../src/app/state/store";
import * as realPersist from "../../src/app/state/persist";

const bytes = readFileSync(resolve(__dirname, "../../public/json/scenarios/TheKingOnAHill.scn.json"));

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState((g) => ({
    settings: { ...g.settings, language: "en" },
    scenarios: [
      {
        file: "TheKingOnAHill.SCN",
        ru: "Король на холме",
        en: "The King On a Hill",
        races: ["HUMAN"],
      },
    ],
  }));
});

it("Choosing Custom difficulty from the context menu opens the form; a changed AI knob reaches the engine, the unchanged ones and the win rule keep their defaults", async () => {
  const h = createHost({ fetchScenario: async () => bytes });
  vi.spyOn(game, "previewAiSetup").mockImplementation(async (a) => {
    const preview = await h.previewAiSetup(a);
    // Exercise a preview-only race followed by one with no designs at all.
    return {
      ...preview,
      presentRaces: [RACES[0].name, RACES[2].name],
      designs: preview.designs.filter((d) => d.race !== RACES[0].name && d.race !== RACES[2].name),
      laterDesigns: (race, mode) => (race === RACES[2].name ? [] : preview.laterDesigns(race, mode)),
    };
  });
  const start = vi.spyOn(game, "newGame").mockImplementation((a) => {
    void h.newGame(a);
  });
  render(<MainMenu />);
  const user = userEvent.setup();
  await user.click(screen.getByText("The King On a Hill"));
  const norm = document.querySelector('img[src*="levels/NORM"]')!;
  await user.pointer({ target: norm, keys: "[MouseRight]" });
  expect(screen.queryByRole("dialog", { name: "Custom difficulty" })).toBeNull();
  await user.click(screen.getByRole("menuitem", { name: "Custom difficulty" }));
  expect(screen.queryByRole("menu")).toBeNull();
  const dialog = await screen.findByRole("dialog", {
    name: "Custom difficulty",
  });
  await waitFor(() =>
    expect(within(dialog).getAllByLabelText("Stockpile spending threshold").length).toBeGreaterThan(0),
  );
  const technology = within(dialog).getByRole("checkbox", { name: "Technology victory" }) as HTMLInputElement;
  expect(technology.checked).toBe(true);
  await user.click(technology);
  const ui = within(dialog);
  expect(technology.closest("label")?.title).toContain("Temporal Engineering");
  expect(ui.getByLabelText("Conquest").closest("label")?.title).toContain("last empire");
  for (const [field, rule, hint] of [
    ["Points", "Target score", "180,000"],
    ["Year", "Highest score on date", "December 28"],
  ]) {
    const input = ui.getByLabelText(field);
    expect(input.title).toContain("If leaders tie");
    expect(input.title).toContain("15 minutes");
    expect(input.title).toContain(hint);
    expect(input.closest("label")?.title).toBe(input.title);
    expect(ui.getByLabelText(rule).closest("label")?.title).toBe(input.title);
  }
  expect(ui.getByLabelText("Year").title).toContain("2705"); // 2030 + 675 years at full speed
  fireEvent.change(ui.getByLabelText("Points"), { target: { value: "321" } });
  fireEvent.change(ui.getByLabelText("Year"), { target: { value: "2150" } });
  for (const name of ["Target score", "Highest score on date"]) {
    const toggle = ui.getByRole("checkbox", { name }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    await user.click(toggle);
  }
  expect(ui.getByRole("checkbox", { name: "Relics" })).toBeChecked();
  const reveal = ui.getByRole("checkbox", { name: "Reveal relics" }) as HTMLInputElement;
  expect(reveal.checked).toBe(false);
  await user.click(reveal);
  const [main, first, disabled, second] = ui.getAllByRole("tab");
  expect((disabled as HTMLButtonElement).disabled).toBe(true);
  await user.click(disabled);
  expect(main.getAttribute("aria-selected")).toBe("true");
  expect(main.textContent).toBe("Main");
  expect(first.querySelector("img")?.width).toBe(32);
  const multiplier = () => ui.getByLabelText("Stockpile spending threshold") as HTMLInputElement;
  fireEvent.change(multiplier(), { target: { value: "7" } });
  await user.click(first);
  expect(multiplier().value).toBe("7");
  const range = await ui.findByText("Range");
  const classHeader = ui.getByText("Class", { selector: ".ag-header-cell-text" });
  const firstWidth = () => {
    const name = dialog.querySelector('[row-index="0"] [col-id="hull"]')?.textContent;
    return WIDTH_OF_TYPE[BODY_TYPE_NAMES.findIndex((n) => n === name)];
  };
  await waitFor(() =>
    expect(classHeader.closest('[role="columnheader"]')?.getAttribute("aria-sort")).toBe("ascending"),
  );
  await waitFor(() => expect(firstWidth()).toBeDefined());
  const smallest = firstWidth();
  await user.click(classHeader);
  await waitFor(() => expect(firstWidth()).toBeGreaterThan(smallest));
  await user.click(range);
  await waitFor(() => expect(range.closest('[role="columnheader"]')?.getAttribute("aria-sort")).toBe("ascending"));
  expect(ui.getByText("Armor")).toBeTruthy();
  expect(ui.getByText("Shields")).toBeTruthy();
  await user.click(dialog.querySelector('[row-index="0"] [col-id="name"]')!);
  await user.click(ui.getByText("Save variant"));
  const reset = await ui.findByRole("button", { name: "Reset Test variant" });
  expect(reset.closest(".is-edited")).toBeTruthy();
  await user.click(reset);
  await waitFor(() => expect(ui.queryByText("Test variant")).toBeNull());
  const selector = ui.getByRole("combobox", { name: "Class" }) as HTMLSelectElement;
  const classes = Array.from(selector.options, (option) => option.text);
  expect(classes).toContain("Combat Satellite");
  expect(classes.indexOf("Combat Satellite")).toBeLessThan(classes.indexOf("Corvette"));
  await user.selectOptions(selector, selector.options[0]);
  await user.click(ui.getByRole("button", { name: "Add design" }));
  await user.click(ui.getByText("Save variant"));
  await user.click(await ui.findByRole("button", { name: "Remove design Test variant" }));
  expect(ui.queryByText("Test variant")).toBeNull();
  const pay = multiplier();
  fireEvent.change(pay, { target: { value: "9" } });
  expect(pay.value).toBe("9");
  await user.click(second);
  expect(await ui.findByText("No ship designs are available for this race in this scenario.")).toBeTruthy();
  expect((ui.getByRole("button", { name: "Add design" }) as HTMLButtonElement).disabled).toBe(true);
  expect(multiplier().value).toBe("7");
  const shortages = ui.getByLabelText("Cover material shortages");
  expect(shortages.closest("label")?.title).toContain("gets the missing 4 for free");
  await user.click(shortages);
  await user.click(ui.getByRole("button", { name: "Inherit Cover material shortages" }));
  await user.click(main);
  fireEvent.change(multiplier(), { target: { value: "3" } });
  await user.click(first);
  expect(multiplier().value).toBe("9");
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(second);
  expect(multiplier().value).toBe("3");
  await user.click(within(dialog).getByText("New game"));
  expect(start).not.toHaveBeenCalled(); // the menu asks for the save slot first
  await user.click(document.querySelector('img[src$="/ui/menu/slots/3.jpg"]')!.closest(".button") as HTMLElement);
  const args = start.mock.calls[0][0];
  expect(args.slot).toBe(3);
  expect(args.aiTuning).toBeTruthy();
  const races = Object.keys(args.aiTuning!);
  expect(races).toHaveLength(1);
  expect(args.aiTuning![races[0]]).toEqual({ payMultiplier: 9 }); // only the changed value is sent
  expect(args.aiDesigns).toBeUndefined();
  await waitFor(() => expect(useGame.getState().inGame).toBe(true));
  await waitFor(async () => expect(await h.saveToSlot(1)).toBe(true));
  const saved = (
    (await realPersist.loadSlotRecord(1))!.payload as {
      engine: { aiTuning: unknown; winConditions?: unknown };
    }
  ).engine;
  expect(saved.winConditions).toEqual(["conquest", "relics", "scoreTarget", "scoreDeadline"]);
  expect(saved).toMatchObject({ scoreTarget: 321, scoreDeadline: expect.any(Number) });
  expect(useGame.getState().scoreTarget).toBe(321);
  expect(useGame.getState().scoreDeadline).toBe("2150-12-28");
  expect(useGame.getState().relics?.years).toBe(100);
  for (const planet of useGame.getState().relics!.planets) {
    expect(useGame.getState().systems.find(s => s.id === planet.starId)?.explored).toBe(true);
  }
  expect(saved.aiTuning).toEqual({ [races[0]]: { payMultiplier: 9 } });
}, 15000);
