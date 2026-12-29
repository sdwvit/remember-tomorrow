import type { Engine } from "../types";
import type { EngineCtx } from "../context";
import { slowestSpeed } from "../ai/fleetmove";
import {
  boardingProblem,
  fleetMenuItems,
  fuelRoute,
  hostileStar,
  playerPass,
  playerRoute,
  slotChoices,
  unsafeStar,
  tripFuel,
} from "../ai/playerorders";
import { atWarWith, hostileTo } from "../ai/playercolony";

/** The player's fleet context menu (native fleet menu, ai/playerorders.ts): only fleets at a star that belong to the player have one. */
export function fleetMenus(ctx: EngineCtx): Pick<Engine, "boardingProblem" | "fleetMenu" | "fleetSlots" | "routePreview"> {
  const ownFleet = (fleetId: number) => {
    const g = ctx.aiGalaxy;
    const f = g?.fleets.find((q) => q.id === fleetId);
    return g && f?.star && f.owner === g.player ? { g, f } : undefined;
  };
  return {
    boardingProblem(fleetId) {
      const g = ctx.aiGalaxy;
      const fleet = g?.fleets.find((f) => f.id === fleetId && f.owner === g.player);
      return g && fleet ? boardingProblem(g, fleet) : null;
    },
    fleetMenu(fleetId) {
      const own = ownFleet(fleetId);
      return own ? fleetMenuItems(own.g, own.f) : [];
    },
    routePreview(fleetId, starId, safe) {
      const own = ownFleet(fleetId);
      const target = own?.g.stars.find((s) => s.id === starId);
      if (!own || !target || target === own.f.star || own.f.route.length > 0) {
        return null;
      }
      const { g, f } = own;
      const ai = ctx.aiContext?.({ tick: ctx.tick, rng: ctx.rng });
      const hostile = ai ? unsafeStar(g, hostileTo(ai, g.player)) : () => false;
      const atWar = ai ? hostileStar(atWarWith(ai, g.player)) : () => false;
      const avoid = safe ? hostile : undefined;
      const route = playerRoute(g, f, target, avoid);
      if (!route) {
        // no route the fuel covers, even refuelling on the way: the fuel short on the route that needs the least extra fuel (null when there is no path at all)
        const pass = playerPass(avoid);
        const any = fuelRoute(g, f, target, Infinity, pass);
        if (!any) {
          // the safe route is shut by hostile stars where the shortest route has a way
          return safe && fuelRoute(g, f, target, Infinity, playerPass())
            ? { stars: [], days: 0, fuel: 0, blocked: true }
            : null;
        }
        let lo = 0,
          hi = Math.ceil(any.reduce((d, s, i) => d + (i ? any[i - 1].links.find((l) => l.star === s)!.dist : 0), 0)),
          best = any;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1,
            r = fuelRoute(g, f, target, mid, pass);
          if (r) {
            hi = mid;
            best = r;
          } else {
            lo = mid;
          }
        }
        best = fuelRoute(g, f, target, hi, pass) ?? best;
        const short = tripFuel(g, f, best).short!;
        return { stars: [], days: 0, fuel: 0, noFuel: { need: Math.ceil(short.need), have: Math.floor(short.have) } };
      }
      // a native step moves the fleet 3 x its speed along the hop and lasts 3 days; the days add up the hops
      let steps = 0;
      const risky: number[] = [];
      for (let i = 0; i + 1 < route.length; i++) {
        steps += Math.ceil(route[i].links.find((l) => l.star === route[i + 1])!.dist / (slowestSpeed(f) * 3));
        if (atWar(route[i + 1])) {
          risky.push(i);
        }
      }
      return {
        stars: route.map((s) => s.id),
        days: steps * 3,
        fuel: Math.ceil(tripFuel(g, f, route).used),
        risky,
        hostile: risky.length > 0, // the risk line goes with the red legs
      };
    },
    fleetSlots(fleetId, order) {
      const own = ownFleet(fleetId);
      return own ? slotChoices(own.g, own.f, order) : [];
    },
  };
}
