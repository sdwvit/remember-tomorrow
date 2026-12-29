// The planet's project window ("Project choice") (native 0042ab90) and what its rows do (click handler 00429fa0, automaton type handler 00429db0,
// ship picker ("Ship choice") 00429fa0 + 00429df0). The planet record keeps the automaton (planet +0x68 / +0x6c = chosen type + 1, a
// 64-bit pair in the original) and the idle planner (planner.ts planetIdle, run by the economy tick) is what the automaton does each tick.
import { fuelOf } from "../ai/equip";
import { DESIGNS_PER_RACE } from "../ai/designs";
import type { Galaxy, ShipDesign } from "../ai/model";
import { loVal, newShipItem, type PlannerData } from "./planner";
import { PER_EMPIRE, PER_LI } from "./tickOutput";
import { unpaidProduction } from "./buildtime";
import { factoryCount, queueShipOrder } from "./shiporders";
import type { EconPlanet } from "./tickOutput";
import {
  AUTOMATE,
  AUTOMATON_TYPES,
  BUILDING_MENU_WORDS,
  BUILDING_TEXT,
  CANCEL_AUTOMATON,
  CHANGE_AUTOMATON,
  COLONY_COMPLEX,
  COLONY_COMPLEX_TEXT,
  COST_LABELS,
  NEW_PROTOTYPE,
  PROJECT_KINDS,
  SHIP,
} from "../nativeWords";
import { ACADEMY_KIND, isShipOrderType, LABORATORY_KIND, PROJECT_ORDER_TYPE } from "./itemTypes";

export type ProjectItem = {
  id: string;
  label: string;
  enabled: boolean;
  /** a ship picker row: what the preview of the picked design shows */
  design?: {
    bodyId: number;
    speed: number;
    range: number;
    armor: number;
    shields: number;
    scanner: number;
    colony: number;
    descent: number;
    hangarLimit: number;
    months: number | null; // until built here: the planet's unpaid work plus the ship's, over its production, plus 1 (as monthsLeftOf)
    costs: number[];
  };
};

/** PTR_DAT_004e1b68[0..10]: the project kinds the window lists (index = item kind; the 12th table entry, Colony Complex, is never offered). */
/** 004cb964..: the automaton types in menu order; the stored value is the index + 1 (00429db0). */
/** Hull size indices that a planet without an orbital factory may still build (00429fa0: size <= 3 or 9). */
const smallHull = (size: number): boolean => size <= 3 || size === 9;

export const hasAutomaton = (p: EconPlanet): boolean => p.automatonMode !== 0 || p.automatonStep !== 0;

const kindCount = (p: EconPlanet, kind: number): number =>
  p.items.filter((it) => it.type === kind || it.type === kind + PROJECT_ORDER_TYPE).length;
/** The native price test: stock f50 against the kind's cost (loVal, truncated like the (int) cast of the original). */
const kindCost = (p: EconPlanet, kind: number, d: PlannerData): number => Math.trunc(loVal(d.tables, kind, p.empire));
/** Whether the project row of this kind is offered (0042ab90): room under the planet's cap +0x7c + 4k and enough stock. */
const kindOffered = (p: EconPlanet, kind: number, d: PlannerData): boolean =>
  kindCount(p, kind) < p.kindCap(kind) && kindCost(p, kind, d) <= p.freeStock;

/** The rows of the window, in native order. Row ids: "kind:<k>", "ship", "automate", "changeAutomaton", "cancelAutomaton". */
export const projectMenu = (p: EconPlanet, d: PlannerData): ProjectItem[] => {
  const rows: ProjectItem[] = [];
  if (!hasAutomaton(p)) {
    PROJECT_KINDS.forEach((label, k) => {
      if (kindOffered(p, k, d)) {
        rows.push({ id: `kind:${k}`, label, enabled: true });
      }
    });
  }
  rows.push({ id: "ship", label: SHIP, enabled: true });
  if (hasAutomaton(p)) {
    rows.push(
      { id: "changeAutomaton", label: CHANGE_AUTOMATON, enabled: true },
      { id: "cancelAutomaton", label: CANCEL_AUTOMATON, enabled: true },
    );
  } else {
    rows.push({ id: "automate", label: AUTOMATE, enabled: true });
  }
  return rows;
};

