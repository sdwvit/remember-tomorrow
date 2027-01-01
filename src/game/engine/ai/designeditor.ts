// Rules of the ship designer (Constructor) as pure functions: which hulls and items a race may use, whether an item can be put at a cell, and what a design adds up to.
// Placement follows 00408330 (design_footprint_all_ok) and 00408410 (design_footprint_any_overlap) on the cell kinds of 00421340 (fitmap.cellKind);
// the stats come from the record build of 00406240 (createDesign.buildRecord), the same one the AI uses.
// Armour is hull-wide (it has no place on the grid). A turret mount is placed by its footprint like any item (the stock designs do not use the hull's turret slots, those are the AI's)
// and carries one weapon type, 1..5 times. Unsure native rule: the AI's createDesign gives mounts the hull's fixed slots; whether the player's mounts need a slot-like position is not decoded.
import { BODY_TABLE, isStationaryHull, type BodyData } from "./bodyTable";
import { buildRecord, type DesignRecord } from "./createDesign";
import type { DesignList, Node } from "./designList";
import { equipmentResearch, SPECIAL_SATELLITE_BAY, EQUIPMENT, EQUIP_ARMOUR, EQUIP_ENGINE, EQUIP_SPECIAL, SPECIAL_FUEL, EQUIP_WEAPON, WEAPON_TURRET, type EquipItem } from "./equip";
import { cellKind } from "./fitmap";
import { isTechResearched } from "./designworld";
import type { Empire, Galaxy } from "./model";
import { toShipDesign } from "./designs";

export type ItemRef = { tech: string; forClass: number };
/** One fitted item. `x`, `y` = top-left cell. A turret mount also names the weapon in it (`turret`: the weapon and how many of it, 1..5). */
export type PlacedItem = ItemRef & {
  rot?: boolean; // turned a quarter: the footprint's width and height swap
  x: number;
  y: number;
  turret?: { weapon: ItemRef; count: number };
};

export type HullInfo = {
  id: number;
  race: Empire;
  class: number;
  typeNo: number;
  gridW: number;
  gridH: number;
  layers: number;
};
export type PlaceFailure =
  | "unknown-hull"
  | "unknown-item"
  | "wrong-layer"
  | "outside"
  | "overlap"
  | "wrong-cell"
  | "wrong-class"
  | "not-available"
  | "bad-weapon";
export type PlaceResult = { ok: true } | { ok: false; reason: PlaceFailure };
/** What a race has researched; omit to allow everything (a plain hull-class filter). */
export type Availability = (item: EquipItem) => boolean;

const MAX_WEAPONS_PER_MOUNT = 5; // 00403c90 caps the weapon count of a mount at 5

let hullIndex: Map<number, BodyData> | undefined;
export const hullById = (bodyId: number): BodyData | undefined => {
  hullIndex ??= new Map(BODY_TABLE.flatMap((b): [number, BodyData][] => (b === null ? [] : [[b.id, b]])));
  return hullIndex.get(bodyId);
};
let itemIndex: Map<string, EquipItem> | undefined;
export const itemOf = (ref: ItemRef): EquipItem | undefined => {
  itemIndex ??= new Map(EQUIPMENT.map((e) => [`${e.tech}/${e.forClass}`, e]));
  return itemIndex.get(`${ref.tech}/${ref.forClass}`);
};
const infoOf = (b: BodyData): HullInfo => ({
  id: b.id,
  race: b.race,
  class: b.class,
  typeNo: b.typeNo,
  gridW: b.cliW,
  gridH: b.cliH,
  layers: b.layers,
});

/** The hulls of a race, smallest first. */
export const ownHulls = (race: Empire): HullInfo[] =>
  BODY_TABLE.filter((b): b is BodyData => b !== null && b.race === race)
    .sort((a, b) => a.typeNo - b.typeNo)
    .map(infoOf);

/** The researched-techs filter of a race in a game. */
export const availabilityOf =
  (g: Galaxy, race: Empire): Availability =>
  (item) =>
    isTechResearched(g, equipmentResearch(item.tech), race);

