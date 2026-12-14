// The planet's "Выбор Проекта" window (native 0042ab90) and what its rows do (click handler 00429fa0, automaton type handler 00429db0,
// ship picker "Выбор Корабля" 00429fa0 + 00429df0). The planet record keeps the automaton (planet +0x68 / +0x6c = chosen type + 1, a
// 64-bit pair in the original) and the idle planner (planner.ts planetIdle, run by the economy tick) is what the automaton does each tick.
import { DESIGNS_PER_RACE } from "../ai/designs";
import type { Galaxy, ShipDesign } from "../ai/model";
import { loVal, newShipItem, type PlannerData } from "./planner";
import { unpaidProduction } from "./buildtime";
import { factoryCount, queueShipOrder } from "./shiporders";
import type { EconPlanet } from "./tickOutput";
import { isShipOrderType, PROJECT_ORDER_TYPE } from "./itemTypes";

export type ProjectItem = { id: string; label: string; enabled: boolean };

/** PTR_DAT_004e1b68[0..10]: the project kinds the window lists (index = item kind; the 12th table entry, Колониальный Комплекс, is never offered). */
export const PROJECT_KINDS = [
  "Риидиумный Комплекс",
  "Плутониевая Шахта",
  "Железная Шахта",
  "Органическая Шахта ",
  "Трансфер",
  "Космопорт",
  "Лаборатория",
  "Аграрный Комплекс",
  "Планетарный Завод",
  "Орбитальный Завод",
  "Академия",
] as const;
/** 004cb964..: the automaton types in menu order; the stored value is the index + 1 (00429db0). */
export const AUTOMATON_TYPES = [
  "Сбалансированная",
  "Научная",
  "Аграрная",
  "Промышленная",
] as const;
const SHIP = "Корабль"; // 004cb8ec
const AUTOMATE = "Автоматизировать"; // 004cb924
const CHANGE_AUTOMATON = "Сменить Тип Автомат."; // 004cb938
const CANCEL_AUTOMATON = "Отменить Автомат."; // 004cb99c
const NEW_PROTOTYPE = "Новый Прототип"; // 004cb410: first row of the ship picker, opens the design screen
/** Hull size indices that a planet without an orbital factory may still build (00429fa0: size <= 3 or 9). */
const smallHull = (size: number): boolean => size <= 3 || size === 9;

export const hasAutomaton = (p: EconPlanet): boolean =>
  p.automatonMode !== 0 || p.automatonStep !== 0;

const kindCount = (p: EconPlanet, kind: number): number =>
  p.items.filter(
    (it) => it.type === kind || it.type === kind + PROJECT_ORDER_TYPE,
  ).length;
/** The native price test: stock f50 against the kind's cost (loVal, truncated like the (int) cast of the original). */
const kindCost = (p: EconPlanet, kind: number, d: PlannerData): number =>
  Math.trunc(loVal(d.img, kind, p.empire));
/** Whether the project row of this kind is offered (0042ab90): room under the planet's cap +0x7c + 4k and enough stock. */
const kindOffered = (p: EconPlanet, kind: number, d: PlannerData): boolean =>
  kindCount(p, kind) < p.kindCap(kind) && kindCost(p, kind, d) <= p.freeStock;

/** The rows of the window, in native order. Row ids: "kind:<k>", "ship", "automate", "changeAutomaton", "cancelAutomaton". */
export const projectMenu = (p: EconPlanet, d: PlannerData): ProjectItem[] => {
  const rows: ProjectItem[] = [];
  if (!hasAutomaton(p))
    PROJECT_KINDS.forEach((label, k) => {
      if (kindOffered(p, k, d))
        rows.push({ id: `kind:${k}`, label, enabled: true });
    });
  rows.push({ id: "ship", label: SHIP, enabled: true });
  if (hasAutomaton(p))
    rows.push(
      { id: "changeAutomaton", label: CHANGE_AUTOMATON, enabled: true },
      { id: "cancelAutomaton", label: CANCEL_AUTOMATON, enabled: true },
    );
  else rows.push({ id: "automate", label: AUTOMATE, enabled: true });
  return rows;
};

/** The player's own designs the ship picker lists (the player's race part of the design table; hulls above size 3 need an orbital factory on the planet). */
const pickableDesigns = (
  g: Galaxy,
  p: EconPlanet,
): { index: number; design: ShipDesign }[] => {
  const out: { index: number; design: ShipDesign }[] = [];
  const base = g.player * DESIGNS_PER_RACE;
  for (let i = 0; i < DESIGNS_PER_RACE; i++) {
    const design = g.designs[base + i];
    if (!design || design.bodyId === undefined) continue;
    if (factoryCount(p) === 0 && !smallHull(design.sizeIndex)) continue;
    out.push({ index: base + i, design });
  }
  (g.playerDesigns ?? []).forEach((design, i) => {
    // the Constructor's designs follow the race table (ids past it)
    if (factoryCount(p) === 0 && !smallHull(design.sizeIndex)) return;
    out.push({ index: g.designs.length + i, design });
  });
  return out;
};