/** The player's own designs the ship picker lists (the player's race part of the design table; hulls above size 3 need an orbital factory on the planet). */
const pickableDesigns = (g: Galaxy, p: EconPlanet): { index: number; design: ShipDesign }[] => {
  const out: { index: number; design: ShipDesign }[] = [];
  const base = g.player * DESIGNS_PER_RACE;
  for (let i = 0; i < DESIGNS_PER_RACE; i++) {
    const design = g.designs[base + i];
    if (!design || design.bodyId === undefined) {
      continue;
    }
    if (factoryCount(p) === 0 && !smallHull(design.sizeIndex)) {
      continue;
    }
    out.push({ index: base + i, design });
  }
  (g.playerDesigns ?? []).forEach((design, i) => {
    // the Constructor's designs follow the race table (ids past it)
    if (factoryCount(p) === 0 && !smallHull(design.sizeIndex)) {
      return;
    }
    out.push({ index: g.designs.length + i, design });
  });
  return out;
};

/** The second step of a row: the choices of the type window ("automate" / "changeAutomaton": "automaton:<1..4>") or of the ship picker ("ship": "newPrototype", "design:<table index>"). */
export const projectChoices = (g: Galaxy, p: EconPlanet, item: string): ProjectItem[] => {
  if (item === "automate" || item === "changeAutomaton") {
    return AUTOMATON_TYPES.map((label, i) => ({
      id: `automaton:${i + 1}`,
      label,
      enabled: true,
    }));
  }
  if (item === "ship") {
    return [
      { id: "newPrototype", label: NEW_PROTOTYPE, enabled: true },
      ...pickableDesigns(g, p).map(({ index, design }) => ({
        id: `design:${index}`,
        label: design.name,
        enabled: true,
        design: {
          bodyId: design.bodyId ?? 0,
          speed: design.speed ?? 0,
          range: design.items ? fuelOf(design.items) : (design.fuelTank ?? design.range ?? 0), // the tanks' volume, not the map's link-length sum
          armor: design.health,
          shields: design.combat?.shield ?? 0,
          scanner: design.scannerRange ?? 0,
          colony: design.colonyModules ?? 0,
          descent: design.invasionModules,
          hangarLimit: design.hangarLimit ?? 0,
          months: p.production > 0 ? Math.trunc((unpaidProduction(p) + design.capacity) / p.production + 1) : null,
          costs: [...design.costs],
        },
      })),
    ];
  }
  return [];
};

export type ProjectResult = { ok: true } | { ok: false; message: string };
const refuse = (message: string): ProjectResult => ({ ok: false, message });

/** What a click does. `choice` is the id picked in the second window, `count` the ship quantity of the picker (00429df0 queues it that many times). */
export const projectChoose = (
  g: Galaxy,
  p: EconPlanet,
  d: PlannerData,
  item: string,
  choice?: string,
  count = 1,
): ProjectResult => {
  if (!projectMenu(p, d).some((r) => r.id === item)) {
    return refuse(`row ${item} is not offered`);
  }
  if (item === "cancelAutomaton") {
    // 00429fa0: clears the automaton and the planner's state
    p.automatonMode = 0;
    p.automatonStep = 0;
    p.plannerState = "idle";
    return { ok: true };
  }
  if (item === "automate" || item === "changeAutomaton") {
    // 00429db0: the picked type + 1 (a pair, the high word carries)
    const type = /^automaton:([1-4])$/.exec(choice ?? "")?.[1];
    if (!type) {
      return refuse("pick an automaton type");
    }
    p.automatonMode = Number(type);
    p.automatonStep = 0;
    return { ok: true };
  }
  if (item === "ship") {
    const index = /^design:(\d+)$/.exec(choice ?? "")?.[1];
    const pick = index === undefined ? undefined : pickableDesigns(g, p).find((x) => x.index === Number(index));
    if (!pick) {
      return refuse(choice === "newPrototype" ? "the design screen builds the prototype" : "pick a design");
    }
    for (let n = Math.max(1, Math.floor(count)); n > 0; n--) {
      queueShipOrder(p, pick.design, 0, -1);
    } // 004234c0(planet, design, 0, -1)
    return { ok: true };
  }
  const kind = /^kind:(\d+)$/.exec(item)?.[1];
  if (kind === undefined) {
    return refuse(`unknown row ${item}`);
  }
  const k = Number(kind);
  p.freeStock = p.freeStock - kindCost(p, k, d); // 00429fa0: pay the cost, queue the order item of the kind
  p.items.push(newShipItem(p, k, d));
  return { ok: true };
};