const isTurretMount = (it: EquipItem): boolean => it.class === EQUIP_WEAPON && it.kind === WEAPON_TURRET;
const isArmour = (it: EquipItem): boolean => it.class === EQUIP_ARMOUR;
/** Does the item go on the hull grid by its footprint (everything but armour)? */
export const isGridItem = (it: EquipItem): boolean => !isArmour(it);
/** The weapons a turret mount takes: real weapons, no mounts, of the hull class. */
const isMountWeapon = (it: EquipItem, cls: number): boolean =>
  it.class === EQUIP_WEAPON && !isTurretMount(it) && it.forClass === cls;

const fitsHull = (body: BodyData, it: EquipItem): boolean =>
  it.forClass === body.class &&
  (!isStationaryHull(body.typeNo) || (it.class !== EQUIP_ENGINE && !(it.class === EQUIP_SPECIAL && (it.kind === SPECIAL_FUEL || it.kind === SPECIAL_SATELLITE_BAY))));

/** The items a hull can carry (class of the hull) that pass the availability filter, in catalogue order. Turret weapons are listed too: they go into a mount, see `isMountWeapon`. */
export const placeableItems = (bodyId: number, available: Availability = () => true): EquipItem[] => {
  const b = hullById(bodyId);
  return b === undefined ? [] : EQUIPMENT.filter((e) => fitsHull(b, e) && available(e));
};
/** The design with Aluminum armour of its hull class when it carries no armour: armour is never left unselected (the Constructor's stock designs and new drafts). */
export const withArmour = <D extends { bodyId: number; layers: (ItemRef & { x: number; y: number })[][] }>(d: D): D => {
  const armour = placeableItems(d.bodyId).filter(isArmour);
  const alu = armour.find((e) => e.tech === "SCAALU");
  if (!alu || d.layers.length === 0 || d.layers.flat().some((i) => armour.some((e) => e.tech === i.tech && e.forClass === i.forClass))) {
    return d;
  }
  return { ...d, layers: d.layers.map((l, i) => (i === 0 ? [...l, { x: 0, y: 0, tech: alu.tech, forClass: alu.forClass }] : l)) };
};
/** The same list split by use: free-standing items, mounts, the weapons for the mounts. */
export const itemRoles = (
  items: readonly EquipItem[],
): {
  grid: EquipItem[];
  mounts: EquipItem[];
  weapons: EquipItem[];
  armour: EquipItem[];
} => ({
  grid: items.filter((e) => isGridItem(e) && e.class !== EQUIP_WEAPON),
  mounts: items.filter(isTurretMount),
  weapons: items.filter((e) => e.class === EQUIP_WEAPON && !isTurretMount(e)),
  armour: items.filter(isArmour),
});

/** The footprint of an item as placed: width and height swap when it is turned. */
export const footprint = (it: EquipItem, rot?: boolean): [number, number] =>
  rot ? [it.cellsWH[1], it.cellsWH[0]] : it.cellsWH;

/** Cells of the deck taken by the placed grid items. */
const occupied = (body: BodyData, placed: readonly PlacedItem[]): Set<number> => {
  const cells = new Set<number>();
  for (const p of placed) {
    const it = itemOf(p);
    if (it === undefined || !isGridItem(it)) {
      continue;
    }
    const [w, h] = footprint(it, p.rot);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        cells.add((p.y + dy) * body.cliW + p.x + dx);
      }
    }
  }
  return cells;
};

/** Can `item` go to cell (x, y) of deck `layer` with `placed` already on that deck? Armour is not placed by cell. A mount also needs a weapon, see `mountCheck`. */
export const placeCheck = (
  bodyId: number,
  layer: number,
  placed: readonly PlacedItem[],
  item: ItemRef & { rot?: boolean },
  x: number,
  y: number,
  available: Availability = () => true,
): PlaceResult => {
  const body = hullById(bodyId);
  if (body === undefined) {
    return { ok: false, reason: "unknown-hull" };
  }
  const it = itemOf(item);
  if (it === undefined) {
    return { ok: false, reason: "unknown-item" };
  }
  if (layer < 0 || layer >= body.layers) {
    return { ok: false, reason: "wrong-layer" };
  }
  if (!fitsHull(body, it)) {
    return { ok: false, reason: "wrong-class" };
  }
  if (!available(it)) {
    return { ok: false, reason: "not-available" };
  }
  const [w, h] = footprint(it, item.rot);
  if (x < 0 || y < 0 || x + w > body.cliW || y + h > body.cliH) {
    return { ok: false, reason: "outside" };
  }
  return footprintFits(body, layer, occupied(body, placed), it, x, y, item.rot);
};

