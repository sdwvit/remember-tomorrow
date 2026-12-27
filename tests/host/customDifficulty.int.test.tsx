// @vitest-environment happy-dom
// Custom difficulty against the real engine: Shift+click a difficulty, change an AI knob, start, and the override is in the engine state.
import { beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() => ({
    fillRect() {},
    clearRect() {},
    strokeRect() {},
  })) as never;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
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

it("Shift+click on a difficulty opens the form; a changed AI knob reaches the engine, the unchanged ones and the win rule keep their defaults", async () => {
  const h = createHost({ fetchScenario: async () => bytes });
  vi.spyOn(game, "previewAiSetup").mockImplementation((a) => h.previewAiSetup(a));
  const start = vi.spyOn(game, "newGame").mockImplementation((a) => {
    void h.newGame(a);
  });
  render(<MainMenu />);
  const user = userEvent.setup();
  await user.click(screen.getByText("The King On a Hill"));
  const norm = document.querySelector('img[src*="levels/NORM"]')!;
  await user.keyboard("{Shift>}");
  await user.click(norm);
  await user.keyboard("{/Shift}");
  const dialog = await screen.findByRole("dialog", {
    name: "Custom difficulty",
  });
  await waitFor(() => expect(within(dialog).getAllByLabelText("Stock pay multiplier").length).toBeGreaterThan(0));
  const technology = within(dialog).getByRole("checkbox", { name: "Technology victory" }) as HTMLInputElement;
  expect(technology.checked).toBe(true);
  await user.click(technology);
  const pay = within(dialog).getAllByLabelText("Stock pay multiplier")[0] as HTMLInputElement;
  fireEvent.change(pay, { target: { value: "9" } });
  expect(pay.value).toBe("9");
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
  expect(saved.winConditions).toEqual(["conquest"]);
  expect(saved.aiTuning).toEqual({ [races[0]]: { payMultiplier: 9 } });
});