// ---- the info panel of a project row (draw 004291a0) and the buildings of a planet -----------------------------------------------------
/** PTR_DAT_004e1b68 in full: all 12 item kinds a planet can hold (11 are offered as projects). */
export const BUILDING_NAMES = [...PROJECT_KINDS, COLONY_COMPLEX] as const;
/** PTR_DAT_004e1b44: the short names of the 8 resource kinds in the cost list. */
/** DAT_00509fd0 value of the kind: the work (production units) its construction needs. */
const workOf = (p: EconPlanet, kind: number, d: PlannerData): number =>
  d.tables.work[d.tables.loIdx[kind + p.empire * PER_EMPIRE] * PER_LI + kind];

const PRODUCES: Record<number, string> = {
  0: "Riidium",
  1: "Plutonium",
  2: "Metal",
  3: "Organics",
  6: "Research",
  7: "Provisions",
  8: "Production",
};

export type ProjectInfo = {
  name: string;
  /** The finished building's benefit and any monthly output (the laboratory shows a decimal number, 004291a0). */
  output: { heading: string; rates: { label: string; amount: string }[] };
  /** "Time:": months the planet needs for it (00427c10); null while the planet produces nothing. */
  months: number | null;
  /** "Construction cost:": the non-zero resource lines in table order. */
  costs: { label: string; amount: number }[];
};

/** The info panel the window shows beside the highlighted "kind:<k>" row (native 004291a0 / 00427c10); null for any other row. */
export const projectInfo = (p: EconPlanet, d: PlannerData, item: string): ProjectInfo | null => {
  const kind = /^kind:(\d+)$/.exec(item)?.[1];
  if (kind === undefined || Number(kind) >= PROJECT_KINDS.length) {
    return null;
  }
  const k = Number(kind),
    m = d.tables,
    li = m.loIdx[k + p.empire * PER_EMPIRE];
  let production: string;
  if (k === LABORATORY_KIND) {
    const v = m.itemAmt[LABORATORY_KIND + m.loIdx[LABORATORY_KIND + p.empire * PER_EMPIRE] * PER_EMPIRE];
    production = `${Math.trunc(v)}.${Math.trunc((v - Math.trunc(v)) * 10)}`;
  } else {
    production = String(Math.trunc(m.itemAmt[k + li * PER_EMPIRE]));
  }
  const f54 = p.production;
  const costs: ProjectInfo["costs"] = [];
  for (let r = 0; r < 8; r++) {
    const amount = Math.trunc(m.subAmt[r * PER_EMPIRE + li * PER_LI + k]);
    if (amount > 0) {
      costs.push({ label: COST_LABELS[r], amount });
    }
  }
  return {
    name: BUILDING_NAMES[k],
    output:
      k === ACADEMY_KIND
        ? { heading: "Enables boarding troops and colonists", rates: [] }
        : { heading: "Production", rates: [{ label: PRODUCES[k] ?? "Output", amount: production }] },
    months: f54 > 0 ? Math.trunc((unpaidProduction(p) + Math.trunc(workOf(p, k, d))) / f54 + 1) : null,
    costs,
  };
};

export type BuildingView = {
  kind: number;
  label: string;
  built: number;
  /** One entry per order of this kind still in the queue (item type 0x6f + kind): months until it is paid, null while nothing is produced. */
  queued: { monthsLeft: number | null }[];
};
export type ShipOrderView = { name: string; monthsLeft: number | null };
export type PlanetBuildings = {
  buildings: BuildingView[];
  shipOrders: ShipOrderView[];
};

/** 00427c70 (item): the months the list needs up to and including this item: the kind 8 (work) amounts of every item from the head to it, over the planet's production f54, plus 1, plus the item's own kind 0x6f amounts.
 *  Null while the planet produces nothing (the native float division by zero gives an undefined int). */
