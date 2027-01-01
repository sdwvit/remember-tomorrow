// A planet changes hands: colonised by a colony ship or conquered by an invasion (native 0042f850).
// What the previous owner had queued on it is cleaned up, an invaded planet is reset to a poor start, and an AI owner lets the planner look at it (00423800).
import { trackConquest } from "../ai/willingness";
import { resetGate } from "../tomorrowGate";
import { recordTransfer } from "../mergerHistory";
import type { MsvcRng } from "../rng";
import { logMessage, MESSAGE_KIND } from "../ai/messages";
import { takePlanBySerial } from "../ai/plans";
import type { Empire, Galaxy, Star } from "../ai/model";
import { NO_EMPIRE } from "../ai/model";
import { ftol, PER_LI, type EconPlanet, type Item, type TickOutTables } from "./tickOutput";
import { computeNeed, NeedTables, planetIdle, type PlannerData } from "./planner";
import { isShipOrderType } from "./itemTypes";

/** Queue items below this type are buildings, from here on they are orders for ships. */
/** Building types the invasion never destroys: the spaceport-like 5 and the colony complex 11. */
const KEPT_BUILDINGS = new Set([5, 0xb]);
/** Building types of which the last remaining one among 8, 9 and 11 is kept. */
const PROTECTED_LAST = new Set([7, 8, 9]);
const COUNTED_FOR_LAST = new Set([8, 9, 0xb]);
const SPACEPORT = 5;
/** Chance (percent) that an invasion destroys a building. */
const DESTROY_PERCENT = 50;
const INVADED_BASE_PRODUCTION = 500;
const COLONY_BONUS = { stock48: 10000, stock50: 1000, stock5c: 1000 };
const MSG_PLANET_CAPTURED = "Planet captured: ";
const KIND_PLANET_NEWS = MESSAGE_KIND.planetCaptured;

export type ColonizeEnv = {
  g: Galaxy;
  tables: TickOutTables;
  planner: PlannerData;
  rng: MsvcRng;
};

/** Walks the queue of a planet that changes hands. Returns the build value of what stays (summed price of the kept buildings). */
const clearForeignQueue = (env: ColonizeEnv, planet: EconPlanet, previous: Empire, invaded: boolean): number => {
  const { g, tables, rng } = env;
  let kept = 0;
  const survivors: Item[] = [];
  const items = planet.items;
  items.forEach((item, at) => {
    if (isShipOrderType(item.type)) {
      takePlanBySerial(g, previous, item.w8 ?? 0);
      return;
    }
    const destroyed = invaded && rng.rand() % 100 < DESTROY_PERCENT;
    let keep = KEPT_BUILDINGS.has(item.type) || !destroyed;
    if (!keep && PROTECTED_LAST.has(item.type)) {
      keep = items.slice(at).filter((x) => COUNTED_FOR_LAST.has(x.type)).length === 1;
    }
    if (!keep) {
      return;
    }
    kept = ftol(kept + tables.loVal[(item.w8 ?? 0) * PER_LI + item.type]);
    survivors.push(item);
  });
  planet.items = survivors;
  return kept;
};

/** A conquered planet starts poor: production for the kept buildings plus a base, and it always has a spaceport. */
const resetInvadedPlanet = (planet: EconPlanet, keptValue: number, tables: TickOutTables): void => {
  planet.stock5c = keptValue + INVADED_BASE_PRODUCTION;
  planet.stock50 = INVADED_BASE_PRODUCTION;
  planet.stock48 = (keptValue + INVADED_BASE_PRODUCTION) * 10;
  if (!planet.items.some((item) => item.type === SPACEPORT)) {
    planet.items.push({ type: SPACEPORT, costs: null });
    planet.stock50 -= tables.loVal[SPACEPORT]; // the new spaceport is paid from the stock (DAT_00509fb4 = loVal[type 5])
  }
  if (planet.plannerState === "queued") {
    planet.plannerState = "idle";
  }
};

/** native 0042f850 (slot, star, newOwner, invaded): the planet number `slot` of `star` goes to `newOwner`. */
export const changePlanetOwner = (
  env: ColonizeEnv,
  slot: number,
  star: Star,
  newOwner: Empire,
  invaded: boolean,
): void => {
  const { g } = env;
  const planet = g.planets.filter((p) => p.star === star)[slot];
  if (planet === undefined) {
    return;
  }
  const previous = planet.owner as Empire;
  if (previous === newOwner) {
    planet.stock48 += COLONY_BONUS.stock48;
    planet.stock50 += COLONY_BONUS.stock50;
    planet.stock5c += COLONY_BONUS.stock5c;
  } else if (previous !== NO_EMPIRE) {
    const kept = clearForeignQueue(env, planet, previous, invaded);
    if (invaded) {
      if (newOwner !== NO_EMPIRE) {
        resetGate(g, previous, star, slot);
      }
      resetInvadedPlanet(planet, kept, env.tables);
    }
  }
  if (previous === g.player && newOwner !== g.player) {
    logMessage(g, KIND_PLANET_NEWS, star, MSG_PLANET_CAPTURED + star.name, [star.name]);
  }
  if (previous !== newOwner) {
    if (planet.relic && g.relics) {
      g.relics.held = 0;
      delete g.attackScores;
      for (const ai of g.ai) {
        ai.due = true;
      }
    }
    delete planet.integration;
    recordTransfer(g, planet.planetId, previous, newOwner);
  }
  planet.owner = newOwner;
  if (previous !== newOwner) {
    trackConquest(g);
  }
  if (newOwner !== g.player) {
    const need = new NeedTables();
    computeNeed(need, g.planets, env.planner);
    planetIdle(planet, need, g.planets, env.planner);
  }
};
