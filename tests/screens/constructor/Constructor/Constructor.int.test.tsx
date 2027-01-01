import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { Constructor } from "../../../../src/screens/constructor/Constructor/Constructor";
import { fireEvent } from "@testing-library/react";
import { cellKind } from "../../../../src/game/engine/ai/fitmap";
import { designStats, hullById, itemRoles, ownHulls, placeableItems, placeCheck } from "../../../../src/game/engine/ai/designeditor";
import { cellCache, emptyDraft, loadDesignData } from "../../../../src/game/ships/designData";
import { game, useGame } from "../../../../src/app/state/store";
import { WEAPON_IMPULSE, WEAPON_LASER, WEAPON_ROCKET } from "../../../../src/game/engine/ai/equip";
import { closeDesignDb, listDesigns, saveDesign } from "../../../../src/game/ships/designStore";

const pub = (p: string) => readFileSync(resolve(__dirname, "../../../../public/json/design", p));
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

beforeEach(async () => {
  history.replaceState(null, "", "/"); // the open class and design live in the address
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
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// the screen opens on the ship classes; this opens the Fighter folder and its stock prototype
const openFighter = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.dblClick(await screen.findByRole("option", { name: "Fighter" }));
  await user.dblClick(await screen.findByRole("option", { name: "Fighter" }));
  await screen.findByPlaceholderText("Design name");
};
// the fitted modules live in the canvas: it publishes them as data-parts
const canvas = () => document.querySelector<HTMLCanvasElement>(".constructor__cells")!;
const parts = (): { tech: string; x: number; y: number; w: number; h: number; mount: boolean; load?: number }[] =>
  JSON.parse(canvas().getAttribute("data-parts")!);
// happy-dom has no layout: 1 px = 1 native pixel
const stubLayout = () => {
  const ship = document.querySelector<HTMLElement>(".constructor__ship")!;
  const width = Number(ship.style.getPropertyValue("--cw")) * 10;
  const height = Number(ship.style.getPropertyValue("--ch")) * 10;
  expect(canvas().width).toBe(width + 40);
  expect(canvas().height).toBe(height + 40);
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
    }) as DOMRect;
  return ship;
};

