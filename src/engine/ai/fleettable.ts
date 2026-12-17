// The fleet table of the economy screen's КОСМОПОРТ window: every fleet of the player, wherever it is.
// (No native fleet-table window is known; the columns are what the native fleet panel and fleet menu already show: name, ship count, model, speed, fuel range.)
import { fuelOf } from "./equip";
import type { Fleet, ShipDesign } from "./model";

export const FLEET_TABLE_COLUMNS = ["name", "ships", "model", "speed", "range"] as const;
export type FleetTableColumn = (typeof FLEET_TABLE_COLUMNS)[number];
export type FleetTableRow = {
  fleetId: number;
  name: string;
  ships: number;
  /** The design names with their ship counts, "Name x3, Other x1" (as the fleet panel's Model line). */
  model: string;
  /** The slowest group's design speed (004aa780: at least 3); null while a design has no speed. */
  speed: number | null;
  /** The smallest fuel tank volume (the Constructor's "Fuel tank volume") among the groups; null while none is known. */
  range: number | null;
};

const MIN_SPEED = 3; // 004aa780
/** The design's tank volume: the fitted fuel specials, a stock design's summed tanks, else the design range (design.range is the map's link-length sum, not the tanks). */
const tankOf = (d: ShipDesign): number | undefined => {
  const fitted = d.items ? fuelOf(d.items) : 0;
  return fitted > 0 ? fitted : (d.fuelTank ?? d.range);
};
const summary = (f: Fleet): string => {
  const counts = new Map<string, number>();
  for (const g of f.groups) {
    counts.set(g.design.name, (counts.get(g.design.name) ?? 0) + 1); // a group is one ship, its count is that ship's hit points (fleetViews)
  }
  return [...counts].map(([name, n]) => `${name} x${n}`).join(", ");
};

/** All fleets of `owner`, docked or flying, in fleet-list order. */
export function fleetTable(fleets: readonly Fleet[], owner: number): FleetTableRow[] {
  return fleets
    .filter((f) => f.owner === owner)
    .map((f) => {
      const speeds = f.groups.map((g) => g.design.speed);
      const ranges = f.groups.map((g) => tankOf(g.design)).filter((r): r is number => r !== undefined);
      return {
        fleetId: f.id,
        name: f.name,
        ships: f.groups.length,
        model: summary(f),
        speed:
          speeds.length === 0 || speeds.some((s) => s === undefined)
            ? null
            : Math.max(MIN_SPEED, Math.min(...(speeds as number[]))),
        range: ranges.length === 0 ? null : Math.min(...ranges),
      };
    });
}