/** The cell rules of one placement against the cells already taken on the deck (the part of `placeCheck` after the item and hull are known). */
const footprintFits = (
  body: BodyData,
  layer: number,
  taken: ReadonlySet<number>,
  it: EquipItem,
  x: number,
  y: number,
  rot?: boolean,
): PlaceResult => {
  const [w, h] = footprint(it, rot);
  for (let cy = y; cy < y + h; cy++) {
    for (let cx = x; cx < x + w; cx++) {
      const kind = cellKind(body, cx, cy, layer);
      if (kind === 0 || kind < it.cellsType) {
        return { ok: false, reason: "wrong-cell" };
      } // 00408330: the cell kind must reach the item's kind and be inside the hull
      if (taken.has(cy * body.cliW + cx)) {
        return { ok: false, reason: "overlap" };
      }
    }
  }
  return { ok: true };
};

/** A turret mount: placeable at its cell (`placeCheck`) and loaded with 1..5 weapons of the hull class. */
export const mountCheck = (
  bodyId: number,
  layer: number,
  placed: readonly PlacedItem[],
  mount: PlacedItem,
  available: Availability = () => true,
): PlaceResult => {
  const m = itemOf(mount);
  if (m === undefined || !isTurretMount(m)) {
    return { ok: false, reason: "unknown-item" };
  }
  const at = placeCheck(bodyId, layer, placed, mount, mount.x, mount.y, available);
  if (!at.ok) {
    return at;
  }
  const w = mount.turret === undefined ? undefined : itemOf(mount.turret.weapon);
  if (
    w === undefined ||
    !isMountWeapon(w, m.forClass) ||
    !available(w) ||
    mount.turret!.count < 1 ||
    mount.turret!.count > MAX_WEAPONS_PER_MOUNT
  ) {
    return { ok: false, reason: "bad-weapon" };
  }
  return { ok: true };
};

/** Armour has no cell: only its hull class and availability count. */
const armourCheck = (body: BodyData, ref: ItemRef, available: Availability): PlaceResult => {
  const it = itemOf(ref);
  if (it === undefined) {
    return { ok: false, reason: "unknown-item" };
  }
  if (!fitsHull(body, it)) {
    return { ok: false, reason: "wrong-class" };
  }
  return available(it) ? { ok: true } : { ok: false, reason: "not-available" };
};

/** Every item of a whole design (one array per deck) against the rules, in deck and list order: the first failure, or ok. */
export const validateDecks = (
  bodyId: number,
  decks: readonly (readonly PlacedItem[])[],
  available: Availability = () => true,
): { ok: true } | { ok: false; layer: number; index: number; reason: PlaceFailure } => {
  const body = hullById(bodyId);
  if (body === undefined) {
    return { ok: false, layer: 0, index: 0, reason: "unknown-hull" };
  }
  if (decks.length !== body.layers) {
    return { ok: false, layer: 0, index: 0, reason: "wrong-layer" };
  }
  for (const [layer, deck] of decks.entries()) {
    for (const [index, p] of deck.entries()) {
      const it = itemOf(p);
      const others = deck.filter((_, j) => j !== index);
      let r;
      if (it !== undefined && isArmour(it)) {
        r = armourCheck(body, p, available);
      } else if (it !== undefined && isTurretMount(it)) {
        r = mountCheck(bodyId, layer, others, p, available);
      } else {
        r = placeCheck(bodyId, layer, others, p, p.x, p.y, available);
      }
      if (!r.ok) {
        return { ok: false, layer, index, reason: r.reason };
      }
    }
  }
  return { ok: true };
};