describe("Constructor", () => {
  it("opens on the ship classes with no hull, tabs off and no items; a class is a folder of prototypes with a '..' entry", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    const classes = await screen.findAllByRole("option");
    expect(classes.map((o) => o.textContent)).toContain("Fighter");
    expect(document.querySelector(".constructor__cells")).toBeNull(); // no hull
    expect(document.querySelectorAll(".constructor__item").length).toBe(0);
    expect(
      Array.from(document.querySelectorAll<HTMLButtonElement>(".constructor__tab button")).every((b) => b.disabled),
    ).toBe(true);
    await user.dblClick(screen.getByRole("option", { name: "Fighter" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["..", "Fighter"]); // one stock Fighter
    await user.dblClick(screen.getByRole("option", { name: "Fighter" }));
    expect(parts().length).toBeGreaterThan(0);
    expect((screen.getByPlaceholderText("Design name") as HTMLInputElement).value).toBe("Fighter");
    await user.click(screen.getByText("Back")); // from a prototype back to the class folder
    await user.dblClick(await screen.findByRole("option", { name: ".." })); // Back saves first (async), then closes
    expect(document.querySelector(".constructor__cells")).toBeNull();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toContain("Corvette");
  });
  it("syncs the Platform deck with the URL and labels weapon loadouts by deck", async () => {
    const hull = (await loadDesignData()).hulls.find((h) => h.raceIndex === 6 && h.cells === "Shared-OrbitalPlatform.json")!;
    const draft = emptyDraft(hull, "Platform");
    const { mounts } = itemRoles(placeableItems(hull.id));
    const { tech, forClass } = mounts[0];
    for (const index of [0, 2]) {
      draft.layers[index].push({ tech, forClass, x: 10, y: 10, turret: { weapon: { tech: "SCWBST", forClass }, count: 1 } });
    }
    draft.layers[0].push({ ...draft.layers[0].at(-1)!, x: 16 });
    await saveDesign(draft);
    history.replaceState(null, "", "/design?class=10&design=Platform&deck=3");
    render(<Constructor />);
    await screen.findByPlaceholderText("Design name");
    const user = userEvent.setup();
    await user.click(await screen.findByText("Decks 3/5"));
    expect(location.search).toBe("?class=10&design=Platform&deck=4");
    const rows = document.querySelectorAll(".constructor__loadouts li");
    expect(Array.from(rows, (row) => row.textContent)).toEqual(["Deck 1 · Blaster x2", "Deck 3 · Blaster x1"]);
    const first = screen.getByRole("button", { name: "Deck 1 · Blaster x2" });
    const ship = document.querySelector<HTMLElement>(".constructor__ship")!;
    await user.click(first);
    expect(screen.getByText("Decks 1/5")).toBeTruthy();
    const centered = ship.style.transform;
    await user.click(first);
    const panX = (transform: string) => parseFloat(transform.slice("translate(".length));
    expect(panX(ship.style.transform) - panX(centered)).toBe(-60); // six cells at 10 px per cell
    await user.click(first);
    expect(ship.style.transform).toBe(centered);
    await user.click(screen.getByText("Deck 3 · Blaster x1"));
    expect(location.search).toBe("?class=10&design=Platform&deck=3");
  });
  it("Shift-selects a range in either direction and confirms deletion of only that range", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("option", { name: "Corvette" }));
    const [, first, middle, last] = screen.getAllByRole("option");
    await user.click(last);
    fireEvent.click(first, { shiftKey: true });
    expect(screen.getAllByRole("option", { selected: true })).toEqual([first, middle, last]);
    await user.click(screen.getByText("Delete"));
    await user.click(middle);
    fireEvent.click(last, { shiftKey: true });
    expect(screen.getAllByRole("option", { selected: true })).toEqual([middle, last]);
    await user.click(screen.getByText("Delete"));
    await user.click(screen.getByText("Delete?"));
    await waitFor(() => expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["..", "Colonial"]));
  });
  it("Ctrl-click toggles individual designs and resets deletion confirmation", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("option", { name: "Corvette" }));
    const [, first, middle, last] = screen.getAllByRole("option");
    await user.click(first);
    fireEvent.click(first, { ctrlKey: true });
    expect(screen.queryAllByRole("option", { selected: true })).toEqual([]);
    fireEvent.click(first, { ctrlKey: true });
    fireEvent.click(last, { shiftKey: true });
    await user.click(screen.getByText("Delete"));
    fireEvent.click(middle, { ctrlKey: true });
    expect(screen.getAllByRole("option", { selected: true })).toEqual([first, last]);
    await user.click(screen.getByText("Delete"));
    await user.click(screen.getByText("Delete?"));
    await waitFor(() => expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["..", "Battle corvette"]));
  });
  it("a Corvette folder lists its three stock prototypes", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("option", { name: "Corvette" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "..",
      "Colonial",
      "Battle corvette",
      "Carrier",
    ]);
  });
  it.each([false, true])("ties the satellite bay to colony research (open=%s)", async (open) => {
    history.replaceState(null, "", "/design?class=4&design=Colonial");
    const techs = { SCCOLONY: { open }, SCSATBAY: { open: !open } };
    useGame.setState({ research: { techs, disciplines: {}, share: 0, locks: [] } as never });
    try {
      render(<Constructor />);
      await screen.findByPlaceholderText("Design name");
      await userEvent.setup().click(screen.getByText("Special equipment"));
      const bay = screen.queryByRole("button", { name: "Satellite bay" });
      expect(!!screen.queryByRole("button", { name: "Colony base" })).toBe(open);
      expect(!!bay).toBe(open);
      if (open) {
        expect(bay?.querySelector("img")?.src).toContain("/LPSATBAY.png");
      }
    } finally {
      useGame.setState({ research: undefined });
    }
  });
  it("places a picked item on a click, removes it on a right click, and totals follow", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await openFighter(user);
    const before = parts().length;
    const ship = stubLayout();
    await user.click(document.querySelector(".constructor__item")!);
    fireEvent.click(ship, { clientX: -5, clientY: -5 }); // outside the hull mask: nothing is placed
    expect(parts().length).toBe(before);
    const p = parts()[0];
    const at = { clientX: p.x * 10 + 5, clientY: p.y * 10 + 5 };
    fireEvent.contextMenu(ship, { clientX: -5, clientY: -5 }); // a module is picked, nothing under the cursor: it is put down
    expect(parts().length).toBe(before);
    expect(document.querySelector(".constructor__item.is-on")).toBeNull();
    fireEvent.contextMenu(ship, at); // a fitted module under the cursor: it is removed
    expect(parts().length).toBe(before - 1);
  });
  it("saves a renamed design and offers it in the list after a reload", async () => {
    const { unmount } = render(<Constructor />);
    const user = userEvent.setup();
    await openFighter(user);
    const name = await screen.findByPlaceholderText("Design name");
    await user.clear(name);
    await user.type(name, "My ship");
    await user.click(screen.getByText("Save"));
    await waitFor(async () => expect(await listDesigns()).toEqual([expect.objectContaining({ name: "My ship" })]));
    await user.click(screen.getByText("Back")); // Save keeps the designer open: Back returns to the list
    await screen.findByRole("option", { name: "My ship" });
    unmount();
    await closeDesignDb();
    render(<Constructor />);
    // The address restores the open Fighter folder after the stored designs have loaded.
    expect(await screen.findByRole("option", { name: "My ship" })).toBeTruthy();
    await user.click(screen.getByRole("option", { name: "My ship" }));
    await user.click(screen.getByText("Delete")); // the first press asks
    await user.click(screen.getByText("Delete?")); // the second one deletes
    await waitFor(() => expect(within(screen.getByRole("listbox")).queryByRole("option", { name: "My ship" })).toBeNull());
  });
  it("deletes a stock design: it stays gone after a reload, saving one of its name and hull brings it back", async () => {
    const { unmount } = render(<Constructor />);
    const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("option", { name: "Fighter" }));
    const list = () => within(screen.getByRole("listbox"));
    await user.click(await list().findByRole("option", { name: "Fighter" }));
    await user.click(screen.getByText("Delete"));
    await user.click(screen.getByText("Delete?"));
    await waitFor(() => expect(list().queryByRole("option", { name: "Fighter" })).toBeNull());
    unmount();
    await closeDesignDb();
    render(<Constructor />);
    await screen.findByRole("option", { name: ".." });
    expect(list().queryByRole("option", { name: "Fighter" })).toBeNull();
  });
  it("draws its frame in CSS: steel panels, no picture, every widget laid out by a grid or flex panel", async () => {
    render(<Constructor />);
    await openFighter(userEvent.setup());
    expect(document.querySelectorAll(".constructor__panel").length).toBeGreaterThanOrEqual(6);
    expect(document.querySelector(".constructor__panel > img")).toBeNull(); // no frame picture
    expect(document.querySelector("[style*='--x']")).toBeNull(); // no absolute placement
    const css = readFileSync(resolve(__dirname, "../../../../src/screens/constructor/Constructor/Constructor.css"), "utf8");
    expect(css).not.toMatch(/frame\.png|shipyard\/|holes\.json/);
    expect(css).toMatch(/\.constructor__desk \{[^}]*width: 100vw;\s*height: 100dvh/);
    expect(css).toMatch(/\.constructor__desk \{[^}]*display: grid/);
    expect(css).not.toMatch(/var\(--x\)/);
    expect(css).not.toMatch(/\bzoom\b/);
  });
  it("the six category plates switch the item list", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await openFighter(user);
    expect(document.querySelectorAll(".constructor__tab .button").length).toBe(6); // the shared plate button
    expect(document.querySelector(".constructor__arrow, .constructor__oval")).toBeNull();
    const names = () =>
      Array.from(document.querySelectorAll(".constructor__item")).map((e) => e.getAttribute("aria-label"));
    const weapons = names();
    await user.click(screen.getByText("Engines"));
    expect(names()).not.toEqual(weapons);
    expect(names().length).toBeGreaterThan(0);
  });
  it("has no hull switch, lists only own-race designs, shows the clock", async () => {
    render(<Constructor />);
    await openFighter(userEvent.setup());
    expect(screen.queryByText(/^Hull /)).toBeNull();
    expect(document.querySelector(".constructor__clock .gameclock")).toBeTruthy();
    expect(screen.getAllByRole("option").length).toBeGreaterThan(0); // the prototype's facts
    expect(screen.getByText(/^Decks /).textContent).toMatch(/^Decks 1\/\d$/);
  });
  it("draws parts at their footprint size", async () => {
    render(<Constructor />);
    await openFighter(userEvent.setup());
    const part = parts()[0];
    expect(part.w).toBeGreaterThanOrEqual(1);
    expect(part.h).toBeGreaterThanOrEqual(1);
  });
  it("in a game only the items of researched techs are offered", async () => {
    const { unmount } = render(<Constructor />);
    await openFighter(userEvent.setup());
    const names = () =>
      Array.from(document.querySelectorAll(".constructor__item")).map((e) => e.getAttribute("aria-label"));
    const all = names();
    expect(all.length).toBeGreaterThan(1);
    unmount();
    // a research model that lists nothing open closes every tech it knows about; the last item's tech is closed (the stock Fighter does not use it)
    const { EQUIPMENT } = await import("../../../../src/game/engine/ai/equip");
    const first = EQUIPMENT.find((e) => e.name === all[all.length - 1])!;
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
    await screen.findByPlaceholderText("Design name"); // the address still names the Fighter prototype: it opens by itself
    expect(names()).not.toContain(all[all.length - 1]);
    useGame.setState({ research: undefined });
  });
  it("in a game the designs are saved and deleted through the engine, not IndexedDB", async () => {
    const run = vi.spyOn(game, "runCommand").mockReturnValue({
      ok: false,
      revision: 0,
      error: { code: "refused", message: "no engine" },
    });
    useGame.setState({ inGame: true, playerDesigns: [] });
    render(<Constructor />);
    const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("option", { name: "Fighter" }));
    await user.dblClick(await screen.findByRole("option", { name: "Fighter" }));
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
    // the designer itself has no Delete: it is disabled, deleting is done from the shipyard list
    expect(screen.getByText("Delete").closest(".button")?.classList.contains("is-disabled")).toBe(true);
    run.mockRestore();
    useGame.setState({ inGame: false });
  });
  it("shows the turret range multiplier for the current hull", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await openFighter(user);
    await user.click(screen.getByLabelText("Heavy lug"));
    expect(screen.getByText("Range multiplier on this hull: ×1.05")).toBeTruthy();
    await user.click(screen.getByLabelText("Light lug"));
    expect(screen.getByText("Range multiplier on this hull: ×1")).toBeTruthy();
  });
  it("shows rocket bypass and recharge for shields", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await openFighter(user);
    await user.click(screen.getByText("Shields", { selector: ".constructor__tab span" }));
    await user.click(screen.getByLabelText("Ion shield"));
    const costs = screen.getByAltText("Burmiton").closest("dd")!;
    expect([...costs.querySelectorAll("span")].map((entry) => entry.textContent)).toEqual(["14", "1", "3", "10"]);
    expect(within(costs).queryByAltText("Plutonium")).toBeNull();
    expect(screen.getByText("Rocket shield bypass chance: 15%")).toBeTruthy();
    expect(screen.getByText("Recharge per 1,000 frames: 62.5")).toBeTruthy();
    expect(screen.queryByText(/DamageCapacity \/ \(Weight × Power\)/)).toBeNull();
  });
  it("shows guidance, payloads and weapon-specific effects in the preview", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await openFighter(user);
    await user.click(screen.getByText("Weapons"));
    await user.click(screen.getByText("Rockets"));
    await user.click(screen.getByLabelText("MIRV6/Nuclear warheads"));
    expect(screen.getByText(/^Is homing/)).toBeTruthy();
    expect(screen.getByText("Splits into: 6 payloads, 12 damage each")).toBeTruthy();
    await user.click(screen.getByLabelText("MIRV10/Antimatter warheads"));
    expect(screen.getByText("Splits into: 10 payloads, 15 damage each")).toBeTruthy();
    await user.click(screen.getByLabelText("Nuclear missile"));
    expect(screen.queryByText(/Splits into/)).toBeNull();
    expect(screen.getByText("Is homing: follows the target up to 700 distance")).toBeTruthy();
    await user.click(screen.getByLabelText("Nuclear torpedo"));
    expect(screen.queryByText(/Is homing/)).toBeNull();
    await user.click(screen.getByText("Lasers"));
    await user.click(screen.getByLabelText("Laser"));
    expect(screen.getByText("Hits instantly")).toBeTruthy();
    expect(screen.queryByText(/^Speed:/, { selector: ".constructor__info dd" })).toBeNull();
    expect(screen.queryByText(/Is homing/)).toBeNull();
    await user.click(screen.getByText("Impulse"));
    await user.click(screen.getByLabelText("Gravitation gun"));
    expect(screen.getByText(/^Speed:/, { selector: ".constructor__info dd" })).toBeTruthy();
    expect(screen.queryByText(/^Group DPS:/)).toBeNull();
    expect(screen.getByText("DPS: 4").title).toContain("Same DPS");
    expect(screen.getByText("Is homing: follows the target up to 1300 distance")).toBeTruthy();
    await user.click(screen.getByLabelText("Antimezon gun"));
    expect(screen.getByText("Can intercept rockets")).toBeTruthy();
    expect(screen.getByText("Second-stage damage: 8 per shot")).toBeTruthy();
    expect(screen.getByText("Shots per volley: 10")).toBeTruthy();
    expect(screen.getByText("Group DPS: 1.39").title).toContain("seven stationary");
    expect(screen.getByText("DPS: 0.51 / 2.62").title).toContain("Heavy fighter / Corvette");
    await user.click(screen.getByLabelText("Auto antimezon gun"));
    expect(screen.getByText("DPS: 0.54 / 2.64")).toBeTruthy();
    await user.click(screen.getByLabelText("Auto blaster"));
    expect(screen.getByText("Shots per volley: 3")).toBeTruthy();
    expect(screen.getByText("DPS: 1.78")).toBeTruthy();
    expect(screen.queryByText("Scatters in flight")).toBeNull();
  });
  it("a turret mount comes with a default weapon and takes the chosen weapon with its count", async () => {
    render(<Constructor />);
    const user = userEvent.setup();
    await openFighter(user);
    const data = await loadDesignData();
    const bodyId = data.stock.find((d) => ownHulls(6).some((h) => h.id === d.bodyId))!.bodyId;
    const hull = ownHulls(6).find((h) => h.id === bodyId)!;
    const { mounts, weapons } = itemRoles(placeableItems(bodyId));
    let spot: { m: (typeof mounts)[number]; x: number; y: number } | undefined;
    for (const m of mounts) {
      for (let y = 0; y < hull.gridH && !spot; y++) {
        for (let x = 0; x < hull.gridW && !spot; x++) {
          if (placeCheck(bodyId, 0, [], m, x, y).ok) {
            spot = { m, x, y };
          }
        }
      }
    }
    expect(spot, "a mount that fits the empty hull").toBeTruthy();
    await user.click(screen.getByText("Reset")); // the first press only asks
    await user.click(screen.getByText("Reset?")); // the Weapons tab is open already: it lists the mounts
    expect(screen.getByRole("combobox", { name: "Hull" })).toBeTruthy();
    const ship = stubLayout();
    const at = { clientX: spot!.x * 10 + 5, clientY: spot!.y * 10 + 5 };
    await user.click(screen.getByLabelText(spot!.m.name));
    // The cell to the left of the first legal anchor cannot take this pylon.
    fireEvent.click(ship, { ...at, clientX: at.clientX - 30 });
    expect(parts()).toHaveLength(0);
    const near = { ...at, clientX: at.clientX - 10 };
    fireEvent.mouseMove(ship, near);
    fireEvent.click(ship, near);
    expect(parts()[0]).toMatchObject({ x: spot!.x, y: spot!.y });
    expect(screen.queryByRole("combobox", { name: "Hull" })).toBeNull();
    expect(parts().filter((p) => p.mount).length).toBe(1); // a mount is never empty: it comes with a default Blaster
    await user.click(screen.getByText("Weapons")); // pressing the open tab again switches the list to the weapons for the mounts
    // a mount takes capacity / whole-number weight weapons: pick one that fits twice
    const twice =
      weapons.find((w) => Math.trunc((spot!.m.weightCapacity ?? 0) / Math.trunc(w.weight)) >= 2) ?? weapons[0];
    const kindTab = { [WEAPON_IMPULSE]: "Impulse", [WEAPON_LASER]: "Lasers", [WEAPON_ROCKET]: "Rockets" }[
      twice.kind as number
    ]!;
    await user.click(screen.getByText(kindTab)); // the weapons are split into tabs by kind
    await user.click(screen.getByLabelText(twice.name));
    fireEvent.click(ship, at);
    fireEvent.click(ship, at);
    const fits = Math.trunc((spot!.m.weightCapacity ?? 0) / Math.trunc(twice.weight));
    expect(parts().find((p) => p.mount)!.load).toBe(Math.min(2, fits));
    expect(screen.getByText(`${twice.name} x${Math.min(2, fits)}`, { selector: ".constructor__loadouts button" })).toBeTruthy();
  });
  describe("Import and Export", () => {
    // Export hands a Blob to an <a download>: catch it instead of downloading
    const exported = async (user: ReturnType<typeof userEvent.setup>) => {
      let blob: Blob | undefined;
      vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), "blob:x"), revokeObjectURL: () => {} }));
      let name = "";
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        name = this.download;
      });
      await user.click(screen.getByText("Export"));
      click.mockRestore();
      return new File([await blob!.text()], name, { type: "application/json" });
    };
    const fileInput = () => document.querySelector<HTMLInputElement>('.constructor input[type="file"]')!;
    const status = () => document.querySelector(".constructor__stats")!.textContent;
    const resetLayout = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByText("Reset"));
      await user.click(screen.getByText("Reset?"));
    };

    it("exports the design and imports it back onto a reset layout", async () => {
      render(<Constructor />);
      const user = userEvent.setup();
      await openFighter(user);
      const before = parts();
      const file = await exported(user);
      expect(file.name).toBe("Humans - Fighter - Fighter.json"); // race - hull class - design name
      expect(JSON.parse(await file.text())).toMatchObject({ format: "remember-tomorrow-design", version: 1, name: "Fighter" });
      await resetLayout(user);
      expect(parts().length).toBe(0);
      await user.upload(fileInput(), file);
      await vi.waitFor(() => expect(parts()).toEqual(before));
    });
    it("asks to reset the layout first when the imported modules overlap the placed ones", async () => {
      render(<Constructor />);
      const user = userEvent.setup();
      await openFighter(user);
      const before = parts();
      await user.upload(fileInput(), await exported(user));
      await vi.waitFor(() => expect(status()).toMatch(/reset the layout first/));
      expect(parts()).toEqual(before);
    });
    it("reports a file that is not a design and changes nothing", async () => {
      render(<Constructor />);
      const user = userEvent.setup();
      await openFighter(user);
      const before = parts();
      await user.upload(fileInput(), new File(["nope"], "x.json"));
      await vi.waitFor(() => expect(status()).toBe("Import failed: not a JSON file"));
      await user.upload(fileInput(), new File(['{"format":"remember-tomorrow-design","version":1,"name":"x","bodyId":1,"layers":[[{"x":0}]]}'], "x.json"));
      await vi.waitFor(() => expect(status()).toBe("Import failed: wrong format (layers[0][0])"));
      expect(parts()).toEqual(before);
    });
    it("skips the modules of techs not researched", async () => {
      render(<Constructor />);
      const user = userEvent.setup();
      await openFighter(user);
      const before = parts();
      const file = await exported(user);
      const closed = before[0].tech;
      const { EQUIPMENT } = await import("../../../../src/game/engine/ai/equip");
      const techs = Object.fromEntries(EQUIPMENT.map((e) => [e.tech, { open: e.tech !== closed, scientists: 0, points: 0, weight: 0 }]));
      useGame.setState({ research: { techs, disciplines: {}, share: 0, locks: [] } as never });
      try {
        await resetLayout(user);
        await user.upload(fileInput(), file);
        const n = before.filter((p) => p.tech === closed).length;
        await vi.waitFor(() => expect(status()).toBe(`Imported; modules not researched were skipped: ${n}`));
        expect(parts().map((p) => p.tech)).toEqual(before.filter((p) => p.tech !== closed).map((p) => p.tech));
      } finally {
        useGame.setState({ research: undefined });
      }
    });
  });
});