/** The second step of a row: the choices of the type window ("automate" / "changeAutomaton": "automaton:<1..4>") or of the ship picker ("ship": "newPrototype", "design:<table index>"). */
export const projectChoices = (
  g: Galaxy,
  p: EconPlanet,
  item: string,
): ProjectItem[] => {
  if (item === "automate" || item === "changeAutomaton")
    return AUTOMATON_TYPES.map((label, i) => ({
      id: `automaton:${i + 1}`,
      label,
      enabled: true,
    }));
  if (item === "ship")
    return [
      { id: "newPrototype", label: NEW_PROTOTYPE, enabled: true },
      ...pickableDesigns(g, p).map(({ index, design }) => ({
        id: `design:${index}`,
        label: design.name,
        enabled: true,
      })),
    ];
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
  if (!projectMenu(p, d).some((r) => r.id === item))
    return refuse(`row ${item} is not offered`);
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
    if (!type) return refuse("pick an automaton type");
    p.automatonMode = Number(type);
    p.automatonStep = 0;
    return { ok: true };
  }
  if (item === "ship") {
    const index = /^design:(\d+)$/.exec(choice ?? "")?.[1];
    const pick =
      index === undefined
        ? undefined
        : pickableDesigns(g, p).find((x) => x.index === Number(index));
    if (!pick)
      return refuse(
        choice === "newPrototype"
          ? "the design screen builds the prototype"
          : "pick a design",
      );
    for (let n = Math.max(1, Math.floor(count)); n > 0; n--)
      queueShipOrder(p, pick.design, 0, -1); // 004234c0(planet, design, 0, -1)
    return { ok: true };
  }
  const kind = /^kind:(\d+)$/.exec(item)?.[1];
  if (kind === undefined) return refuse(`unknown row ${item}`);
  const k = Number(kind);
  p.freeStock = p.freeStock - kindCost(p, k, d); // 00429fa0: pay the cost, queue the order item of the kind
  p.items.push(newShipItem(p, k, d));
  return { ok: true };
};

// ---- the info panel of a project row (draw 004291a0) and the buildings of a planet -----------------------------------------------------
/** PTR_DAT_004e1b68 in full: all 12 item kinds a planet can hold (11 are offered as projects). */
export const BUILDING_NAMES = [
  ...PROJECT_KINDS,
  "Колониальный Комплекс",
] as const;
/** PTR_DAT_004e1b44: the short names of the 8 resource kinds in the cost list. */
const COST_LABELS = [
  "Бур",
  "Рии",
  "Жел",
  "Орг",
  "Плт",
  "Пит",
  "Спц",
  "Раб",
] as const;
const LABORATORY = 6;
/** DAT_00509fd0 value of the kind: the work (production units) its construction needs. */
const workOf = (p: EconPlanet, kind: number, d: PlannerData): number =>
  d.img.f(
    0x509fd0 +
      4 * (d.img.i(0x509b90 + 4 * (kind + p.empire * 12)) * 0x6c + kind),
  );

export type ProjectInfo = {
  name: string;
  /** "Произв:": what the finished building yields (the laboratory shows a decimal number, 004291a0). */
  production: string;
  /** "Время:": months the planet needs for it (00427c10); null while the planet produces nothing. */
  months: number | null;
  /** "Затраты на строительство:": the non-zero resource lines in table order. */
  costs: { label: string; amount: number }[];
};

