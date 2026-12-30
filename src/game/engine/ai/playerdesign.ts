// The local player's own ship designs (Constructor drafts) as engine designs. The stats come from the design record build at the end of 00406240
// (buildRecord: weight, health, shields, speed, turret slots -> attack / defence, resource costs, capacity), applied to the draft's items instead of the AI's picks.
// Not in the native table DAT_005e13a0 (that is the AI's race table); the project window's ship picker lists g.playerDesigns after the race table entries.
import { BODY_TABLE, type BodyData } from "./bodyTable";
import { buildRecord } from "./createDesign";
import { insertItem, type DesignList } from "./designList";
import { EQUIPMENT, type EquipItem } from "./equip";
import { EMPIRE_RACES } from "../races";
import { DESIGNS_PER_RACE, toShipDesign } from "./designs";
import type { Galaxy, ShipDesign, ShipGroup } from "./model";
import { autoLayout, availabilityOf, recordOfDecks, validateDecks, withArmour, type PlacedItem } from "./designeditor";
import { isShipOrderType } from "../economy/itemTypes";

/** What the Constructor stores (game/ships/designData.ts Draft): the hull body id and, per deck, the fitted items by tech id + hull class. */
export type DesignDraft = {
  name: string;
  bodyId: number;
  layers: PlacedItem[][];
};

export type DraftResult = { ok: true; design: ShipDesign } | { ok: false; message: string };

const ofItem = (tech: string, forClass: number): EquipItem | undefined =>
  EQUIPMENT.find((e) => e.tech === tech && e.forClass === forClass);

const REASONS: Record<string, string> = {
  "unknown-hull": "no such hull",
  "unknown-item": "unknown item",
  "wrong-layer": "the deck count does not match the hull",
  outside: "an item is outside the hull",
  overlap: "items overlap",
  "wrong-cell": "an item is on a cell it does not fit",
  "wrong-class": "an item does not fit the hull class",
  "not-available": "an item is not researched",
  "bad-weapon": "a turret needs 1 to 5 weapons of its class",
};

/** Build the engine design of a draft (does not store it). The body must be one of the race's (the player's by default) unless `anyRace` (AI overrides: the hull may be any race's). */
export type DraftOptions = { race?: number; type?: number; anyRace?: boolean };

export const designFromDraft = (g: Galaxy, draft: DesignDraft, opts: DraftOptions = {}): DraftResult => {
  const race = opts.race ?? g.player;
  const mode = g.aiSkill; // the design mode byte DAT_004dd17f
  const name = draft.name.trim();
  if (name === "") {
    return { ok: false, message: "the design has no name" };
  }
  const body: BodyData | undefined = BODY_TABLE.find((b): b is BodyData => b !== null && b.id === draft.bodyId);
  if (!body || (!opts.anyRace && body.race !== race)) {
    return { ok: false, message: `no hull ${draft.bodyId} for the race` };
  }
  if (draft.layers.length !== body.layers) {
    return {
      ok: false,
      message: `hull ${draft.bodyId} has ${body.layers} decks`,
    };
  }
  const checked = validateDecks(body.id, draft.layers); // the editor's placement rules; the AI may use any researched or not item
  if (!checked.ok) {
    return {
      ok: false,
      message: `${REASONS[checked.reason] ?? checked.reason} (deck ${checked.layer + 1}, item ${checked.index + 1})`,
    };
  }
  const L: DesignList = { head: null };
  const env = { mode, items: EQUIPMENT, fit: () => 1, available: () => true };
  for (const layer of draft.layers) {
    for (const i of layer) {
      const item = ofItem(i.tech, i.forClass);
      if (!item) {
        return {
          ok: false,
          message: `unknown item ${i.tech} for class ${i.forClass}`,
        };
      }
      if (item.forClass !== body.class) {
        return {
          ok: false,
          message: `${item.name} does not fit hull class ${body.class}`,
        };
      }
      insertItem(env, L, item, body);
    }
  }
  const rec = buildRecord(
    { mode },
    {
      type: opts.type ?? 0,
      id: g.nextDesignId++,
      name,
      race,
      size: body.typeNo,
      body,
      w: body,
      L,
      range: g.linkStats.min + g.linkStats.max,
      large: body.typeNo > 8,
      cls: body.class,
      budgetEngines: 0,
      gen: 0,
    },
  );
  return { ok: true, design: { ...toShipDesign(rec), bodyId: body.id } }; // a ship order's item type is bodyId + 1000 (004234c0)
};

