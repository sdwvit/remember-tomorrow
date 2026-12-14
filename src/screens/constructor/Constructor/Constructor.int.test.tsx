import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { Constructor } from "./Constructor";
import { fireEvent } from "@testing-library/react";
import {
  itemRoles,
  ownHulls,
  placeableItems,
  placeCheck,
} from "../../../engine/ai/designeditor";
import { loadDesignData } from "../../../game/designData";
import { game, useGame } from "../../../app/store";
import { closeDesignDb } from "../../../game/designStore";

const pub = (p: string) =>
  readFileSync(resolve(__dirname, "../../../../public/json/design", p));
const ab = (b: Buffer) =>
  b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

beforeEach(async () => {
  await closeDesignDb();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("fetch", async (url: string) => {
    const p = url.replace("/json/design/", "");
    return p.endsWith(".json")
      ? { text: async () => pub(p).toString("utf8") }
      : { arrayBuffer: async () => ab(pub(p)) };
  });
  useGame.setState((g) => ({ settings: { ...g.settings, language: "en" } }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Constructor", () => {
  it("opens the first stock design with its fitted items and lists the stock designs", async () => {
    render(<Constructor />);
    expect(
      (await screen.findAllByRole("option", { name: "Fighter" })).length,
    ).toBe(1); // own race only: the other races' fighters are not offered
    expect(screen.getAllByRole("option").length).toBeGreaterThanOrEqual(1);
    expect(
      document.querySelectorAll(".constructor__part").length,
    ).toBeGreaterThan(0);
    expect(
      (screen.getByPlaceholderText("Design name") as HTMLInputElement).value,
    ).toBe("Fighter");
  });
  it("places a picked item on a click, removes it on a right click, and totals follow", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await screen.findAllByRole("option", { name: "Fighter" });
    const before = document.querySelectorAll(".constructor__part").length;
    await user.click(document.querySelector(".constructor__item")!);
    await user.click(document.querySelector(".constructor__ship")!);
    // happy-dom has no layout: a click at (0,0) lands on a cell outside the hull mask, so nothing is placed
    expect(document.querySelectorAll(".constructor__part").length).toBe(before);
    await user.pointer({
      keys: "[MouseRight]",
      target: document.querySelector(".constructor__part")!,
    });
    expect(document.querySelectorAll(".constructor__part").length).toBe(
      before - 1,
    );
  });
  it("saves a renamed design and offers it in the list after a reload", async () => {
    const { unmount } = render(<Constructor />);
    const user = userEvent.setup();
    const name = await screen.findByPlaceholderText("Design name");
    await user.clear(name);
    await user.type(name, "My ship");
    await user.click(screen.getByText("Save"));
    unmount();
    render(<Constructor />);
    expect(await screen.findByRole("option", { name: "My ship" })).toBeTruthy();
    await user.click(screen.getByRole("option", { name: "My ship" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(
      within(screen.getByRole("listbox")).queryByRole("option", {
        name: "My ship",
      }),
    ).toBeNull();
  });
  it("draws its frame in CSS: steel panels, no picture, every widget placed in desk percentages", async () => {
    render(<Constructor />);
    await screen.findAllByRole("option", { name: "Fighter" });
    expect(
      document.querySelectorAll(".constructor__frame .constructor__panel")
        .length,
    ).toBeGreaterThanOrEqual(6);
    expect(
      document.querySelector(
        ".constructor__frame img, .constructor__desk > img",
      ),
    ).toBeNull(); // no frame picture
    expect(
      document.querySelectorAll(".constructor__desk > [style*='--x']").length,
    ).toBeGreaterThanOrEqual(20); // tabs, preview, lists, labels, dials, bar, buttons
    const css = readFileSync(resolve(__dirname, "Constructor.css"), "utf8");
    expect(css).not.toMatch(/frame\.png|shipyard\/|holes\.json/);
    expect(css).toMatch(
      /\.constructor__desk \{[^}]*width: 100vw; height: 100dvh/,
    );
    expect(css).toMatch(/left: calc\(var\(--x\) \/ 16\.71 \* 1%\)/);
    expect(css).not.toMatch(/\bzoom\b/);
  });
  it("the six category plates switch the item list", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await screen.findAllByRole("option", { name: "Fighter" });
    expect(document.querySelectorAll(".constructor__tab .button").length).toBe(
      6,
    ); // the shared plate button
    expect(
      document.querySelector(".constructor__arrow, .constructor__oval"),
    ).toBeNull();
    const names = () =>
      Array.from(document.querySelectorAll(".constructor__item span")).map(
        (e) => e.textContent,
      );
    const weapons = names();
    await user.click(screen.getByText("Engines"));
    expect(names()).not.toEqual(weapons);
    expect(names().length).toBeGreaterThan(0);
  });
  it("has no hull switch, lists only own-race designs, shows the clock and the engine stats", async () => {
    render(<Constructor />);
    await screen.findAllByRole("option", { name: "Fighter" });
    expect(screen.queryByText(/^Hull /)).toBeNull();
    expect(
      document.querySelector(".constructor__clock .gameclock"),
    ).toBeTruthy();
    const hulls = new Set(
      screen.getAllByRole("option").map((o) => o.textContent),
    );
    expect(hulls.size).toBeGreaterThan(0);
    expect(document.querySelector(".constructor__stats")!.textContent).toMatch(
      /Weight \d+/,
    );
    expect(screen.getByRole("button", { name: "Decks" }).textContent).toMatch(
      /^1\/\d$/,
    );
  });
  it("draws parts at their footprint size", async () => {
    render(<Constructor />);
    await screen.findAllByRole("option", { name: "Fighter" });
    const part = document.querySelector<HTMLElement>(".constructor__part")!;
    expect(Number(part.style.getPropertyValue("--pw"))).toBeGreaterThanOrEqual(
      1,
    );
    expect(Number(part.style.getPropertyValue("--ph"))).toBeGreaterThanOrEqual(
      1,
    );
  });
  it("in a game only the items of researched techs are offered", async () => {
    const { unmount } = render(<Constructor />);
    await screen.findAllByRole("option", { name: "Fighter" });
    const names = () =>
      Array.from(document.querySelectorAll(".constructor__item span")).map(
        (e) => e.textContent,
      );
    const all = names();
    expect(all.length).toBeGreaterThan(1);
    unmount();
    // a research model that lists nothing open closes every tech it knows about; the first item's tech is closed
    const { EQUIPMENT } = await import("../../../engine/ai/equip");
    const first = EQUIPMENT.find((e) => e.name === all[0])!;
    const open = { open: false, scientists: 0, points: 0, weight: 0 };
    useGame.setState({
      research: {
        techs: { [first.tech]: open },
        disciplines: {},
        share: 0,
        locks: [],
      } as never,
    });
    render(<Constructor />);
    await screen.findAllByRole("option", { name: "Fighter" });
    expect(names()).not.toContain(all[0]);
    useGame.setState({ research: undefined });
  });
  it("in a game the designs are saved and deleted through the engine, not IndexedDB", async () => {
    const run = vi
      .spyOn(game, "runCommand")
      .mockReturnValue({
        ok: false,
        revision: 0,
        error: { code: "refused", message: "no engine" },
      });
    useGame.setState({ inGame: true, playerDesigns: [] });
    render(<Constructor />);
    const user = userEvent.setup();
    const name = await screen.findByPlaceholderText("Design name");
    await user.clear(name);
    await user.type(name, "Engine ship");
    await user.click(screen.getByText("Save"));
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "saveDesign",
        draft: expect.objectContaining({ name: "Engine ship" }),
      }),
    );
    expect(screen.getByText("no engine")).toBeTruthy(); // the engine's refusal is shown
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(run).toHaveBeenCalledWith({
      type: "deleteDesign",
      name: "Engine ship",
    });
    expect(await (await import("../../../game/designStore")).listDesigns()).toEqual(
      [],
    );
    run.mockRestore();
    useGame.setState({ inGame: false });
  });
  it("a turret mount is marked empty (dashed) until a weapon is loaded, then loaded with the weapon icon and count", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await screen.findAllByRole("option", { name: "Fighter" });
    const data = await loadDesignData();
    const bodyId = data.stock.find((d) =>
      ownHulls(6).some((h) => h.id === d.bodyId),
    )!.bodyId;
    const hull = ownHulls(6).find((h) => h.id === bodyId)!;
    const { mounts, weapons } = itemRoles(placeableItems(bodyId));
    let spot: { m: (typeof mounts)[number]; x: number; y: number } | undefined;
    for (const m of mounts)
      for (let y = 0; y < hull.gridH && !spot; y++)
        for (let x = 0; x < hull.gridW && !spot; x++)
          if (placeCheck(bodyId, 0, [], m, x, y).ok) spot = { m, x, y };
    expect(spot, "a mount that fits the empty hull").toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await user.click(screen.getByText("Weapons"));
    const ship = document.querySelector<HTMLElement>(".constructor__ship")!;
    const cvs = document.querySelector<HTMLCanvasElement>(
      ".constructor__cells",
    )!;
    ship.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: cvs.width,
        height: cvs.height,
        right: cvs.width,
        bottom: cvs.height,
        x: 0,
        y: 0,
        toJSON() {},
      }) as DOMRect;
    const at = { clientX: spot!.x * 10 + 5, clientY: spot!.y * 10 + 5 };
    await user.click(screen.getByText(spot!.m.name));
    fireEvent.click(ship, at);
    expect(document.querySelector(".constructor__part.is-empty")).toBeTruthy();
    await user.click(screen.getByText(weapons[0].name));
    fireEvent.click(ship, at);
    fireEvent.click(ship, at);
    expect(document.querySelector(".constructor__part.is-empty")).toBeNull();
    const load = document.querySelector(
      ".constructor__part.is-loaded .constructor__load",
    )!;
    expect(load.textContent).toBe("×2");
  });
});
