// Port of the per-turn economy tick g_00425730 (modules/economy/tick.c), composed from the phases:
//   1/2 setup: yield rows (DAT_00509a20) and prod_b cleared, provision totals zero      (here)
//   3/4/5a queue items to ship nodes / site items / sub-lists  (ported for order items below type 1000: finished order -> building item;
//          not ported: ship designs (type >= 1000, g_004ae5b0 needs fleets); the type-record growth g_00422dc0 is growTowardTypeCaps)
//   5b stock sharing                                           (NOT ported: it only acts on item sub-lists)
//   5c-1 tickPlanetOutput, 5c-2 tickFoodBalance + tickCountPositive, 5c-3a tickStockPay   (ported)
//   5c-3b tail: planet_idle (g_00423800, the planner that appends the type-119 item) is a hook; message/ship parts need fleets
// Planets must be passed in native order (reverse star order, see king_planets.json rule) because the balance phase scans
// "the other planets of the empire" in array order.
import { PER_EMPIRE } from "./tickOutput";
import { tickCountPositive, tickFoodBalance, tickStockPay } from "./tickBalance";
import { computeNeed, NeedTables, planetIdle, type PlannerData } from "./planner";
import { payItemSublist, shareStock } from "./tickQueue";
import { KIND } from "./planetGen";
import { addFleetUpkeep, disbandUnpaidFleets, type UpkeepEnv } from "./fleetUpkeep";
import {
  INCOME_WINDOW_MONTHS,
  planetRate,
  tickPlanetOutput,
  type EconPlanet,
  type Item,
  type TickOutTables,
} from "./tickOutput";
import { isOrderType, isProjectOrderType, isShipOrderType, PROJECT_ORDER_TYPE } from "./itemTypes";

export type TickEconomyOpts = {
  localEmpire: number;
  difficulty?: number; // DAT_004dd17f (1 / 2 / other)
  rows?: Float64Array; // DAT_00509a20 (81 floats), cleared at the start; the ship-yield pass (fleets) writes it before the output phase
  /** A paid ship order (item type >= 1000): deliver the ship (native 004ae5b0); true removes the item. Omitted = such items just wait. */
  finishShip?: (planet: EconPlanet, item: Item) => boolean;
  /** Not native: true when an enemy fleet sits at the planet's star. The local empire's ship orders there are not paid (nor shared to) that month,
   *  so the buildings queued behind them get the production and stock; the ship is paid again once the enemy is gone. */
  enemyAtStar?: (planet: EconPlanet) => boolean;
  /** A finished order item became its building (native 00425730 posts message kind 5 here): the planet and the new building item. */
  onBuildingBuilt?: (planet: EconPlanet, building: Item) => void;
  /** The fleet upkeep (fleetUpkeep.ts): the ship groups load the demand rows first, the tail cuts the fleets that could not be paid. Omitted = fleets cost nothing. */
  fleetUpkeep?: Omit<UpkeepEnv, "produced">;
  planner?: PlannerData; // tail phase: the idle planner for planets of active empires with no ship item (type > 0x6e); omitted = skipped
};