/** The player's design of a Constructor draft, checked by the editor rules (designeditor.ts): the hull is the player race's, every item placed legally and researched. Does not store it. */
export const playerDesignFromDraft = (g: Galaxy, draft: DesignDraft): DraftResult => {
  const name = draft.name.trim();
  if (name === "") {
    return { ok: false, message: "the design has no name" };
  }
  const body = BODY_TABLE.find((b): b is BodyData => b !== null && b.id === draft.bodyId);
  if (!body || (body.race !== g.player && !g.mergedRaces?.includes(body.race))) {
    return { ok: false, message: `no hull ${draft.bodyId} for the race` };
  }
  const checked = validateDecks(body.id, draft.layers, availabilityOf(g, g.player));
  if (!checked.ok) {
    return {
      ok: false,
      message: `${REASONS[checked.reason] ?? checked.reason} (deck ${checked.layer + 1}, item ${checked.index + 1})`,
    };
  }
  const made = recordOfDecks(
    body.id,
    draft.layers,
    g.aiSkill,
    g.linkStats.min + g.linkStats.max,
    g.nextDesignId++,
    name,
  );
  if (made === null) {
    return { ok: false, message: "the design cannot be built" };
  }
  return {
    ok: true,
    design: {
      ...toShipDesign(made.rec),
      bodyId: body.id,
      layout: structuredClone(draft.layers),
    },
  };
};

/** The player's ship groups (in fleets, escorts included) and queued ship orders of a design name. By name: the player's ships may carry the race table's
 *  design of the same name (a native save, the ship picker's race entries), and the player sees them as one project. */
