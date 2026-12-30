import { makeShipDesign, makeShipGroup } from "../../helpers/ships";
import { makeGalaxyScriptState } from "../../../src/game/engine/ai/scriptbind";
import { designIndex } from "../../../src/game/engine/ai/designs";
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
} from "../../../src/game/engine/ai/designeditor";
import { createEngine, restoreEngine } from "../../../src/game/engine/index";
import { STOCK_DRAFTS } from "../../../src/game/engine/ai/playerdesign";
import { SHIP_ORDER_TYPE } from "../../../src/game/engine/economy/itemTypes";
import { fuelOf } from "../../../src/game/engine/ai/equip";

/** The player race's stock designs (DEFAULT.DS) a new game starts with. */
const STOCK = ["Fighter", "Colonial", "Battle corvette", "Carrier"];

const scenario = () => new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")));
const start = () => {
  const e = createEngine({
    scenario: scenario(),
    seed: 3,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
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
  for (let y = 0; y < b.cliH; y++) {
    for (let x = 0; x < b.cliW; x++) {
      if (placeCheck(bodyId, 0, placed, { tech, forClass }, x, y).ok && ok(placed, x, y)) {
        return { x, y };
      }
    }
  }
  return null;
};

/** An engine and a generator of the first small hull the player can use, placed legally. */
const smallDesign = (g: ReturnType<typeof start>["g"]) => {
  const avail = availabilityOf(g, g.player);
  for (const h of ownHulls(g.player)) {
    const items = placeableItems(h.id, avail);
    const engine = items.find((i) => i.class === 2);
    const generator = items.find((i) => i.class === 3);
    if (!engine || !generator) {
      continue;
    }
    const placed: PlacedItem[] = [];
    for (const it of [generator, engine]) {
      const at = firstSpot(h.id, placed, it.tech, it.forClass, () => true);
      if (!at) {
        break;
      }
      placed.push({ ...at, tech: it.tech, forClass: it.forClass });
    }
    if (placed.length === 2) {
      return {
        hull: h,
        decks: Array.from({ length: h.layers }, (_, i) => (i === 0 ? placed : [])),
      };
    }
  }
  throw new Error("no small design for the player race");
};

describe("the player's Constructor designs in the engine", () => {
  it("saveDesign validates placement, stores the design and shows it in the snapshot", () => {
    const { e, g } = start();
    const { hull, decks } = smallDesign(g);
    expect(e.snapshot().playerDesigns.map((d) => d.name)).toEqual(STOCK);
    expect(
      e.dispatch({
        type: "saveDesign",
        draft: { name: "Mk1", bodyId: hull.id, layers: decks },
      }).ok,
    ).toBe(true);
    const view = e.snapshot().playerDesigns;
    expect(view.map((d) => d.name)).toEqual([...STOCK, "Mk1"]);
    const mk1 = view.find((d) => d.name === "Mk1")!;
    expect(mk1).toMatchObject({
      name: "Mk1",
      bodyId: hull.id,
      layers: decks,
    });
    expect(mk1.stats.engines).toBe(1);
    expect(mk1.stats.weight).toBeGreaterThan(0);
    expect(mk1.stats.problems).not.toContain("empty");
    // the same name replaces the design
    expect(
      e.dispatch({
        type: "saveDesign",
        draft: { name: "Mk1", bodyId: hull.id, layers: decks },
      }).ok,
    ).toBe(true);
    expect(e.snapshot().playerDesigns).toHaveLength(STOCK.length + 1);
  });

  it("ifMissing adds a design the game lacks and leaves the game's own design of that name as it is", () => {
    const { e, g } = start();
    const { hull, decks } = smallDesign(g);
    const corvette = () => e.snapshot().playerDesigns.find((d) => d.name === "Battle corvette")!;
    const before = corvette();
    // an outside-the-game Constructor copy of the stock name does not overwrite the game's design (each Economy open sends them all again)
    expect(e.dispatch({ type: "saveDesign", draft: { name: "Battle corvette", bodyId: hull.id, layers: decks }, ifMissing: true }).ok).toBe(true);
    expect(corvette()).toEqual(before);
    expect(e.dispatch({ type: "saveDesign", draft: { name: "Mk1", bodyId: hull.id, layers: decks }, ifMissing: true }).ok).toBe(true);
    expect(e.snapshot().playerDesigns.map((d) => d.name)).toEqual([...STOCK, "Mk1"]);
  });

  it("a turret weapon the player researched is accepted: the player's research is the one record the save checks", () => {
    const { e, g } = start();
    const stock = STOCK_DRAFTS.find((d) => hullById(d.bodyId)?.race === g.player && d.layers.flat().some((p) => p.turret))!;
    const layers = stock.layers.map((l) =>
      l.map((p) => (p.turret ? { ...p, turret: { weapon: { tech: "SCWBL2", forClass: p.turret.weapon.forClass }, count: 1 } } : p)),
    );
    const save = () => e.dispatch({ type: "saveDesign", draft: { name: "Heavy", bodyId: stock.bodyId, layers } });
    expect(save().ok).toBe(false); // Heavy blaster not researched yet
    g.playerResearch!.techs.SCWBL2.open = true; // the player researched it (the research the snapshot shows)
    expect(e.snapshot().research!.techs.SCWBL2.open).toBe(true);
    expect(save()).toMatchObject({ ok: true });
  });

  it("recovers a missing Human Fighter for duels on restore unless explicitly deleted", () => {
    const { e, g } = start();
    g.playerDesigns = g.playerDesigns!.filter((d) => d.bodyId !== 96);
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    const restored = back.debugGalaxy!()!;
    restored.designs[designIndex(1, 0, 1)] = makeShipDesign();
    const state = makeGalaxyScriptState(restored, {
      colonize: () => {},
      random: () => 0,
      duel: (first) => {
        expect(first).toMatchObject({ name: "Fighter", bodyId: 96 });
        return true;
      },
    });
    expect(state.startStrongestDesignBattle(1, () => {})).toBeNull();
    expect(back.dispatch({ type: "deleteDesign", name: "Fighter", bodyId: 96 }).ok).toBe(true);
    const again = restoreEngine(JSON.parse(JSON.stringify(back.save())));
    expect(again.snapshot().playerDesigns.some((d) => d.bodyId === 96)).toBe(false);
  });

  it("the restored game keeps one record of the player's research", () => {
    const { e } = start();
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    const g = back.debugGalaxy!()!;
    g.playerResearch!.techs.SCWBL2.open = true;
    expect(back.snapshot().research!.techs.SCWBL2.open).toBe(true);
  });

  it("a save from before the tanks set the range gets its designs' range back to their tanks' volume", () => {
    const { e, g } = start();
    const design = g.playerDesigns![0];
    design.items = Array.from({ length: 12 }, () => ({ tech: "SCCL0", forClass: 2 })); // 12 Fuel cell I: 12000
    design.range = 12861; // what a save made before d795d54 holds: the map's link-length sum
    const group = { kind: 1, state: 0, target: null, design, count: 1, modules: 0, range: 12861, owner: g.player, loaded: 0, children: [] };
    const fleet = { id: -1, name: "", groups: [group], star: null, dest: null, route: [], progress: 0, hopLength: 0, owner: g.player, owners: 0 };
    g.fleets.push(fleet as unknown as (typeof g.fleets)[number]);
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save()))).debugGalaxy!()!;
    expect(fuelOf(design.items)).toBe(12000);
    expect(back.playerDesigns![0].range).toBe(12000);
    const grp = back.fleets.find((f) => f.id === fleet.id)!.groups[0];
    expect(grp.design).toBe(back.playerDesigns![0]);
    expect(grp.range).toBe(12000);
  });

  it("a design ships were built from shows its instance count and cannot be changed; a copy can be saved", () => {
    const { e, g, planet } = start();
    const { hull, decks } = smallDesign(g);
    const save = (name: string) => e.dispatch({ type: "saveDesign", draft: { name, bodyId: hull.id, layers: decks } });
    expect(save("Mk1").ok).toBe(true);
    expect(e.snapshot().playerDesigns.find((d) => d.name === "Mk1")!.instances).toBe(0);
    // a fleet of the player's carries a group of a race table design of the same name, and a planet has one queued: both count
    const design = { ...g.playerDesigns!.find((d) => d.name === "Mk1")! }; // another object of the same name
    const group = { kind: 1, state: 0, target: null, design, count: 1, modules: 0, owner: g.player, loaded: 0, children: [] };
    g.fleets.push({ id: -1, name: "", groups: [group], star: null, dest: null, route: [], progress: 0, hopLength: 0, owner: g.player, owners: 0 } as unknown as (typeof g.fleets)[number]);
    planet.items.push({ type: SHIP_ORDER_TYPE + hull.id, shipName: "Mk1", costs: null } as (typeof planet.items)[number]);
    expect(e.snapshot().playerDesigns.find((d) => d.name === "Mk1")!.instances).toBe(2);
    expect(save("Mk1").ok).toBe(false);
    expect(save("Mk1 copy").ok).toBe(true);
    expect(e.snapshot().playerDesigns.find((d) => d.name === "Mk1 copy")!.instances).toBe(0);
  });

  it("a new game starts with the race's stock designs, listed in the ship picker without saving them first", () => {
    const { e, planet } = start();
    const view = e.snapshot().playerDesigns;
    expect(view.map((d) => d.name)).toEqual(STOCK);
    for (const d of view) {
      expect(d.stats.weight).toBeGreaterThan(0);
      expect(d.layers.flat().some((i) => i.tech === "SCAALU")).toBe(true); // the armour the Constructor shows them with
    }
    const labels = e.projectChoices!(planet.planetId, "ship").map((r) => r.label);
    for (const name of ["Fighter", "Colonial"]) {
      expect(labels).toContain(name); // small hulls: no orbital factory needed
    }
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(back.snapshot().playerDesigns.map((d) => d.name)).toEqual(STOCK); // a restored game does not add them twice
  });

  it("refuses illegal drafts and keeps the state", () => {
    const { e, g } = start();
    const { hull, decks } = smallDesign(g);
    const save = (layers: PlacedItem[][], bodyId = hull.id, name = "Bad") =>
      e.dispatch({ type: "saveDesign", draft: { name, bodyId, layers } });
    const overlap: PlacedItem[][] = [[decks[0][0], { ...decks[0][0] }], ...decks.slice(1)];
    expect(save(overlap).ok).toBe(false);
    expect(save([[{ ...decks[0][0], x: -1 }], ...decks.slice(1)]).ok).toBe(false); // outside
    expect(save([[{ tech: "NOPE", forClass: 1, x: 5, y: 5 }], ...decks.slice(1)]).ok).toBe(false);
    expect(save(decks.slice(1).length === 0 ? [...decks, []] : decks.slice(1)).ok).toBe(false); // wrong deck count
    const foreign = ownHulls(g.player === 0 ? 1 : 0)[0];
    expect(
      save(
        Array.from({ length: foreign.layers }, () => []),
        foreign.id,
      ).ok,
    ).toBe(false); // another race's hull
    expect(save(decks, hull.id, "  ").ok).toBe(false);
    expect(e.snapshot().playerDesigns.map((d) => d.name)).toEqual(STOCK);
  });

  it("an unresearched item is refused", () => {
    const { e, g } = start();
    const avail = availabilityOf(g, g.player);
    for (const h of ownHulls(g.player)) {
      const locked = placeableItems(h.id).find((i) => !avail(i) && i.class === 2);
      if (!locked) {
        continue;
      }
      const at = firstSpot(h.id, [], locked.tech, locked.forClass, () => true)!;
      const layers = Array.from({ length: h.layers }, (_, i) =>
        i === 0 ? [{ ...at, tech: locked.tech, forClass: locked.forClass }] : [],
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
    expect(e.planetQueue!(id)!.some((r) => r.ship && r.name.startsWith("Mk1"))).toBe(true);
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(back.snapshot().playerDesigns).toEqual(e.snapshot().playerDesigns);
    expect(back.projectChoices!(id, "ship").some((r) => r.label === "Mk1")).toBe(true);
    expect(e.dispatch({ type: "deleteDesign", name: "Mk1" }).ok).toBe(true);
    expect(e.snapshot().playerDesigns.map((d) => d.name)).toEqual(STOCK);
    expect(itemOf(decks[0][0])).toBeDefined();
  });

  it("a deleted stock design is hidden (kept in the save) until one of its name and hull is saved again", () => {
    const { e } = start();
    const stock = e.snapshot().playerDesigns.find((d) => d.name === "Battle corvette")!;
    expect(e.dispatch({ type: "deleteDesign", name: stock.name, bodyId: stock.bodyId }).ok).toBe(true);
    const key = `${stock.bodyId}/${stock.name}`;
    expect(e.snapshot().hiddenStockDesigns).toEqual([key]);
    expect(e.snapshot().playerDesigns.some((d) => d.name === stock.name)).toBe(false);
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(back.snapshot().hiddenStockDesigns).toEqual([key]);
    // the browser's designs joining the game do not bring it back
    const draft = { name: stock.name, bodyId: stock.bodyId, layers: stock.layers };
    expect(e.dispatch({ type: "saveDesign", draft, ifMissing: true }).ok).toBe(true);
    expect(e.snapshot().playerDesigns.some((d) => d.name === stock.name)).toBe(false);
    expect(e.dispatch({ type: "saveDesign", draft }).ok).toBe(true);
    expect(e.snapshot().hiddenStockDesigns).toEqual([]);
  });
});

it("a merger preserves same-name designs and unlocks the acquired hulls across saves", () => {
  const { e, g } = start();
  const hull = ownHulls(1)[0];
  const draft = { name: "Acquired hull", bodyId: hull.id, layers: Array.from({ length: hull.layers }, () => []) };
  expect(e.dispatch({ type: "saveDesign", draft }).ok).toBe(false);
  g.designs[designIndex(1, 0, 0)] = makeShipDesign({ name: "Fighter", bodyId: hull.id, items: [] });
  const script = makeGalaxyScriptState(g);
  script.reassignRace(1, g.player);
  script.reassignRace(1, g.player);
  const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
  expect(back.snapshot().mergedRaces).toEqual([1]);
  const designs = back.snapshot().playerDesigns;
  expect(designs.map((d) => d.name)).toEqual(expect.arrayContaining(["Fighter", "Fighter (Erians)", "Fighter 2"]));
  expect(designs.filter((d) => d.name === "Fighter 2")).toHaveLength(1);
  expect(back.dispatch({ type: "saveDesign", draft }).ok).toBe(true);
});

it("recovers transferred hulls from legacy saves only for departed races", () => {
  const { e, g } = start();
  delete g.mergedRaces;
  g.races[1].present = false;
  g.races[2].present = true;
  const groups = [1, 1, 2].map((race) =>
    makeShipGroup(makeShipDesign({ bodyId: ownHulls(race)[0].id }), { kind: 0x6f, owner: g.player }),
  );
  g.fleets.push({
    id: -1, name: "", groups, star: null, dest: null, route: [], progress: 0, hopLength: 0,
    owner: g.player, owners: new Set([g.player]),
  });
  const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
  expect(back.snapshot().mergedRaces).toEqual([1]);
  expect(back.snapshot().playerDesigns.some((d) => d.bodyId === groups[0].design.bodyId)).toBe(true);
  back.debugGalaxy!()!.races[2].present = false;
  const reloaded = restoreEngine(JSON.parse(JSON.stringify(back.save())));
  expect(reloaded.snapshot().mergedRaces).toEqual([1]);
});
