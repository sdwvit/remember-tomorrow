// The economy screen's PLANET LIST and SPACEPORT buttons (native click handlers 0042b370 and 0042bf00), without the drawing.
import { PROJECT_KINDS } from "../nativeWords";
import { isShipOrderType, PROJECT_ORDER_TYPE } from "./itemTypes";
import type { EconPlanet } from "./tickOutput";

/** The item type of the spaceport building (hasType5 in tickBalance.ts). */
export const SPACEPORT_TYPE = 5;
/** Native resource kinds 0..5 = planet stock floats at +0x34 + 4 * kind (name table at VA 0x4e1b20: Burmiton, Riidium, Iron, Organics, Plutonium, Provisions). */
export const RESOURCE_COUNT = 6;
/** Share of a sent amount that arrives (0042b740 divides by 1.2). */
export const TRANSFER_LOSS = 1.2;
/** The planet list window shows this many rows at most (planet_table.c ECON_ORDER_MAX). */
const LIST_ROWS_MAX = 1000;

export type PlanetListColumn = "name" | "type" | "workers" | "population" | "research" | "production" | "task";
/** null = planet array order (native econ_sort_col = -1). */
export type PlanetListSort = {
  column: PlanetListColumn;
  descending: boolean;
} | null;
export type PlanetListRow = {
  planetId: number;
  name: string;
  type: string;
  workers: number;
  population: number;
  research: number;
  production: number;
  task: string;
};

/** A header click (planet_table.c econ_sort_click): a new column sorts ascending, the same column again reverses. */
export function nextPlanetSort(sort: PlanetListSort, column: PlanetListColumn): PlanetListSort {
  return sort?.column === column ? { column, descending: !sort.descending } : { column, descending: false };
}

const compareText = (a: string, b: string): number => {
  // strcmp on cp1251 bytes ~ code points of the decoded text
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
};
const COMPARE: Record<PlanetListColumn, (a: PlanetListRow, b: PlanetListRow) => number> = {
  name: (a, b) => compareText(a.name, b.name),
  type: (a, b) => compareText(a.type, b.type),
  workers: (a, b) => a.workers - b.workers,
  population: (a, b) => a.population - b.population,
  research: (a, b) => a.research - b.research,
  production: (a, b) => a.production - b.production,
  task: (a, b) => compareText(a.task, b.task),
};

/** The owned planets in display order (planet_table.c econ_build_order: array order, then a stable sort by the clicked column). */
export function sortPlanetList(rows: readonly PlanetListRow[], sort: PlanetListSort): PlanetListRow[] {
  const list = rows.slice(0, LIST_ROWS_MAX);
  if (!sort) {
    return list;
  }
  const cmp = COMPARE[sort.column];
  return list.sort((a, b) => (sort.descending ? cmp(b, a) : cmp(a, b))); // Array.sort is stable
}

/** The "Building" cell: the first order still in progress (the top row of planetQueue), "-" when none. Built buildings (type < 0x6f) come first in the item list and are skipped. */
export function taskName(planet: EconPlanet): string {
  const head = planet.items.find((it) => it.type >= PROJECT_ORDER_TYPE);
  if (!head) {
    return "-";
  }
  const name = isShipOrderType(head.type) ? (head.shipName ?? "") : (PROJECT_KINDS[head.type - PROJECT_ORDER_TYPE] ?? "");
  return name === "" ? "-" : name;
}

/** The row of one planet: free workers +0x50, population +0x5c, research +0x60, production +0x54, each truncated to int as the native table prints them. */
export const planetListRow = (planetId: number, name: string, type: string, planet: EconPlanet): PlanetListRow => ({
  planetId,
  name,
  type,
  workers: Math.trunc(planet.freeStock),
  population: Math.trunc(planet.population),
  research: Math.trunc(planet.research),
  production: Math.trunc(planet.production),
  task: taskName(planet),
});

const hasSpaceport = (p: EconPlanet): boolean => p.items.some((it) => it.type === SPACEPORT_TYPE);
export const stockOf = (p: EconPlanet, resource: number): number => p.stock(resource);

/** Step 1 (0042bf00): the resources of the planet with stock > 0; empty when the player owns no other planet (the button does nothing then). */
export function spaceportResources(from: EconPlanet, ownedOthers: number): number[] {
  if (ownedOthers === 0) {
    return [];
  }
  return Array.from({ length: RESOURCE_COUNT }, (_, k) => k).filter((k) => stockOf(from, k) > 0);
}

/** Step 2 (0042ba20): the other owned planets that have a spaceport. */
export const spaceportDestinations = <T extends { planet: EconPlanet }>(others: readonly T[]): T[] =>
  others.filter((o) => hasSpaceport(o.planet));

/** 0042b740: the amount leaves the source; the destination gets amount / 1.2. An amount of the whole stock or more empties the source. Returns false when nothing moves. */
export function transferStock(from: EconPlanet, to: EconPlanet, resource: number, amount: number): boolean {
  const stock = stockOf(from, resource);
  if (!(amount > 0) || !(stock > 0)) {
    return false;
  }
  const sent = Math.min(amount, stock);
  from.setStock(resource, amount < stock ? stock - amount : 0);
  to.setStock(resource, stockOf(to, resource) + sent / TRANSFER_LOSS);
  return true;
}
