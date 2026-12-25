import { NO_EMPIRE, type Galaxy, type ShipGroup } from "../ai/model";
import { designModeOf } from "../ai/tuning";
import { plannedProduction } from "./buildtime";

// 0042ca10 returns unused production only when the ship reaches full health.
function repair(group: ShipGroup, production: number, cost: number): number {
  const max = group.design.health;
  const missing = max - group.count;
  const gain = cost > 0 ? (max * 5 * production) / cost : max;
  group.count = Math.min(max, Math.trunc(group.count + gain));
  return gain > missing ? production * ((gain - missing) / gain) : 0;
}

// 0042caf0: each colony shares one monthly budget across resident fleets in list order.
export function repairShips(g: Galaxy): void {
  for (const planet of g.planets) {
    if (planet.empire === NO_EMPIRE || !planet.star.fleets.length) {
      continue;
    }
    let remaining: number | undefined;
    colony: for (const fleet of planet.star.fleets) {
      if ((g.races[fleet.owner]?.partners[planet.empire] ?? 0) < 3) {
        continue;
      }
      for (const group of fleet.groups) {
        for (let i = 0; i <= group.children.length; i++) {
          const ship = group.children[i] ?? group;
          const design = ship.design;
          if (ship.count >= design.health) {
            continue;
          }
          remaining ??= plannedProduction(planet);
          if (remaining <= 0) {
            break colony;
          }
          let cost = design.productionCost;
          if (cost === undefined) {
            // Older saves only have the rounded capacity from createDesign.
            const mode = designModeOf(g, fleet.owner);
            cost = design.capacity * ([8, 12, 16][mode] ?? 8);
          }
          remaining = repair(ship, remaining, cost);
          if (remaining <= 0) {
            break colony;
          }
        }
      }
    }
  }
}