export function tickEconomy(
  t: TickOutTables,
  planets: EconPlanet[],
  o: TickEconomyOpts,
): { rows: Float64Array; counts: number[]; due: number } {
  const rows = o.rows ?? new Float64Array(81);
  rows.fill(0);
  t.prodB.fill(0);
  if (o.fleetUpkeep) {
    addFleetUpkeep(rows, o.fleetUpkeep.galaxy.fleets);
  }
  for (const p of t.prov) {
    p.total = 0;
  }
  for (const p of planets) {
    p.incomeHistory.push(planetRate(t, p)); // the rate before this tick: the economy screen shows how it changed over the last year
    if (p.incomeHistory.length > INCOME_WINDOW_MONTHS) {
      p.incomeHistory.shift();
    }
  }
  // per-planet queue pass (tick.c): each planet first grows its +0x10..+0x24 floats toward the cap of its planet type, and after
  // the item loop its +0x54 is cleared
  // phase 5a per planet in native order: items with a sub-list are paid from the stock (phase 3/4 for a finished item below)
  let due = 0;
  const shipsPaused = (p: EconPlanet) => p.empire === o.localEmpire && !!o.enemyAtStar?.(p);
  for (const p of planets) {
    const pauseShips = shipsPaused(p);
    if (o.planner) {
      growTowardTypeCaps(p, o.planner.types[p.type]);
    }
    for (let i = 0; i < p.items.length;) {
      const it = p.items[i];
      const ship = isShipOrderType(it.type);
      if (ship) {
        if (pauseShips) {
          it.paused = true;
        } else {
          delete it.paused;
        }
      }
      if (ship && pauseShips) {
        due++;
      } else if (it.sub && it.sub.length) {
        payItemSublist(p, it, o.planner?.freePaymentOf?.(p.empire) ?? (o.difficulty ?? 0) > 1, o.localEmpire);
      } else if (isProjectOrderType(it.type) && o.planner) {
        // phase 3/4 (asm 0042587a..): a finished order item (its sub-list is used up) is replaced by the real building item
        // of type - 0x6f, appended to the queue, and the planet's +0x70 is cleared. Ship orders (type >= 1000) go to `finishShip`, the fleet side (g_004ae5b0).
        p.items.splice(i, 1);
        const building = finishedItem(it, o.planner.tables);
        p.items.push(building);
        p.plannerState = "idle";
        o.onBuildingBuilt?.(p, building);
        continue;
      } else if (ship && o.finishShip) {
        if (o.finishShip(p, it)) {
          p.items.splice(i, 1);
          continue;
        }
        due++;
      } else if (isOrderType(it.type)) {
        due++;
      }
      i++;
    }
    p.production = 0;
  }
  const shareFlags = new Uint8Array(90);
  shareStock(planets, shareFlags, (it) => !!it.paused);
  tickPlanetOutput(t, planets, o.localEmpire);
  tickFoodBalance(planets);
  const counts = tickCountPositive(rows);
  tickStockPay(rows, t.prodB, planets, counts, o.localEmpire, o.difficulty ?? 0, o.planner?.payMultiplierOf);
  if (o.fleetUpkeep) {
    disbandUnpaidFleets({ ...o.fleetUpkeep, produced: t.prodB }, rows, counts);
  }
  if (o.planner) {
    // tail: g_004231f0(0) rebuilds the need table from the planets as they are now, then every empire's idle planets plan in empire order
    const need = new NeedTables();
    computeNeed(need, planets, o.planner);
    for (let i = 0; i < 81; i++) {
      if (shareFlags[i]) {
        need.flags[i] = 1;
      }
    }
    for (let e = 0; e < 9; e++) {
      for (const p of planets) {
        if (p.empire !== e || p.items.some((it) => isOrderType(it.type))) {
          continue;
        }
        if (p.plannerState === "queued") {
          p.plannerState = "idle";
        }
        planetIdle(p, need, planets, o.planner);
      }
    }
  }
  return { rows, counts, due };
}

/** g_00422dc0: the six floats at +0x10..+0x24 of a planet grow by the type's step (type record +0x28..) each month until they reach
 *  the type's cap (type record +0x4c..). A float already at or over its cap stays. */
export function growTowardTypeCaps(planet: EconPlanet, typeRecord: DataView | undefined): void {
  if (!typeRecord) {
    return;
  }
  for (let k = 0; k < 6; k++) {
    if (planet.typeStat(k) < typeRecord.getFloat32(0x4c + 4 * k, true)) {
      planet.setTypeStat(k, typeRecord.getFloat32(0x28 + 4 * k, true) + planet.typeStat(k));
    }
  }
}

/** The building item a finished order item (type 0x6f + k, w8 = DAT_00509b90 index li) turns into: type k, one cost node by
 *  init_item_cost_node (FUN_00424db0), amount DAT_0050aa88[k + li * 12]; k >= 12 gets none. */
function finishedItem(order: Item, tables: PlannerData["tables"]): Item {
  const k = order.type - PROJECT_ORDER_TYPE;
  const li = order.w8 ?? 0;
  const costs = k < 12 && k in KIND ? [{ kind: KIND[k], amt: tables.itemAmt[k + li * PER_EMPIRE] }] : null;
  return { type: k, costs, ...(order.w8 ? { w8: order.w8 } : {}) };
}