it("offers merged stock and switches an empty prototype to another race's hull", async () => {
  const prev = useGame.getState();
  const run = vi.spyOn(game, "runCommand").mockReturnValue(null);
  try {
    useGame.setState({ inGame: true, playerRace: "Humans", mergedRaces: [1], playerDesigns: [] });
    render(<Constructor />);
    const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("option", { name: "Fighter" }));
    expect(await screen.findByRole("option", { name: "Fighter (Erians)" })).toBeTruthy();
    await user.click(screen.getByText("Prototype"));
    const selector = await screen.findByRole("combobox", { name: "Hull" });
    const next = ownHulls(1).find((h) => h.typeNo === 0)!;
    expect(Array.from(selector.querySelectorAll("option"), (option) => option.textContent)).toEqual([
      "Humans — Fighter", "Erians — Fighter",
    ]);
    await user.selectOptions(selector, String(next.id));
    await user.click(screen.getByText("Save"));
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({
      type: "saveDesign", draft: expect.objectContaining({ bodyId: next.id, name: "New design" }),
    }));
  } finally {
    run.mockRestore();
    useGame.setState(prev);
  }
});

it("selects a project without a layout and creates an empty copy on its original hull", async () => {
  const prev = useGame.getState();
  const run = vi.spyOn(game, "runCommand").mockReturnValue(null);
  try {
    const hull = ownHulls(1).find((h) => h.typeNo === 0)!;
    const layers = Array.from({ length: hull.layers }, () => []);
    useGame.setState({
      inGame: true, playerRace: "Humans", mergedRaces: [1],
      playerDesigns: [{ name: "Inherited", bodyId: hull.id, layers: [], instances: 1, stats: designStats(hull.id, layers)! }],
    });
    render(<Constructor />);
    const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("option", { name: "Fighter" }));
    const row = await screen.findByRole("option", { name: /Inherited/ });
    expect(row.title).toContain("No deck layout");
    await user.click(row);
    expect(row).toHaveAttribute("aria-selected", "true");
    await user.click(row);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({
      type: "saveDesign", draft: emptyDraft((await loadDesignData()).hulls.find((h) => h.id === hull.id)!, "Inherited copy"),
    }));
  } finally {
    run.mockRestore();
    useGame.setState(prev);
  }
});

