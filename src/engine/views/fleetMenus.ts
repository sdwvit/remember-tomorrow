import type { Engine } from "../types";
import type { EngineCtx } from "../context";
import { slowestSpeed } from "../ai/fleetmove";
import { findRoute, fleetMenuItems, fuelRoute, playerRoute, slotChoices, tripFuel } from "../ai/playerorders";

/** The player's fleet context menu (native fleet menu, ai/playerorders.ts): only fleets at a star that belong to the player have one. */
export function fleetMenus(ctx: EngineCtx): Pick<Engine, "fleetMenu" | "fleetSlots" | "routePreview"> {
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
      const route = playerRoute(own.g, own.f, target);
      if (!route) {
        // no route the fuel covers, even refuelling on the way: the fuel short on the route that needs the least extra fuel (null when there is no path at all)
        const any = findRoute(own.g, own.f, target);
        if (!any) {
          return null;
        }
        let lo = 0,
          hi = Math.ceil(any.reduce((d, s, i) => d + (i ? any[i - 1].links.find((l) => l.star === s)!.dist : 0), 0)),
          best = any;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1,
            r = fuelRoute(own.g, own.f, target, mid);
          if (r) {
            hi = mid;
            best = r;
          } else {
            lo = mid;
          }
        }
        best = fuelRoute(own.g, own.f, target, hi) ?? best;
        const short = tripFuel(own.g, own.f, best).short!;
        return { stars: [], days: 0, fuel: 0, noFuel: { need: Math.ceil(short.need), have: Math.floor(short.have) } };
      }
      // a native step moves the fleet 3 x its speed along the hop and lasts 3 days; the days add up the hops
      let steps = 0;
      for (let i = 0; i + 1 < route.length; i++) {
        steps += Math.ceil(route[i].links.find((l) => l.star === route[i + 1])!.dist / (slowestSpeed(own.f) * 3));
      }
      return { stars: route.map((s) => s.id), days: steps * 3, fuel: Math.ceil(tripFuel(own.g, own.f, route).used) };
    },
    fleetSlots(fleetId, order) {
      const own = ownFleet(fleetId);
      return own ? slotChoices(own.g, own.f, order) : [];
    },
  };
}
