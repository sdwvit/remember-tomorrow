import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import {
  availableHangar,
  boardingCost,
  attackFleet,
  landOnSlot,
  fleetMenuItems,
  orderRoute,
  cancelRoute,
  startAutoColonize,
  cancelAutoColonize,
  startAutoScout,
  cancelAutoScout,
  startAutoTroops,
  cancelAutoTroops,
  boardColonists,
  boardTroops,
  pickUpSatellites,
  deploySatellites,
  breakDownFleet,
  unsafeStar,
} from "../ai/playerorders";
import { atWarWith, hostileTo } from "../ai/playercolony";
import { createFleet, releaseGroupRefs, removeFleet } from "../ai/fleetops";
import { isSatellite, isHangarCraft, hangarDivisor, type Fleet, type ShipGroup } from "../ai/model";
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
    const ai = orderCtx();
    const avoid = cmd.safe ? unsafeStar(g, hostileTo(ai, g.player)) : undefined;
    if (!orderRoute(g, fleet, target, avoid, atWarWith(ai, g.player))) {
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
  } else if (cmd.order === "autoScout") {
    startAutoScout(fleet);
  } else if (cmd.order === "cancelAutoScout") {
    cancelAutoScout(fleet);
  } else if (cmd.order === "autoTroops") {
    startAutoTroops(fleet);
  } else if (cmd.order === "cancelAutoTroops") {
    cancelAutoTroops(fleet);
  } else if (cmd.order === "pickUpSatellites") {
    pickUpSatellites(g, fleet);
  } else if (cmd.order === "deploySatellites") {
    deploySatellites(g, fleet);
  } else if (cmd.order === "breakDownFleet") {
    breakDownFleet(g, fleet);
  } else if (!(cmd.order === "boardColonists" ? boardColonists(g, fleet) : boardTroops(g, fleet))) {
    return fail(ctx, "refused", "nothing to load");
  }
  return accepted(ctx, cmd, "fleet");
}

/** The groups (one per ship) of the picked designs: all of them, or only the first `counts[name]` ships of a design. */
const pickedGroups = (groups: readonly ShipGroup[], designs: readonly string[], counts?: Record<string, number>) => {
  const left = new Map(
    designs.map((n) => [n, counts && Object.hasOwn(counts, n) ? (counts[n] ?? Infinity) : Infinity]),
  );
  const moved = new Set<ShipGroup>();
  for (const grp of groups) {
    const n = left.get(grp.design.name) ?? 0;
    if (n > 0) {
      moved.add(grp);
      left.set(grp.design.name, n - 1);
    }
  }
  return moved;
};

function carriersOf(fleet: Fleet, carrier: { model: string; owner: number }) {
  return fleet.groups.filter(
    (group) => group.design.name === carrier.model && (group.owner ?? fleet.owner) === carrier.owner,
  );
}

function unload(carriers: Iterable<ShipGroup>, picked?: Set<ShipGroup>) {
  const moved: ShipGroup[] = [];
  for (const ship of carriers) {
    ship.children = ship.children.filter((child) => {
      if (isSatellite(child) || (picked && !picked.has(child))) {
        return true;
      }
      ship.loaded += hangarDivisor(child.design);
      moved.push(child);
      return false;
    });
  }
  return moved;
}

function takeShips(fleet: Fleet, cmd: Extract<Command, { type: "splitFleet" | "transferShips" }>) {
  const { carrier, designs, counts } = cmd;
  if (!carrier) {
    const picked = pickedGroups(fleet.groups, designs, counts);
    if (!picked.size || (cmd.type === "splitFleet" && picked.size === fleet.groups.length)) {
      return [];
    }
    fleet.groups = fleet.groups.filter((group) => !picked.has(group));
    return [...picked];
  }
  const carriers = carriersOf(fleet, carrier);
  const picked = pickedGroups(
    carriers.flatMap((group) => group.children),
    designs,
    counts,
  );
  return unload(carriers, picked);
}

/** 004a6b30 as the Split fleet button calls it: the groups of the picked designs go into a new fleet (004ab220 names it "N<n>") at the star, the old fleet keeps the others. */
export function splitFleet(ctx: EngineCtx, cmd: Extract<Command, { type: "splitFleet" }>): CommandResult {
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
  if (fleet.route.length > 0 || fleet.star.transit.includes(fleet)) {
    return fail(ctx, "refused", "the fleet is underway");
  }
  const moved = takeShips(fleet, cmd);
  if (!moved.length) {
    return fail(ctx, "refused", "pick some of the ships, not none or all");
  }
  fleet.owners = new Set(fleet.groups.map((grp) => grp.owner ?? fleet.owner)); // +0x50
  createFleet(g, moved, fleet.star);
  return accepted(ctx, cmd, "fleet");
}