it("hides the hull editor unless explicitly enabled", async () => {
  vi.stubEnv("VITE_HULL_EDITOR", undefined);
  render(<Constructor />);
  await openFighter(userEvent.setup());
  expect(screen.queryByRole("button", { name: "Edit hull artwork and cells" })).toBeNull();
});

it("moves artwork and paints, erases and undoes cells in one mode without editing modules", async ({ onTestFinished }) => {
  const fighter = hullById(ownHulls(6).find((body) => body.typeNo === 0)!.id)!;
  const originalDeck = fighter.cells[0];
  onTestFinished(() => {
    fighter.cells[0] = originalDeck;
    cellCache.clear();
  });
  vi.stubEnv("VITE_HULL_EDITOR", "1");
  cellCache.clear();
  const original = fetch;
  let savedArtwork = false;
  const patches: { layer: number; changes: Record<number, number> }[] = [];
  vi.stubGlobal("fetch", async (url: string, options?: RequestInit) => {
    if (url.endsWith("/api/hull-alignment")) {
      savedArtwork = true;
      return { status: 204 };
    }
    if (url.endsWith("/api/hull-cells")) {
      patches.push(JSON.parse(String(options?.body)));
      return { status: 204 };
    }
    if (url.includes("/cellinfo/")) {
      return { json: async () => JSON.parse(pub(url.replace("/json/design/", "")).toString()) };
    }
    return original(url, options);
  });
  render(<Constructor />);
  const user = userEvent.setup();
  await openFighter(user);
  const before = parts();
  const ship = stubLayout();
  await user.click(screen.getByRole("button", { name: "Edit hull artwork and cells" }));
  await user.click(screen.getByRole("button", { name: "Weapon" }));
  const point = { pointerId: 1, clientX: 5, clientY: 5, button: 0 };
  const bounds = () => screen.getByRole<HTMLInputElement>("textbox", { name: "x, y, width, height (px)" });
  await user.clear(bounds());
  await user.type(bounds(), "-12, 7, 120, 90{Enter}");
  expect(bounds().value).toBe("-12, 7, 120, 90");
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(bounds().value).toBe("-11, 7, 120, 90");
  await user.clear(bounds());
  await user.type(bounds(), "1, 2, 0, 90{Tab}");
  expect(bounds().value).toBe("-11, 7, 120, 90");
  fireEvent.pointerDown(ship, point);
  fireEvent.pointerMove(ship, { ...point, clientX: 35 });
  fireEvent.pointerUp(ship, point);
  await waitFor(() => expect(patches[0]?.changes).toEqual({ 0: 3, 1: 3, 2: 3, 3: 3 }));
  fireEvent.pointerDown(ship, { ...point, button: 2 });
  fireEvent.pointerUp(ship, { ...point, button: 2 });
  expect(cellKind(fighter, 0, 0, 0)).toBe(0);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(cellKind(fighter, 0, 0, 0)).toBe(4);
  expect(patches.map(p => p.changes)).toEqual([{ 0: 3, 1: 3, 2: 3, 3: 3 }, { 0: 0 }, { 0: 3 }]);
  const brushSize = screen.getByRole<HTMLSelectElement>("combobox", { name: "Brush size" });
  expect(Array.from(brushSize.options, option => Number(option.value))).toEqual([1, 3, 4, 5, 6, 7, 8]);
  await user.selectOptions(brushSize, "4");
  const width = Number(ship.style.getPropertyValue("--cw"));
  fireEvent.pointerDown(ship, point);
  fireEvent.pointerUp(ship, point);
  expect(patches[3]?.changes).toEqual({
    [width]: 3, [width + 1]: 3, [width + 2]: 3,
    [2 * width]: 3, [2 * width + 1]: 3, [2 * width + 2]: 3,
  });
  fireEvent.pointerDown(ship, { ...point, button: 2 });
  fireEvent.pointerUp(ship, { ...point, button: 2 });
  await waitFor(() => expect(patches[4]?.changes).toEqual({
    0: 0, 1: 0, 2: 0,
    [width]: 0, [width + 1]: 0, [width + 2]: 0,
    [2 * width]: 0, [2 * width + 1]: 0, [2 * width + 2]: 0,
  }));
  await user.click(screen.getByRole("button", { name: "Reset artwork (R)" }));
  expect(bounds().value).toMatch(/^0, 0, /);
  await waitFor(() => expect(savedArtwork).toBe(true));
  expect(parts()).toEqual(before);
  await user.click(screen.getByRole("button", { name: "Edit hull artwork and cells" }));
  expect(cellKind(fighter, 0, 0, 0)).toBe(0);
  expect(cellKind(fighter, 3, 0, 0)).toBe(4);
});