export const designInstanceCounts = (g: Galaxy): Map<string, number> => {
  const counts = new Map<string, number>();
  const add = (name: string) => {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  const visit = (groups: ShipGroup[]) => {
    for (const group of groups) {
      add(group.design.name);
      visit(group.children);
    }
  };
  for (const fleet of g.fleets) {
    if (fleet.owner === g.player) {
      visit(fleet.groups);
    }
  }
  for (const planet of g.planets) {
    if (planet.owner !== g.player) {
      continue;
    }
    for (const item of planet.items) {
      const name = item.ship?.design.name ?? item.shipName;
      if (isShipOrderType(item.type) && name != null) {
        add(name);
      }
    }
  }
  return counts;
};

export const designInstances = (g: Galaxy, name: string): number => designInstanceCounts(g).get(name) ?? 0;

/** Store (or replace by name) a draft as a player design. */
export const addPlayerDesign = (g: Galaxy, draft: DesignDraft): DraftResult => {
  // a design that ships were built (or queued) from is fixed: it can be copied, never changed
  if (designInstances(g, draft.name.trim()) > 0) {
    return { ok: false, message: "ships of this design exist: it cannot be changed, make a prototype copy" };
  }
  const made = playerDesignFromDraft(g, draft);
  if (!made.ok) {
    return made;
  }
  const list = (g.playerDesigns ??= []);
  const at = list.findIndex((d) => d.name === made.design.name);
  if (at >= 0) {
    list[at] = made.design;
  } else {
    list.push(made.design);
  }
  return made;
};

/** An item of a design file record (public/json/design/default.json, game/ships/designs.ts DesignItem): what the engine reads. */
type ItemRefJson = { tech: string; forClass: number };
export type NativeDesignItemJson = { x: number; y: number; ref: ItemRefJson; turret?: { ref: ItemRefJson; flag: number } | null };
/** A design file record as a Constructor draft: a turret mount keeps the weapon it carries, the native flag is how many of it. */
export const draftOfNative = (name: string, bodyId: number, layers: readonly (readonly NativeDesignItemJson[])[]): DesignDraft => ({
  name,
  bodyId,
  layers: layers.map((l) =>
    l.map((i) => ({
      x: i.x,
      y: i.y,
      tech: i.ref.tech,
      forClass: i.ref.forClass,
      ...(i.turret
        ? { turret: { weapon: { tech: i.turret.ref.tech, forClass: i.turret.ref.forClass }, count: i.turret.flag } }
        : {}),
    })),
  ),
});

/** The stock designs (game/DEFAULT.DS, public/json/design/default.json: four per race) as Constructor drafts, armour added as the Constructor shows them.
 * Filled by setEngineData (engine/data.ts). */
export const STOCK_DRAFTS: DesignDraft[] = [];
export const setStockDesigns = (
  designs: readonly { name: string; bodyId: number; layers: NativeDesignItemJson[][] }[],
): void => {
  STOCK_DRAFTS.splice(0, STOCK_DRAFTS.length, ...designs.map((d) => withArmour(draftOfNative(d.name, d.bodyId, d.layers))));
};

// Stock names repeat across races, while player projects are keyed by name.
export const stockForPlayer = (stock: DesignDraft[], player: number): DesignDraft[] =>
  stock.map((d) => {
    const race = BODY_TABLE.find((b) => b?.id === d.bodyId)?.race;
    return race === undefined || race === player ? d : { ...d, name: `${d.name} (${EMPIRE_RACES[race]})` };
  });

/** A new game: the player's race's stock designs become player designs, so the project window's ship picker lists them as the Constructor does.
 * A stock design the player cannot build yet (an item not researched) is left out; the Constructor still shows it and saving it there adds it. */
export const seedStockDesigns = (g: Galaxy, race = g.player, onlyBodyId?: number): void => {
  for (const draft of stockForPlayer(STOCK_DRAFTS, g.player)) {
    if ((onlyBodyId !== undefined && draft.bodyId !== onlyBodyId) || g.hiddenStockDesigns?.includes(`${draft.bodyId}/${draft.name}`)) {
      continue;
    }
    const body = BODY_TABLE.find((b) => b !== null && b.id === draft.bodyId);
    if (body?.race === race && !(g.playerDesigns ?? []).some((d) => d.name === draft.name)) {
      addPlayerDesign(g, structuredClone(draft) as DesignDraft);
    }
  }
};

/** The draft of an engine design (the editor's starting point): a Constructor design keeps its layout, any other gets a legal one from `autoLayout`; null when the hull is unknown or the items do not fit. */
export const draftOf = (d: ShipDesign): DesignDraft | null => {
  const body = BODY_TABLE.find((b): b is BodyData => b !== null && b.id === d.bodyId);
  if (!body || !d.items) {
    return null;
  }
  const layers = d.layout ? structuredClone(d.layout) : autoLayout(body.id, d.items);
  return layers === null ? null : { name: d.name, bodyId: body.id, layers };
};

export const inheritDesigns = (g: Galaxy, race: number): void => {
  const merged = (g.mergedRaces ??= []);
  if (merged.includes(race)) {
    return;
  }
  merged.push(race);
  seedStockDesigns(g, race);
  const list = (g.playerDesigns ??= []);
  const names = new Set(list.map((d) => d.name));
  const start = race * DESIGNS_PER_RACE;
  for (const design of new Set(g.designs.slice(start, start + DESIGNS_PER_RACE))) {
    if (!design || design.bodyId === undefined) {
      continue;
    }
    const base = design.name || EMPIRE_RACES[race];
    let name = base;
    for (let i = 2; names.has(name); i++) {
      name = `${base} ${i}`;
    }
    names.add(name);
    list.push({
      ...design,
      id: g.nextDesignId++,
      refs: 0,
      name,
      // Zero decks marks a buildable project whose equipment could not be laid out for editing.
      layout: design.layout ?? draftOf(design)?.layers ?? [],
    });
  }
};
