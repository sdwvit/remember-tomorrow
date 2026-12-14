// The fleet table of the economy screen's КОСМОПОРТ window: the player's fleets that stand at the planet's star.
// (No native fleet-table window is known; the columns are what the native fleet panel and fleet menu already show: name, ship count, model, speed, fuel range.)
import type { Fleet, Star } from "./model";

export const FLEET_TABLE_COLUMNS = [
  "name",
  "ships",
  "model",
  "speed",
  "range",
] as const;
export type FleetTableColumn = (typeof FLEET_TABLE_COLUMNS)[number];
export type FleetTableRow = {
  fleetId: number;
  name: string;
  ships: number;
  /** The design names of the groups with their ship counts, "Name x3, Other x1". */
  model: string;
  /** The slowest group's design speed (004aa780: at least 3); null while a design has no speed. */
  speed: number | null;
  /** The smallest jump range (group +0x18, the fuel) among the groups; null while none is known. */
  range: number | null;
};

const MIN_SPEED = 3; // 004aa780
const summary = (f: Fleet): string => {
  const counts = new Map<string, number>();
  for (const g of f.groups)
    counts.set(g.design.name, (counts.get(g.design.name) ?? 0) + g.count);
  return [...counts].map(([name, n]) => `${name} x${n}`).join(", ");
};

/** The fleets of `owner` that stand still at `star`, in fleet-list order. */
export function fleetTable(
  fleets: readonly Fleet[],
  star: Star,
  owner: number,
): FleetTableRow[] {
  return fleets
    .filter((f) => f.owner === owner && f.star === star && f.route.length === 0)
    .map((f) => {
      const speeds = f.groups.map((g) => g.design.speed);
      const ranges = f.groups
        .map((g) => g.range ?? g.design.range)
        .filter((r): r is number => r !== undefined);
      return {
        fleetId: f.id,
        name: f.name,
        ships: f.groups.reduce((n, g) => n + g.count, 0),
        model: summary(f),
        speed:
          speeds.length === 0 || speeds.some((s) => s === undefined)
            ? null
            : Math.max(MIN_SPEED, Math.min(...(speeds as number[]))),
        range: ranges.length === 0 ? null : Math.min(...ranges),
      };
    });
}
