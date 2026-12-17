import type { Engine } from "../types";
import type { EngineCtx } from "../context";
import { slowestSpeed } from "../ai/fleetmove";
import { fleetMenuItems, planRoute, refuelsAt, slotChoices } from "../ai/playerorders";

/** The player's fleet context menu (native fleet menu, ai/playerorders.ts): only fleets at a star that belong to the player have one. */
export function fleetMenus(
  ctx: EngineCtx,
): Pick<Engine, "fleetMenu" | "fleetSlots" | "routePreview"> {
  const ownFleet = (fleetId: number) => {
    const g = ctx.aiGalaxy;
    const f = g?.fleets.find((q) => q.id === fleetId);
    return g && f?.star && f.owner === g.player ? { g, f } : undefined;
  };
  return {
    fleetMenu(fleetId) {
      const own = ownFleet(fleetId);
      return own ? fleetMenuItems(own.g, own.f) : [];
    },
    routePreview(fleetId, starId) {
      const own = ownFleet(fleetId);
      const target = own?.g.stars.find((s) => s.id === starId);
      if (!own || !target || target === own.f.star || own.f.route.length > 0) {
        return null;
      }
      const route = planRoute(own.g, own.f, target);
      if (!route) {
        return null;
      }
      // a native step moves the fleet 3 x its speed along the hop and lasts 3 days; the days add up the hops
      // the fuel is what the longest stretch between two refuelling stars burns (a friendly star refills the tank, as in planRoute)
      let steps = 0,
        fuel = 0,
        leg = 0;
      for (let i = 0; i + 1 < route.length; i++) {
        const d = route[i].links.find((l) => l.star === route[i + 1])!.dist;
        if (refuelsAt(own.g, route[i], own.f)) {
          leg = 0;
        }
        leg += d;
        fuel = Math.max(fuel, leg);
        steps += Math.ceil(d / (slowestSpeed(own.f) * 3));
      }
      return { stars: route.map((s) => s.id), days: steps * 3, fuel: Math.ceil(fuel) };
    },
    fleetSlots(fleetId, order) {
      const own = ownFleet(fleetId);
      return own ? slotChoices(own.g, own.f, order) : [];
    },
  };
}
