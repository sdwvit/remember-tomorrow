import type { Engine } from "../types";
import type { EngineCtx } from "../context";
import { fleetMenuItems, slotChoices } from "../ai/playerorders";

/** The player's fleet context menu (native fleet menu, ai/playerorders.ts): only fleets at a star that belong to the player have one. */
export function fleetMenus(
  ctx: EngineCtx,
): Pick<Engine, "fleetMenu" | "fleetSlots"> {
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
    fleetSlots(fleetId, order) {
      const own = ownFleet(fleetId);
      return own ? slotChoices(own.g, own.f, order) : [];
    },
  };
}