const monthsLeftOf = (p: EconPlanet, item: EconPlanet["items"][number]): number | null => {
  const f54 = p.production;
  if (!(f54 > 0)) {
    return null;
  }
  let work = 0,
    own = 0;
  for (const it of p.items) {
    for (const n of it.sub ?? []) {
      if (n.kind === 8) {
        work += n.amt;
      } else if (n.kind === PROJECT_ORDER_TYPE && it === item) {
        own += n.amt;
      }
    }
    if (it === item) {
      break;
    }
  }
  return Math.trunc(work / f54 + 1 + own);
};

export type QueueRow = {
  /** Position in the planet's item list: what `cancelProject` takes. */
  index: number;
  /** The project kind (PROJECT_KINDS) or, for a ship order, the design name. The native row text (draw 004a54a0 list at x=545, y=200) is "<name> <N>mo.", "Ship <design> <N>mo." or "<name> (not enough resources)": i18n/queueText.ts builds it. */
  name: string;
  monthsLeft: number | null;
  /** True while the order waits for resources (item mark, native "(not enough resources)"). */
  lacking: boolean;
  /** The resource lines the native list adds under a lacking row ("  <name>: <amount>", kinds 0..5). */
  missing: { label: string; amount: number }[];
  ship: boolean;
  /** Not native: a ship order on hold while an enemy fleet sits at the star (tick.ts enemyAtStar). */
  paused: boolean;
};

/** The in-progress rows of the planet's status list in native order, first item on top: every item of type > 0x6e (project orders 0x6f + kind, ship orders >= 1000). */
export const planetQueue = (p: EconPlanet): QueueRow[] => {
  const rows: QueueRow[] = [];
  p.items.forEach((it, index) => {
    if (it.type <= PROJECT_ORDER_TYPE - 1) {
      return;
    }
    const ship = isShipOrderType(it.type);
    const name = ship ? (it.shipName ?? "") : (PROJECT_KINDS[it.type - PROJECT_ORDER_TYPE] ?? "");
    const lacking = (it.mark ?? 0) !== 0;
    const monthsLeft = monthsLeftOf(p, it);
    const missing = lacking
      ? (it.sub ?? [])
          .filter((n) => n.kind < 6)
          .map((n) => ({
            label: COST_LABELS[n.kind],
            amount: Math.trunc(n.amt),
          }))
      : [];
    rows.push({ index, name, monthsLeft, lacking, missing, ship, paused: ship && !!it.paused });
  });
  return rows;
};

/** 00428bd0, second click on a selected row: the order leaves the list. A project order gives its price back to the stock f50 (natively DAT_00509de4[item +8 * 0x6c + type], which for an order type 0x6f + kind runs past that table into the next one, DAT_00509fa0 = loVal[item +8 * 0x6c + kind]); a ship order gives nothing back, its group is dropped (004aff60: the design loses one user). */
export const cancelProject = (p: EconPlanet, d: PlannerData, index: number): ProjectResult => {
  const item = p.items[index];
  if (!item || item.type < PROJECT_ORDER_TYPE) {
    return refuse(`no queued order at ${index}`);
  }
  if (!isShipOrderType(item.type)) {
    p.freeStock = p.freeStock + d.tables.loVal[(item.w8 ?? 0) * PER_LI + item.type - PROJECT_ORDER_TYPE];
  } else if (item.ship) {
    item.ship.design.refs = (item.ship.design.refs ?? 1) - 1;
  }
  p.items.splice(index, 1);
  return { ok: true };
};

/** What the planet holds: per kind the built count (items of type k) and the queued orders (type 0x6f + k), then the queued ships (type >= 1000). Kinds with neither are left out. */
export const planetBuildings = (p: EconPlanet): PlanetBuildings => {
  const buildings: BuildingView[] = [];
  BUILDING_NAMES.forEach((label, kind) => {
    const built = p.items.filter((it) => it.type === kind).length;
    const queued = p.items
      .filter((it) => it.type === kind + PROJECT_ORDER_TYPE)
      .map((it) => ({ monthsLeft: monthsLeftOf(p, it) }));
    if (built > 0 || queued.length > 0) {
      buildings.push({ kind, label, built, queued });
    }
  });
  const shipOrders = p.items
    .filter((it) => isShipOrderType(it.type))
    .map((it) => ({
      name: it.shipName ?? "",
      monthsLeft: monthsLeftOf(p, it),
    }));
  return { buildings, shipOrders };
};