export type DesignStats = {
  power: number; // the sum of the items' power (generators add, everything else uses; armour in proportion to the hull)
  weight: number;
  costs: number[]; // six resource costs as the record build adds them (the ship project reads the first five)
  speed: number;
  attack: number;
  defence: number;
  health: number;
  shields: number;
  capacity: number;
  satelliteBays: number;
  hangarLimit: number;
  colonyModules: number;
  invasionModules: number;
  scannerRange: number;
  engines: number;
  weapons: number;
  /** Why the design is not buildable yet, in the order of the native status line. */
  problems: DesignProblem[];
};
export type DesignProblem = "empty" | "no-engine" | "not-enough-power" | "bad-item";

/** Items of all decks in the order the record build reads them: mounts first (deck order), each followed by its weapons, then the rest. */
const buildList = (
  decks: readonly (readonly PlacedItem[])[],
): { L: DesignList; spots: { x: number; y: number; a: number }[] } | null => {
  const nodes: Node[] = [];
  const node = (item: EquipItem): Node => ({
    next: null,
    item,
    size: item.cellsWH[0] * item.cellsWH[1],
    kind: item.cellsType,
    cost: -item.powerCons,
    flag: 0,
    fit: 1,
  });
  const mounts: Node[][] = [];
  const spots: { x: number; y: number; a: number }[] = [];
  const rest: Node[] = [];
  for (const [layer, deck] of decks.entries()) {
    for (const p of deck) {
      const it = itemOf(p);
      if (it === undefined) {
        return null;
      }
      if (isTurretMount(it)) {
        const w = p.turret === undefined ? undefined : itemOf(p.turret.weapon);
        if (w === undefined) {
          return null;
        }
        spots.push({ x: p.x, y: p.y, a: layer });
        mounts.push([
          node(it),
          ...Array.from({ length: Math.min(p.turret!.count, MAX_WEAPONS_PER_MOUNT) }, () => node(w)),
        ]);
      } else {
        rest.push(node(it));
      }
    }
  }
  for (const m of mounts) {
    nodes.push(...m);
  }
  nodes.push(...rest);
  nodes.forEach((n, i) => (n.next = nodes[i + 1] ?? null));
  return { L: { head: nodes[0] ?? null }, spots };
};

/** The design record of the decks (null for an unknown hull or an unloadable item), with its item list. */
export const recordOfDecks = (
  bodyId: number,
  decks: readonly (readonly PlacedItem[])[],
  mode: number,
  range: number,
  id: number,
  name: string,
): { rec: DesignRecord; items: EquipItem[] } | null => {
  const body = hullById(bodyId);
  const built = body === undefined ? null : buildList(decks);
  if (body === undefined || built === null) {
    return null;
  }
  const { L, spots } = built;
  const rec = buildRecord(
    { mode },
    {
      type: 0,
      id,
      name,
      race: body.race,
      size: body.typeNo,
      body,
      w: body,
      L,
      range,
      large: body.typeNo > 8,
      cls: body.class,
      budgetEngines: 0,
      gen: 0,
      mountSpots: spots,
    },
  );
  const items: EquipItem[] = [];
  for (let n = L.head; n !== null; n = n.next) {
    items.push(n.item);
  }
  return { rec, items };
};

