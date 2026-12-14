import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import {
  attackFleet,
  landOnSlot,
  fleetMenuItems,
  orderRoute,
  cancelRoute,
  startAutoColonize,
  cancelAutoColonize,
  boardColonists,
  boardTroops,
} from "../ai/playerorders";
import { accepted, fail } from "./result";

/** An order for one of the player's fleets at a star; it must be one the fleet menu offers. */
export function fleetOrder(ctx: EngineCtx, cmd: Extract<Command, { type: "fleetOrder" }>): CommandResult {
  const g = ctx.aiGalaxy;
  if (!g) {
    return fail(ctx, "no-economy", "fleet orders need the AI galaxy");
  }
  const fleet = g.fleets.find((f) => f.id === cmd.fleetId);
  if (!fleet || !fleet.star) {
    return fail(ctx, "unknown-entity", `fleet ${cmd.fleetId}`);
  }
  if (fleet.owner !== g.player) {
    return fail(ctx, "refused", "not the player's fleet");
  }
  const orderCtx = () => ctx.aiContext!({ tick: ctx.tick, rng: ctx.rng });
  if (!fleetMenuItems(g, fleet).includes(cmd.order)) {
    return fail(ctx, "refused", `order ${cmd.order} is not offered`);
  }
  if (cmd.order === "route") {
    const target = g.stars.find((s) => s.id === cmd.starId);
    if (!target) {
      return fail(ctx, "unknown-entity", `star ${String(cmd.starId)}`);
    }
    if (!orderRoute(g, fleet, target)) {
      return fail(ctx, "refused", "no route within the fleet's range");
    }
  } else if (cmd.order === "cancelRoute") {
    cancelRoute(fleet);
  } else if (cmd.order === "attack") {
    const enemy = g.fleets.find((f) => f.id === cmd.targetFleetId);
    if (!enemy || !attackFleet(orderCtx(), fleet, enemy)) {
      return fail(ctx, "refused", "no such enemy fleet here");
    }
  } else if (cmd.order === "colonize" || cmd.order === "landColonists" || cmd.order === "landTroops") {
    if (!landOnSlot(orderCtx(), fleet, cmd.order, cmd.slot ?? -1)) {
      return fail(ctx, "refused", "that planet cannot be used");
    }
  } else if (cmd.order === "autoColonize") {
    startAutoColonize(fleet);
  } else if (cmd.order === "cancelAutoColonize") {
    cancelAutoColonize(fleet);
  } else if (!(cmd.order === "boardColonists" ? boardColonists(g, fleet) : boardTroops(g, fleet))) {
    return fail(ctx, "refused", "nothing to load");
  }
  return accepted(ctx, cmd, "fleet");
}
