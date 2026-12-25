// Fleet record operations of the native game (c18/fleets). Lists keep native order, see model.ts.
import { UINT32_MAX } from "./nativeInts";
import { fatal } from "./fatal";
import { logMessage, MESSAGE_KIND, purgeFleetMessages } from "./messages";
import { NO_EMPIRE, type Empire, type Fleet, type Galaxy, type ShipGroup, type Star } from "./model";
import { GroupState as S } from "./model";

/** Fleet reached the destination star: %s (0x4d2cf0). */
export const MSG_FLEET_ARRIVED = "Fleet reached its destination: ";
/** Message kind of the arrival notice. */
export const KIND_FLEET_ARRIVED = MESSAGE_KIND.fleetArrived;

/** 00492a50(star): +0x90 = the owners of the resident fleets. */
export function recomputeFleetOwners(star: Star): void {
  star.fleetOwners = new Set(star.fleets.map((f) => f.owner));
}

/** Refresh discovery after a transfer. A travelling fleet has no resident orbit. */
export function refreshFleetOwnership(fleet: Fleet): void {
  fleet.owners = new Set(fleet.groups.map((group) => group.owner ?? fleet.owner));
  const star = fleet.star;
  if (star?.fleets.includes(fleet)) {
    recomputeFleetOwners(star);
    for (const owner of fleet.owners) {
      star.knownBy.add(owner);
    }
  }
}

/** 004929f0(star, fleet): append at the TAIL of the resident list (a fleet that is already the head is the native fatal_error("!")). */
export function addFleetToStar(star: Star, fleet: Fleet): void {
  if (star.fleets[0] === fleet) {
    return fatal("!");
  } // native: fatal_error("!")
  star.fleets.push(fleet);
  for (const o of fleet.owners) {
    star.knownBy.add(o);
  } // +0x84 |= fleet +0x50
  star.fleetOwners.add(fleet.owner); // +0x90 |= owner
}

const own = (s: ShipGroup): Empire => {
  if (s.owner === undefined) {
    throw new Error("ship group without owner");
  }
  return s.owner;
};

/** 004ab220(groups, star): new fleet at the head of the global list, name "N%i" (counter DAT_004dd5c4 is bumped once at allocation, the name takes the bumped value, then it is bumped again),
 *  owner = first group's owner, owners = the group owners; non-player fleets get group.range = design.range. */
export function createFleet(g: Galaxy, groups: ShipGroup[], star: Star): Fleet {
  g.fleetCounter += 1;
  const number = g.fleetCounter;
  g.fleetCounter += 1;
  const fleet: Fleet = {
    id: g.fleets.reduce((m, f) => Math.max(m, f.id), -1) + 1,
    name: `N${number}`.slice(0, 32),
    groups,
    star,
    dest: null,
    route: [],
    progress: 0,
    hopLength: 0,
    owner: own(groups[0]),
    owners: new Set(groups.map(own)),
  };
  g.fleets.unshift(fleet);
  addFleetToStar(star, fleet);
  if (fleet.owner !== g.player) {
    for (const s of groups) {
      s.range = s.design.range!;
    }
  }
  return fleet;
}

/** 004aa9b0(fleet) + 004aa960: kill a fleet. The record stays in the global list with owner 9 and an empty group list (the native list is never unlinked here). */
export function removeFleet(g: Galaxy, fleet: Fleet): void {
  if (fleet.owner === NO_EMPIRE) {
    return;
  }
  purgeFleetMessages(g, fleet); // 00490e50
  for (const s of fleet.groups) {
    s.design.refs = s.design.refs! - 1;
  } // 004aa960
  fleet.groups = [];
  const star = fleet.star!;
  if (fleet.route.length === 0) {
    const i = star.fleets.indexOf(fleet);
    if (i >= 0) {
      star.fleets.splice(i, 1);
    }
    recomputeFleetOwners(star);
  } else {
    const i = star.transit.indexOf(fleet);
    if (i >= 0) {
      star.transit.splice(i, 1);
    }
  }
  fleet.route = [];
  fleet.plannedEnemyFleets = undefined;
  fleet.dest = null;
  fleet.owner = NO_EMPIRE;
}

/** Unlinks the killed fleets (owner 9, no groups) from the global list, keeping the order of the rest: native 004aa9b0 unlinks a fleet right after the kill. */
export function unlinkKilledFleets(g: Galaxy): void {
  for (let i = g.fleets.length - 1; i >= 0; i--) {
    if (g.fleets[i].owner === NO_EMPIRE) {
      g.fleets.splice(i, 1);
    }
  }
}

/** 004ad8e0(fleet): the fleet leaves its star: out of the resident list, appended at the tail of the in-transit list (already the head there is the native fatal_error("!")). */
export function moveToTransit(fleet: Fleet): void {
  const star = fleet.star!;
  const i = star.fleets.indexOf(fleet);
  if (i >= 0) {
    star.fleets.splice(i, 1);
  }
  if (star.transit[0] === fleet) {
    return fatal("!");
  } // native: fatal_error("!")
  star.transit.push(fleet);
  recomputeFleetOwners(star);
}

const linkDist = (from: Star, to: Star): number => {
  const l = from.links.find((k) => k.star === to);
  if (!l) {
    throw new Error(`no link ${from.name} -> ${to.name}`);
  }
  return l.dist;
};

/** 004ad960(fleet, route): route = [origin, next, ...]; the origin node is dropped. Outside a game load the first hop is refused (route freed) when the weakest group's range is under its length.
 *  A route that remains starts moving (in-transit list, hop length, progress 0); otherwise the arrival message goes to the player's idle fleet. */
export function setFleetRoute(
  g: Galaxy,
  fleet: Fleet,
  route: readonly Star[],
  plannedEnemyFleets?: Fleet["plannedEnemyFleets"],
): void {
  let rest = route.slice(1);
  if (!g.loading) {
    if (rest.length === 0) {
      arrived(g, fleet);
      fleet.route = [];
      fleet.plannedEnemyFleets = undefined;
      fleet.dest = null;
      return;
    }
    let minRange = UINT32_MAX;
    for (const s of fleet.groups) {
      if (s.range! < minRange) {
        minRange = s.range!;
      }
    }
    if (minRange < linkDist(fleet.star!, rest[0])) {
      rest = [];
    }
  }
  fleet.route = rest;
  fleet.plannedEnemyFleets = rest.length > 0 && plannedEnemyFleets?.size ? plannedEnemyFleets : undefined;
  fleet.dest = rest[0] ?? null;
  if (rest.length > 0) {
    moveToTransit(fleet);
    fleet.hopLength = linkDist(fleet.star!, rest[0]);
    fleet.progress = 0;
  } else {
    arrived(g, fleet);
  }
}

function arrived(g: Galaxy, fleet: Fleet): void {
  const head = fleet.groups[0];
  if (fleet.owner === g.player && head && head.state === S.Free && !fleet.autoScout && !fleet.autoTroops) {
    logMessage(g, KIND_FLEET_ARRIVED, fleet, MSG_FLEET_ARRIVED + fleet.star!.name, [fleet.star!.name]);
  }
}

/** 004aff60(group): drop the design reference of a group and, recursively, of its children (the native then frees the nodes; the lists are emptied here). */
export function releaseGroupRefs(group: ShipGroup): void {
  group.design.refs = group.design.refs! - 1;
  for (const c of group.children) {
    releaseGroupRefs(c);
  }
  group.children = [];
}