// ---- the floating window of a building on the economy hub (native 0042c760, callback 0042c2a0, click test 00428bd0) -----------------------------
/** Kinds of which a planet must keep at least one among them: the planetary factory, the orbital factory and the colony complex (checked in 0042c2a0). */
const YARD_KINDS = new Set([8, 9, 11]);
/** Description shown by "Information" (EINFOW2): title line, then text. */
const textOfBuilding = (kind: number): string =>
  BUILDING_TEXT[kind === 2 || kind === 3 ? 1 : kind] ?? COLONY_COMPLEX_TEXT;

export type BuildingAction = "info" | "destroy" | "destroyOne" | "destroyAll";
export type BuildingMenuRow = {
  id: BuildingAction;
  label: string;
  enabled: boolean;
};
export type BuildingInfo = { title: string; text: string };

const builtItems = (p: EconPlanet, kind: number) => p.items.filter((it) => it.type === kind);
const yardItems = (p: EconPlanet) => p.items.filter((it) => YARD_KINDS.has(it.type));

/** 0042c760: "Information", then "Destroy" (one building) or "Destroy one" / "Destroy all" (several). A destroy row is disabled where 0042c2a0 does nothing:
 *  the last factory / colony complex of the planet cannot go (destroy one: it is the only yard item; destroy all: no yard item of another kind is left). */
export const buildingMenu = (p: EconPlanet, kind: number): BuildingMenuRow[] => {
  const count = builtItems(p, kind).length;
  if (count === 0) {
    return [];
  }
  const yard = YARD_KINDS.has(kind);
  const canDestroyOne = !yard || yardItems(p).length > 1;
  const canDestroyAll = !yard || yardItems(p).some((it) => it.type !== kind);
  const rows: BuildingMenuRow[] = [{ id: "info", label: BUILDING_MENU_WORDS.info, enabled: true }];
  if (count > 1) {
    rows.push(
      { id: "destroyOne", label: BUILDING_MENU_WORDS.destroyOne, enabled: canDestroyOne },
      { id: "destroyAll", label: BUILDING_MENU_WORDS.destroyAll, enabled: canDestroyAll },
    );
  } else {
    rows.push({ id: "destroy", label: BUILDING_MENU_WORDS.destroy, enabled: canDestroyOne });
  }
  return rows;
};

/** The EINFOW2 text of "Information" (0042c2a0), title line split off. */
export const buildingInfo = (kind: number): BuildingInfo => {
  const [title, ...rest] = textOfBuilding(kind).split("\n");
  return { title, text: rest.join("\n") };
};

/** The cost the planet gets back when a building goes: DAT_00509fa0[item +8 * 0x6c + type] (0042c2a0), added to the stock f50. */
const refundOf = (p: EconPlanet, item: EconPlanet["items"][number], d: PlannerData): number =>
  d.tables.loVal[(item.w8 ?? 0) * PER_LI + item.type];

const demolish = (p: EconPlanet, item: EconPlanet["items"][number], d: PlannerData): void => {
  p.freeStock = p.freeStock + refundOf(p, item, d);
  p.items.splice(p.items.indexOf(item), 1);
};

/** 0042c2a0 rows 1 and 2: destroy the first building of the kind / every building of the kind, each paying its cost back. Row 0 ("info") changes nothing. */
export const buildingAction = (p: EconPlanet, d: PlannerData, kind: number, action: string): ProjectResult => {
  const row = buildingMenu(p, kind).find((r) => r.id === action);
  if (!row) {
    return refuse(`action ${action} is not offered for kind ${kind}`);
  }
  if (!row.enabled) {
    return refuse("the planet keeps its last factory");
  }
  if (action === "info") {
    return { ok: true };
  }
  if (action === "destroyAll") {
    for (const item of builtItems(p, kind)) {
      demolish(p, item, d);
    }
  } else {
    demolish(p, builtItems(p, kind)[0], d);
  }
  return { ok: true };
};
