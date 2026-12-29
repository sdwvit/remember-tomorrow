// @vitest-environment happy-dom
// The Constructor against the real engine (TheKingOnAHill.SCN, Humans): save -> snapshot and ship picker, save game / load game, delete.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() =>
    new Proxy(
      {},
      { get: (_t, k) => (k === "measureText" ? () => ({ width: 0 }) : () => {}), set: () => true },
    )) as never;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import { createHost } from "../../src/host/host";
import { Constructor } from "../../src/screens/constructor/Constructor/Constructor";
import { game, useGame } from "../../src/app/state/store";
import * as realPersist from "../../src/app/state/persist";
import { closeDesignDb } from "../../src/game/ships/designStore";
import { loadDesignData } from "../../src/game/ships/designData";
import { ownHulls, placeableItems, placeCheck } from "../../src/game/engine/ai/designeditor";

const HUMANS = 6;
const TAB = ["", "Weapons", "Engines", "Generators", "Armour", "Shields", "Special equipment"]; // by item class

const bytes = readFileSync(resolve(__dirname, "../../public/json/scenarios/TheKingOnAHill.scn.json"));
const pub = (p: string) => readFileSync(resolve(__dirname, "../../public", p.replace(/^\//, "")));
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

beforeEach(async () => {
  await realPersist.closeDb();
  await closeDesignDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.startsWith("/json/design/")) {
      return url.endsWith(".json")
        ? { text: async () => pub(url).toString("utf8") }
        : { arrayBuffer: async () => ab(pub(url)) };
    }
    return { json: async () => ({}), text: async () => "[]" };
  });
  useGame.setState((g) => ({ settings: { ...g.settings, language: "en" } }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The player race's stock designs (DEFAULT.DS) a new game starts with. */
const STOCK = ["Fighter", "Colonial", "Battle corvette", "Carrier"];
const RENAMED = STOCK.slice(1); // "Fighter" saved as "Round trip" is renamed in place, not copied

it("a design saved in the Constructor reaches the snapshot and the ship picker, survives save / load and is deleted again", async () => {
  const a = createHost({ fetchScenario: async () => bytes });
  expect(
    await a.newGame({
      scenario: "TheKingOnAHill.SCN",
      race: "HUMAN",
      level: "NORM",
      seed: 3,
    }),
  ).toBe(true);
  const planet = a.planetList(null)[0]!.planetId;
  const labels = (h: typeof a) => h.projectChoices(planet, "ship").map((r) => r.label);
  const user = userEvent.setup();
  expect(a.planetList(null).length).toBeGreaterThan(0);

  vi.spyOn(game, "runCommand").mockImplementation((c) => a.dispatch(c));
  const first = render(<Constructor />);
  await user.dblClick(await screen.findByRole("option", { name: "Fighter" })); // the Fighter class folder
  await user.dblClick(await screen.findByRole("option", { name: "Fighter" })); // its stock prototype
  const name = await screen.findByPlaceholderText("Design name");
  // a real item: the first researched, placeable one of the open hull that fits a free cell (the engine's own rule picks it)
  const data = await loadDesignData();
  const bodyId = data.stock.find((d) => ownHulls(HUMANS).some((h) => h.id === d.bodyId))!.bodyId;
  const research = useGame.getState().research!;
  const open = (e: { tech: string }) => research.techs[e.tech] === undefined || research.techs[e.tech].open;
  const hull = ownHulls(HUMANS).find((h) => h.id === bodyId)!;
  let spot: { item: ReturnType<typeof placeableItems>[number]; x: number; y: number } | undefined;
  for (const item of placeableItems(bodyId, open).filter((e) => e.class !== 4 && e.class !== 1)) {
    for (let y = 0; y < hull.gridH && !spot; y++) {
      for (let x = 0; x < hull.gridW && !spot; x++) {
        if (placeCheck(bodyId, 0, [], item, x, y, open).ok) {
          spot = { item, x, y };
        }
      }
    }
    if (spot) {
      break;
    }
  }
  expect(spot, "an item that fits an empty hull").toBeTruthy();
  await user.click(screen.getByText("Reset")); // the first press only asks
  await user.click(screen.getByText("Reset?")); // start from the empty hull of the first own design
  await user.click(screen.getByText(TAB[spot!.item.class]));
  await user.click(screen.getByLabelText(spot!.item.name));
  const ship = document.querySelector<HTMLElement>(".constructor__ship")!;
  const cvs = document.querySelector<HTMLCanvasElement>(".constructor__cells")!;
  const width = Number(ship.style.getPropertyValue("--cw")) * 10;
  const height = Number(ship.style.getPropertyValue("--ch")) * 10;
  ship.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON() {},
    }) as DOMRect; // happy-dom has no layout: 1 px = 1 native pixel
  fireEvent.click(ship, {
    clientX: spot!.x * 10 + 5,
    clientY: spot!.y * 10 + 5,
  });
  expect(JSON.parse(cvs.getAttribute("data-parts")!)).toHaveLength(1);
  await user.clear(name);
  await user.type(name, "Round trip");
  await user.click(screen.getByText("Save"));
  await user.click(screen.getByText("Back")); // Save keeps the designer open: Back returns to the list
  const layout = [
    {
      x: spot!.x,
      y: spot!.y,
      tech: spot!.item.tech,
      forClass: spot!.item.forClass,
    },
  ];
  expect(useGame.getState().playerDesigns.map((d) => d.name)).toEqual([...RENAMED, "Round trip"]);
  const savedItems = useGame.getState().playerDesigns.find((d) => d.name === "Round trip")!.layers[0];
  expect(savedItems).toHaveLength(layout.length + 1);
  expect(savedItems).toEqual(expect.arrayContaining([...layout, expect.objectContaining({ tech: "SCAALU" })])); // armour is preselected: Aluminum
  expect(useGame.getState().playerDesigns.find((d) => d.name === "Round trip")!.stats.weight).toBeGreaterThan(0); // designStats ran on it
  expect(labels(a)).toContain("Round trip");
  expect(await screen.findByRole("option", { name: "Round trip" })).toBeTruthy();
  first.unmount();

  // save game, then load it into a new host: the design is still there
  expect(await a.saveToSlot(1)).toBe(true);
  const b = createHost({ fetchScenario: async () => bytes });
  expect(await b.loadFromSlot(1)).toBe(true);
  expect(useGame.getState().playerDesigns.map((d) => d.name)).toEqual([...RENAMED, "Round trip"]);
  const saved = useGame.getState().playerDesigns.find((d) => d.name === "Round trip")!.layers[0];
  expect(saved).toHaveLength(layout.length + 1);
  expect(saved).toEqual(expect.arrayContaining([...layout, expect.objectContaining({ tech: "SCAALU" })])); // the layout and the Aluminum armour survive save / load
  expect(labels(b)).toContain("Round trip");

  // delete it in the Constructor of the loaded game
  vi.mocked(game.runCommand).mockImplementation((c) => b.dispatch(c));
  render(<Constructor />);
  await user.click(await screen.findByRole("option", { name: "Round trip" }));
  await user.click(screen.getByText("Delete")); // the first press asks
  await user.click(screen.getByText("Delete?")); // the second one deletes
  await act(async () => {});
  expect(useGame.getState().playerDesigns.map((d) => d.name)).toEqual(RENAMED);
  expect(labels(b)).not.toContain("Round trip");
});

it("the engine refuses an illegal draft with its message and stores nothing", async () => {
  const a = createHost({ fetchScenario: async () => bytes });
  await a.newGame({
    scenario: "TheKingOnAHill.SCN",
    race: "HUMAN",
    level: "NORM",
    seed: 3,
  });
  const data = await loadDesignData();
  const bodyId = data.stock.find((d) => ownHulls(HUMANS).some((h) => h.id === d.bodyId))!.bodyId;
  const research = useGame.getState().research!;
  const open = (e: { tech: string }) => research.techs[e.tech] === undefined || research.techs[e.tech].open;
  const hull = ownHulls(HUMANS).find((h) => h.id === bodyId)!;
  const item = placeableItems(bodyId, open).find((e) => e.class !== 4 && e.class !== 1)!;
  const ref = { tech: item.tech, forClass: item.forClass };
  const decks = (items: object[]) => Array.from({ length: hull.layers }, (_, i) => (i === 0 ? items : []));
  const out = a.dispatch({
    type: "saveDesign",
    draft: {
      name: "Bad",
      bodyId,
      layers: decks([{ ...ref, x: -3, y: -3 }]) as never,
    },
  })!;
  expect(out.ok).toBe(false);
  if (!out.ok) {
    expect(out.error.message).toMatch(/outside/i);
  }
  const same = a.dispatch({
    type: "saveDesign",
    draft: {
      name: "Bad",
      bodyId,
      layers: decks([
        { ...ref, x: 0, y: 0 },
        { ...ref, x: 0, y: 0 },
      ]) as never,
    },
  })!;
  expect(same.ok).toBe(false);
  expect(useGame.getState().playerDesigns.map((d) => d.name)).toEqual(STOCK);
  expect(a.projectChoices(a.planetList(null)[0]!.planetId, "ship").map((r) => r.label)).not.toContain("Bad");
});