export function loadHangars(
  ctx: EngineCtx,
  cmd: Extract<Command, { type: "fillHangars" | "putIntoHangar" | "emptyHangars" }>,
): CommandResult {
  const g = ctx.aiGalaxy;
  if (!g) {
    return fail(ctx, "no-economy", "fleet orders need the AI galaxy");
  }
  const fleet = g.fleets.find((f) => f.id === cmd.fleetId);
  if (!fleet?.star) {
    return fail(ctx, "unknown-entity", `fleet ${cmd.fleetId}`);
  }
  if (fleet.owner !== g.player || fleet.route.length || fleet.star.transit.includes(fleet)) {
    return fail(ctx, "refused", "select a stationary player fleet");
  }
  if (cmd.type === "emptyHangars") {
    const selected = cmd.carriers.flatMap((row) =>
      carriersOf(fleet, row)
        .filter((ship) => ship.children.some(isHangarCraft))
        .slice(0, Math.max(0, row.count)),
    );
    const moved = unload(selected);
    if (!moved.length) {
      return fail(ctx, "refused", "no docked ships selected");
    }
    fleet.groups.push(...moved);
    fleet.owners = new Set(fleet.groups.map((group) => group.owner ?? fleet.owner));
    return accepted(ctx, cmd, "fleet");
  }
  const candidates = cmd.type === "fillHangars" ? fleet.groups : pickedGroups(fleet.groups, cmd.designs, cmd.counts);
  const carriers = fleet.groups.filter((group) => availableHangar(group) > 0);
  const boarded = new Set<ShipGroup>();
  for (const group of candidates) {
    const cost = boardingCost(group);
    const carrier = carriers.find((ship) => ship.loaded >= cost);
    if (carrier) {
      carrier.children.unshift(group);
      carrier.loaded -= cost;
      boarded.add(group);
    }
  }
  if (!boarded.size) {
    return fail(ctx, "refused", "no eligible ships fit in the hangars");
  }
  fleet.groups = fleet.groups.filter((group) => !boarded.has(group));
  fleet.owners = new Set(fleet.groups.map((group) => group.owner ?? fleet.owner));
  return accepted(ctx, cmd, "fleet");
}

/** 004a5f70, case 3: remove the picked ships, releasing their design references and those of their children. */
export function destroyShips(ctx: EngineCtx, cmd: Extract<Command, { type: "destroyShips" }>): CommandResult {
  const g = ctx.aiGalaxy;
  if (!g) {
    return fail(ctx, "no-economy", "fleet orders need the AI galaxy");
  }
  const ids = new Set("fleetIds" in cmd ? cmd.fleetIds : [cmd.fleetId]);
  const removed = new Set<number>();
  let changed = false;
  for (const fleet of g.fleets) {
    if (!ids.has(fleet.id) || !fleet.star) {
      continue;
    }
    if (fleet.owner !== g.player || fleet.route.length > 0 || fleet.star.transit.includes(fleet)) {
      if ("fleetId" in cmd) {
        return fail(ctx, "refused", fleet.owner !== g.player ? "not the player's fleet" : "the fleet is underway");
      }
      continue;
    }
    const picked = "fleetIds" in cmd ? new Set(fleet.groups) : pickedGroups(fleet.groups, cmd.designs, cmd.counts);
    if (picked.size === 0) {
      if ("fleetId" in cmd) {
        return fail(ctx, "refused", "no such ships in the fleet");
      }
      continue;
    }
    changed = true;
    for (const group of picked) {
      releaseGroupRefs(group);
    }
    fleet.groups = fleet.groups.filter((group) => !picked.has(group));
    fleet.owners = new Set(fleet.groups.map((group) => group.owner ?? fleet.owner));
    if (fleet.groups.length === 0) {
      removed.add(fleet.id);
      removeFleet(g, fleet);
    }
  }
  if (!changed) {
    return "fleetId" in cmd
      ? fail(ctx, "unknown-entity", `fleet ${cmd.fleetId}`)
      : fail(ctx, "refused", "no eligible fleets");
  }
  if (removed.size) {
    g.fleets = g.fleets.filter((fleet) => !removed.has(fleet.id));
  }
  return accepted(ctx, cmd, "fleet");
}

/** The Transfer to another fleet target click: the groups of the picked designs go over to the other fleet (the ship list is appended at its tail, as the native join of 0049d31f does); an emptied fleet is retired (004aa9b0). */
export function transferShips(ctx: EngineCtx, cmd: Extract<Command, { type: "transferShips" }>): CommandResult {
  const g = ctx.aiGalaxy;
  if (!g) {
    return fail(ctx, "no-economy", "fleet orders need the AI galaxy");
  }
  const from = g.fleets.find((f) => f.id === cmd.fromFleetId);
  const to = g.fleets.find((f) => f.id === cmd.toFleetId);
  if (!from || !to || !from.star || !to.star) {
    return fail(ctx, "unknown-entity", `fleet ${cmd.fromFleetId} or ${cmd.toFleetId}`);
  }
  if (from === to) {
    return fail(ctx, "refused", "pick another fleet");
  }
  if (from.owner !== g.player || to.owner !== g.player) {
    return fail(ctx, "refused", "not the player's fleet");
  }
  if (from.star !== to.star || from.route.length > 0 || to.route.length > 0) {
    return fail(ctx, "refused", "the fleets must rest at the same star");
  }
  const moved = takeShips(from, cmd);
  if (!moved.length) {
    return fail(ctx, "refused", "no such ships in the fleet");
  }
  to.groups.push(...moved);
  const ownersOf = (f: typeof from) => new Set(f.groups.map((grp) => grp.owner ?? f.owner)); // +0x50
  to.owners = ownersOf(to);
  from.owners = ownersOf(from);
  if (from.groups.length === 0) {
    removeFleet(g, from);
    g.fleets.splice(g.fleets.indexOf(from), 1); // not left for the next tick's sweep, the snapshot would still list it
  }
  return accepted(ctx, cmd, "fleet");
}
