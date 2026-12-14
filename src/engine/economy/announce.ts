import type { Galaxy } from "../ai/model";
import { logMessage, MESSAGE_KIND } from "../ai/messages";
import { BUILDING_NAMES, hasAutomaton } from "./projects";
import type { EconPlanet, Item } from "./tickOutput";
import { isOrderType } from "./itemTypes";

/** Journal line "Здание построено: <name>" (native 00425730, kind 5): only for the player's planets without an automaton whose queue holds fewer than 2 orders. */
export function announceBuilding(
  g: Galaxy,
  planet: EconPlanet,
  building: Item,
): void {
  if (planet.owner !== g.player || hasAutomaton(planet)) return;
  if (planet.items.filter((it) => isOrderType(it.type)).length >= 2) return;
  const name = BUILDING_NAMES[building.type] ?? "";
  logMessage(
    g,
    MESSAGE_KIND.buildingBuilt,
    planet.star,
    `Здание построено: ${name}`,
    [name],
  );
}