/** What the design adds up to. `mode` is the design mode byte (g.aiSkill), `range` the jump range base (g.linkStats.min + max); both only scale numbers. */
export const designStats = (
  bodyId: number,
  decks: readonly (readonly PlacedItem[])[],
  mode = 1,
  range = 0,
): DesignStats | null => {
  const body = hullById(bodyId);
  if (body === undefined) {
    return null;
  }
  const made = recordOfDecks(bodyId, decks, mode, range, 0, "");
  if (made === null) {
    return { ...zeroStats(), problems: ["bad-item"] };
  }
  const { rec, items } = made;
  const power = items.reduce((sum, it) => sum + (isArmour(it) ? body.tallies[0] * it.powerCons : it.powerCons), 0);
  const engines = items.filter((it) => it.class === EQUIP_ENGINE).length;
  const weapons = items.filter((it) => it.class === EQUIP_WEAPON && !isTurretMount(it)).length;
  const problems: DesignProblem[] = [];
  const empty = decks.every((d) => d.length === 0);
  if (empty) {
    problems.push("empty");
  } else {
    if (engines === 0 && !isStationaryHull(body.typeNo)) {
      problems.push("no-engine");
    }
    if (power < 0) {
      problems.push("not-enough-power");
    }
  }
  const d = toShipDesign(rec);
  const live = power >= 0; // without the power the engines do not run, the turrets do not shoot, the scanners do not scan, the hangars do not open and the colony and descent modules do not work
  return {
    power,
    weight: rec.weight,
    costs: rec.costs,
    speed: live ? rec.f44 : 0, // the designer list shows +0x44 (native 004113b0), not the +0x30 that is three times it
    attack: live ? d.attack : 0,
    defence: d.defence,
    health: d.health,
    shields: rec.shields,
    capacity: d.capacity,
    satelliteBays: live ? rec.satelliteBays : 0,
    hangarLimit: live ? rec.hangarLimit : 0,
    colonyModules: live ? rec.colonyModules : 0,
    invasionModules: live ? rec.descentModules : 0,
    scannerRange: live ? rec.scannerRange : 0,
    engines,
    weapons,
    problems,
  };
};
const zeroStats = (): Omit<DesignStats, "problems"> => ({
  power: 0,
  weight: 0,
  costs: [0, 0, 0, 0, 0, 0],
  speed: 0,
  attack: 0,
  defence: 0,
  health: 0,
  shields: 0,
  capacity: 0,
  satelliteBays: 0,
  hangarLimit: 0,
  colonyModules: 0,
  invasionModules: 0,
  scannerRange: 0,
  engines: 0,
  weapons: 0,
});

/** A legal layout for a flat item list (an AI design has no cell positions): picky items first (higher cell kind, bigger), each at the first free cell of the first deck it fits. A mount takes the weapons that follow it in the list as its load. Armour has no cell. Null when something does not fit. */
export const autoLayout = (bodyId: number, items: readonly ItemRef[]): PlacedItem[][] | null => {
  const body = hullById(bodyId);
  if (body === undefined) {
    return null;
  }
  type Job = {
    ref: ItemRef;
    it: EquipItem;
    turret?: { weapon: ItemRef; count: number };
  };
  const jobs: Job[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = itemOf(items[i]);
    if (it === undefined || !fitsHull(body, it)) {
      return null;
    }
    if (isMountWeapon(it, body.class) && !isTurretMount(it)) {
      // a weapon that follows a mount belongs to it (handled below); a free weapon is a plain grid item
      const prev = jobs[jobs.length - 1];
      if (
        prev !== undefined &&
        isTurretMount(prev.it) &&
        (prev.turret === undefined ||
          (prev.turret.weapon.tech === items[i].tech && prev.turret.count < MAX_WEAPONS_PER_MOUNT))
      ) {
        prev.turret = {
          weapon: items[i],
          count: (prev.turret?.count ?? 0) + 1,
        };
        continue;
      }
    }
    jobs.push({ ref: items[i], it });
  }
  const decks: PlacedItem[][] = Array.from({ length: body.layers }, () => []);
  const taken = Array.from({ length: body.layers }, () => new Set<number>());
  const order = jobs
    .filter((j) => isGridItem(j.it))
    .sort(
      (a, b) =>
        b.it.cellsType - a.it.cellsType || b.it.cellsWH[0] * b.it.cellsWH[1] - a.it.cellsWH[0] * a.it.cellsWH[1],
    );
  for (const j of order) {
    const [w, h] = j.it.cellsWH;
    let at: { layer: number; x: number; y: number } | null = null;
    for (let layer = 0; layer < body.layers && at === null; layer++) {
      for (let y = 0; y + h <= body.cliH && at === null; y++) {
        for (let x = 0; x + w <= body.cliW && at === null; x++) {
          if (footprintFits(body, layer, taken[layer], j.it, x, y).ok) {
            at = { layer, x, y };
          }
        }
      }
    }
    if (at === null) {
      return null;
    }
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        taken[at.layer].add((at.y + dy) * body.cliW + at.x + dx);
      }
    }
    decks[at.layer].push({
      tech: j.ref.tech,
      forClass: j.ref.forClass,
      x: at.x,
      y: at.y,
      ...(j.turret ? { turret: j.turret } : {}),
    });
  }
  for (const j of jobs) {
    if (!isGridItem(j.it)) {
      decks[0].push({ tech: j.ref.tech, forClass: j.ref.forClass, x: 0, y: 0 });
    }
  }
  return decks;
};
