import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  availabilityOf,
  hullById,
  itemOf,
  ownHulls,
  placeCheck,
  placeableItems,
  type PlacedItem,
} from "./ai/designeditor";
import { createEngine, restoreEngine } from "./index";

const scenario = () =>
  new Uint8Array(
    readFileSync(resolve(__dirname, "../../../game/SCENARIO/KING.SCN")),
  );
const start = () => {
  const e = createEngine({
    scenario: scenario(),
    seed: 3,
    newGameTick: true,
    ai: true,
    playerRace: "Люди",
  });
  const g = e.debugGalaxy!()!;
  return { e, g, planet: g.planets.find((p) => p.owner === g.player)! };
};

/** The first legal cell of an item on the deck, scanning rows. */
const firstSpot = (
  bodyId: number,
  placed: PlacedItem[],
  tech: string,
  forClass: number,
  ok: (p: PlacedItem[], x: number, y: number) => boolean,
) => {
  const b = hullById(bodyId)!;
  for (let y = 0; y < b.cliH; y++)
    for (let x = 0; x < b.cliW; x++)
      if (
        placeCheck(bodyId, 0, placed, { tech, forClass }, x, y).ok &&
        ok(placed, x, y)
      )
        return { x, y };
  return null;
};

/** An engine and a generator of the first small hull the player can use, placed legally. */
const smallDesign = (g: ReturnType<typeof start>["g"]) => {
  const avail = availabilityOf(g, g.player);
  for (const h of ownHulls(g.player)) {
    const items = placeableItems(h.id, avail);
    const engine = items.find((i) => i.class === 2);
    const generator = items.find((i) => i.class === 3);
    if (!engine || !generator) continue;
    const placed: PlacedItem[] = [];
    for (const it of [generator, engine]) {
      const at = firstSpot(h.id, placed, it.tech, it.forClass, () => true);
      if (!at) break;
      placed.push({ ...at, tech: it.tech, forClass: it.forClass });
    }
    if (placed.length === 2)
      return {
        hull: h,
        decks: Array.from({ length: h.layers }, (_, i) =>
          i === 0 ? placed : [],
        ),
      };
  }
  throw new Error("no small design for the player race");
};

describe("the player's Constructor designs in the engine", () => {
  it("saveDesign validates placement, stores the design and shows it in the snapshot", () => {
    const { e, g } = start();
    const { hull, decks } = smallDesign(g);
    expect(e.snapshot().playerDesigns).toEqual([]);
    expect(
      e.dispatch({
        type: "saveDesign",
        draft: { name: "Mk1", bodyId: hull.id, layers: decks },
      }).ok,
    ).toBe(true);
    const view = e.snapshot().playerDesigns;
    expect(view).toHaveLength(1);
    expect(view[0]).toMatchObject({
      name: "Mk1",
      bodyId: hull.id,
      layers: decks,
    });
    expect(view[0].stats.engines).toBe(1);
    expect(view[0].stats.weight).toBeGreaterThan(0);
    expect(view[0].stats.problems).not.toContain("empty");
    // the same name replaces the design
    expect(
      e.dispatch({
        type: "saveDesign",
        draft: { name: "Mk1", bodyId: hull.id, layers: decks },
      }).ok,
    ).toBe(true);
    expect(e.snapshot().playerDesigns).toHaveLength(1);
  });

  it("refuses illegal drafts and keeps the state", () => {
    const { e, g } = start();
    const { hull, decks } = smallDesign(g);
    const save = (layers: PlacedItem[][], bodyId = hull.id, name = "Bad") =>
      e.dispatch({ type: "saveDesign", draft: { name, bodyId, layers } });
    const overlap: PlacedItem[][] = [
      [decks[0][0], { ...decks[0][0] }],
      ...decks.slice(1),
    ];
    expect(save(overlap).ok).toBe(false);
    expect(save([[{ ...decks[0][0], x: -1 }], ...decks.slice(1)]).ok).toBe(
      false,
    ); // outside
    expect(
      save([[{ tech: "NOPE", forClass: 1, x: 5, y: 5 }], ...decks.slice(1)]).ok,
    ).toBe(false);
    expect(
      save(decks.slice(1).length === 0 ? [...decks, []] : decks.slice(1)).ok,
    ).toBe(false); // wrong deck count
    const foreign = ownHulls(g.player === 0 ? 1 : 0)[0];
    expect(
      save(
        Array.from({ length: foreign.layers }, () => []),
        foreign.id,
      ).ok,
    ).toBe(false); // another race's hull
    expect(save(decks, hull.id, "  ").ok).toBe(false);
    expect(e.snapshot().playerDesigns).toEqual([]);
  });

  it("an unresearched item is refused", () => {
    const { e, g } = start();
    const avail = availabilityOf(g, g.player);
    for (const h of ownHulls(g.player)) {
      const locked = placeableItems(h.id).find(
        (i) => !avail(i) && i.class === 2,
      );
      if (!locked) continue;
      const at = firstSpot(h.id, [], locked.tech, locked.forClass, () => true)!;
      const layers = Array.from({ length: h.layers }, (_, i) =>
        i === 0
          ? [{ ...at, tech: locked.tech, forClass: locked.forClass }]
          : [],
      );
      expect(
        e.dispatch({
          type: "saveDesign",
          draft: { name: "Locked", bodyId: h.id, layers },
        }).ok,
      ).toBe(false);
      return;
    }
  });

  it("the design is in the ship picker, builds as a ship order, survives save / restore and delete", () => {
    const { e, g, planet } = start();
    const { hull, decks } = smallDesign(g);
    e.dispatch({
      type: "saveDesign",
      draft: { name: "Mk1", bodyId: hull.id, layers: decks },
    });
    const id = planet.planetId;
    const pick = e.projectChoices!(id, "ship").find((r) => r.label === "Mk1")!;
    expect(pick).toBeDefined();
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "ship",
        choice: pick.id,
      }).ok,
    ).toBe(true);
    expect(
      e.planetQueue!(id)!.some(
        (r) => r.ship && r.label.startsWith("Корабль Mk1"),
      ),
    ).toBe(true);
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(back.snapshot().playerDesigns).toEqual(e.snapshot().playerDesigns);
    expect(
      back.projectChoices!(id, "ship").some((r) => r.label === "Mk1"),
    ).toBe(true);
    expect(e.dispatch({ type: "deleteDesign", name: "Mk1" }).ok).toBe(true);
    expect(e.snapshot().playerDesigns).toEqual([]);
    expect(itemOf(decks[0][0])).toBeDefined();
  });
});