/** The info panel the window shows beside the highlighted "kind:<k>" row (native 004291a0 / 00427c10); null for any other row. */
export const projectInfo = (
  p: EconPlanet,
  d: PlannerData,
  item: string,
): ProjectInfo | null => {
  const kind = /^kind:(\d+)$/.exec(item)?.[1];
  if (kind === undefined || Number(kind) >= PROJECT_KINDS.length) return null;
  const k = Number(kind),
    m = d.img,
    li = m.i(0x509b90 + 4 * (k + p.empire * 12));
  let production: string;
  if (k === LABORATORY) {
    const v = m.f(0x50aaa0 + m.i(0x509ba8 + p.empire * 0x30) * 0x30);
    production = `${Math.trunc(v)}.${Math.trunc((v - Math.trunc(v)) * 10)}`;
  } else production = String(Math.trunc(m.f(0x50aa88 + 4 * (k + li * 12))));
  const f54 = p.production;
  const costs: ProjectInfo["costs"] = [];
  for (let r = 0; r < 8; r++) {
    const amount = Math.trunc(m.f(0x509e50 + 4 * (r * 0xc + li * 0x6c + k)));
    if (amount > 0) costs.push({ label: COST_LABELS[r], amount });
  }
  return {
    name: BUILDING_NAMES[k],
    production,
    months:
      f54 > 0
        ? Math.trunc(
            (unpaidProduction(p) + Math.trunc(workOf(p, k, d))) / f54 + 1,
          )
        : null,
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
const monthsLeftOf = (
  p: EconPlanet,
  item: EconPlanet["items"][number],
): number | null => {
  const f54 = p.production;
  if (!(f54 > 0)) return null;
  let work = 0,
    own = 0;
  for (const it of p.items) {
    for (const n of it.sub ?? []) {
      if (n.kind === 8) work += n.amt;
      else if (n.kind === PROJECT_ORDER_TYPE && it === item) own += n.amt;
    }
    if (it === item) break;
  }
  return Math.trunc(work / f54 + 1 + own);
};

export type QueueRow = {
  /** Position in the planet's item list: what `cancelProject` takes. */
  index: number;
  /** The native row text (draw 004a54a0 list at x=545, y=200): "<name> <N>мес.", "Корабль <design> <N>мес." or "<name> (не хватает ресурсов)". */
  label: string;
  monthsLeft: number | null;
  /** True while the order waits for resources (item mark, native "(не хватает ресурсов)"). */
  lacking: boolean;
  /** The resource lines the native list adds under a lacking row ("  <name>: <amount>", kinds 0..5). */
  missing: { label: string; amount: number }[];
  ship: boolean;
};

const LACKING = " (не хватает ресурсов)"; // 004cb74c
/** The in-progress rows of the planet's status list in native order, first item on top: every item of type > 0x6e (project orders 0x6f + kind, ship orders >= 1000). */
export const planetQueue = (p: EconPlanet): QueueRow[] => {
  const rows: QueueRow[] = [];
  p.items.forEach((it, index) => {
    if (it.type <= PROJECT_ORDER_TYPE - 1) return;
    const ship = isShipOrderType(it.type);
    const name = ship
      ? `${SHIP} ${it.shipName ?? ""}`
      : (PROJECT_KINDS[it.type - PROJECT_ORDER_TYPE] ?? "");
    const lacking = (it.mark ?? 0) !== 0;
    const monthsLeft = monthsLeftOf(p, it);
    const label = lacking ? name + LACKING : `${name} ${monthsLeft ?? 0}мес.`;
    const missing = lacking
      ? (it.sub ?? [])
          .filter((n) => n.kind < 6)
          .map((n) => ({
            label: COST_LABELS[n.kind],
            amount: Math.trunc(n.amt),
          }))
      : [];
    rows.push({ index, label, monthsLeft, lacking, missing, ship });
  });
  return rows;
};

/** 00428bd0, second click on a selected row: the order leaves the list. A project order gives its price back (hiVal DAT_00509de4[item +8 * 0x6c + type] added to the stock f50); a ship order gives nothing back, its group is dropped (004aff60: the design loses one user). */
export const cancelProject = (
  p: EconPlanet,
  d: PlannerData,
  index: number,
): ProjectResult => {
  const item = p.items[index];
  if (!item || item.type < PROJECT_ORDER_TYPE)
    return refuse(`no queued order at ${index}`);
  if (!isShipOrderType(item.type))
    p.freeStock =
      p.freeStock + d.img.f(0x509de4 + 4 * ((item.w8 ?? 0) * 0x6c + item.type));
  else if (item.ship) item.ship.design.refs = (item.ship.design.refs ?? 1) - 1;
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
    if (built > 0 || queued.length > 0)
      buildings.push({ kind, label, built, queued });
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
/** 0042c2a0: the description shown by "Информация" (EINFOW2): title line, then text. Kinds 10 and 11 show the colony complex text in the native game (its switch has no case for them). */
const BUILDING_TEXT: Record<number, string> = {
  0: "РИИДИУМНЫЙ ПРОМЫШЛЕННЫЙ КОМПЛЕКС (РПК)\nВысокотехнологический завод добычи риидиумной руды и производства риидиума. Использует бурмитон.",
  1: "ШАХТА ГЛУБОКОГО БУРЕНИЯ\nБуровая установка предназначенная,в зависимости от специализации, для добычи плутония, железа и органических материалов.",
  4: "ТРАНСФЕР\nУстановка для добычи бурмитона.Для производства требуются все виды ресурсов. В качестве потребляемой энергии использует бурмитон.",
  5: "КОСМОПОРТ\nОбеспечивает автоматическую доставку недостающих ресурсов с других колоний.",
  6: "НАУЧНЫЕ КОМПЛЕКСЫ\nНаучно - исследовательские институты,продвигающие научные изыскания во всех доступных областях.",
  7: "АГРАРНЫЕ КОМПЛЕКСЫ\nВысокопродуктивные системы необходимые для производства продуктов питания.Могут устанавливаться только на планетах земного типа.",
  8: "ПЛАНЕТАРНЫЕ ЗАВОДЫ\nЗаводы для сборки и обслуживания малых космических кораблей,легких орбитальных платформ,боевых спутников, станций ближнего обнаружения и оповещения, а также планетарных энергетических щитов и сил наземной обороны",
  9: "ОРБИТАЛЬНЫЕ ЗАВОДЫ\nСтанции для сборки, ремонта и обслуживания крупных космических кораблей, тяжелых орбитальных платформ и станций дальнего оповещения и обнаружения.",
};
const COLONY_COMPLEX_TEXT =
  "КОЛОНИАЛЬНЫЙ КОМПЛЕКС\n Обеспечивает начальное развитие колонии";
const textOfBuilding = (kind: number): string =>
  BUILDING_TEXT[kind === 2 || kind === 3 ? 1 : kind] ?? COLONY_COMPLEX_TEXT;

export type BuildingAction = "info" | "destroy" | "destroyOne" | "destroyAll";
export type BuildingMenuRow = {
  id: BuildingAction;
  label: string;
  enabled: boolean;
};
export type BuildingInfo = { title: string; text: string };

const builtItems = (p: EconPlanet, kind: number) =>
  p.items.filter((it) => it.type === kind);
const yardItems = (p: EconPlanet) =>
  p.items.filter((it) => YARD_KINDS.has(it.type));

/** 0042c760: "Информация", then "Уничтожить" (one building) or "Уничтожить Один" / "Уничтожить Все" (several). A destroy row is disabled where 0042c2a0 does nothing:
 *  the last factory / colony complex of the planet cannot go (destroy one: it is the only yard item; destroy all: no yard item of another kind is left). */
export const buildingMenu = (
  p: EconPlanet,
  kind: number,
): BuildingMenuRow[] => {
  const count = builtItems(p, kind).length;
  if (count === 0) return [];
  const yard = YARD_KINDS.has(kind);
  const canDestroyOne = !yard || yardItems(p).length > 1;
  const canDestroyAll = !yard || yardItems(p).some((it) => it.type !== kind);
  const rows: BuildingMenuRow[] = [
    { id: "info", label: "Информация", enabled: true },
  ];
  if (count > 1)
    rows.push(
      { id: "destroyOne", label: "Уничтожить Один", enabled: canDestroyOne },
      { id: "destroyAll", label: "Уничтожить Все", enabled: canDestroyAll },
    );
  else
    rows.push({ id: "destroy", label: "Уничтожить", enabled: canDestroyOne });
  return rows;
};

/** The EINFOW2 text of "Информация" (0042c2a0), title line split off. */
export const buildingInfo = (kind: number): BuildingInfo => {
  const [title, ...rest] = textOfBuilding(kind).split("\n");
  return { title, text: rest.join("\n") };
};

/** The cost the planet gets back when a building goes: DAT_00509fa0[item +8 * 0x6c + type] (0042c2a0), added to the stock f50. */
const refundOf = (
  p: EconPlanet,
  item: EconPlanet["items"][number],
  d: PlannerData,
): number => d.img.f(0x509fa0 + 4 * ((item.w8 ?? 0) * 0x6c + item.type));

const demolish = (
  p: EconPlanet,
  item: EconPlanet["items"][number],
  d: PlannerData,
): void => {
  p.freeStock = p.freeStock + refundOf(p, item, d);
  p.items.splice(p.items.indexOf(item), 1);
};

/** 0042c2a0 rows 1 and 2: destroy the first building of the kind / every building of the kind, each paying its cost back. Row 0 ("info") changes nothing. */
export const buildingAction = (
  p: EconPlanet,
  d: PlannerData,
  kind: number,
  action: string,
): ProjectResult => {
  const row = buildingMenu(p, kind).find((r) => r.id === action);
  if (!row) return refuse(`action ${action} is not offered for kind ${kind}`);
  if (!row.enabled) return refuse("the planet keeps its last factory");
  if (action === "info") return { ok: true };
  if (action === "destroyAll")
    for (const item of builtItems(p, kind)) demolish(p, item, d);
  else demolish(p, builtItems(p, kind)[0], d);
  return { ok: true };
};
