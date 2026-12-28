// Ship orders of the AI empires on the economy side: a planet that is idle takes a ship the AI planned (native 004230e0),
// queues it as an order item (004234c0), and when the item is paid the finished ship joins a fleet at the star (004ae5b0).
import { designFor, designIndex, idleFleetsFillHangarLimit } from "../ai/designs";
import { createFleet } from "../ai/fleetops";
import { mergeIntoEarlier } from "../ai/fleetsort";
import { hangarIsFull } from "../ai/invasion";
import { logMessage, MESSAGE_KIND } from "../ai/messages";
import { type Galaxy, type PlanBucket, type PlanNode, type ShipDesign, type ShipGroup, type Star } from "../ai/model";
import { takePlanBySerial } from "../ai/plans";
import type { AiCtx } from "../ai/aictx";
import { plannedProduction, unpaidProduction } from "./buildtime";
import { ftol, type EconPlanet, type Item } from "./tickOutput";
import { intersects } from "../ai/empireSet";
import { isShipOrderType, SHIP_ORDER_TYPE } from "./itemTypes";

/** Item type of the orbital factory (a planet with one can build ships). */
const ORBITAL_FACTORY = 9;
/** Plan kind: a fixed order to build the design stored in the node (native kind 0x6f). */
const KIND_BUILD_DESIGN = 0x6f;
const KIND_COLONY_8 = 8;
const KIND_COLONY_5 = 5;
/** Hull size indices above this are heavy ships (see RaceRow.noHeavyShips). */
const LIGHT_HULL_MAX = 4;
/** Message kind "fleet built" shown to the player (native tick.c). */
const KIND_FLEET_BUILT = MESSAGE_KIND.fleetBuilt;

export type ShipOrderEnv = {
  g: Galaxy;
  /** The AI context of the current step (needs rng / world for the hangar tests and the fleet merge). */
  ctx: () => AiCtx;
};

export const factoryCount = (planet: EconPlanet): number =>
  planet.items.filter((it) => it.type === ORBITAL_FACTORY).length; // native 00424d90

/** Native compares star +0x5c (the sorted-star scratch node), so two stars with the same node count as one place. */
const reachable = (a: Star | null, b: Star | null): boolean =>
  a === null || b === null || a === b || a.sortNode === b.sortNode;

const unassigned = (node: PlanNode): boolean => !node.buildStar;

const productionPerTick = (planet: EconPlanet): number => ftol(plannedProduction(planet));

/** 00423010: how many other factory planets of the same owner could build this ship sooner than `planet` (stops counting once it exceeds `skipped`). */
const fasterPlanets = (
  env: ShipOrderEnv,
  skipped: number,
  planet: EconPlanet,
  timeHere: number,
  capacity: number,
  target: Star | null,
): number => {
  let count = 0;
  for (const other of env.g.planets) {
    if (
      other === planet ||
      other.owner !== planet.owner ||
      factoryCount(other) === 0 ||
      !reachable(other.star, target)
    ) {
      continue;
    }
    const perTick = productionPerTick(other);
    if (perTick <= 0) {
      continue;
    }
    if (unpaidProduction(other) + Math.trunc(capacity / perTick) < timeHere) {
      count++;
      if (count > skipped) {
        return count;
      }
    }
  }
  return count;
};

/** The shared tail of the q2 / q3 scans: this planet takes the node unless enough faster planets could do it. Returns true to pick; `skipped` counts passed-over nodes. */
const takesNode = (
  env: ShipOrderEnv,
  planet: EconPlanet,
  design: ShipDesign,
  target: Star | null,
  skipped: { n: number },
): boolean => {
  const perTick = productionPerTick(planet);
  if (perTick <= 0) {
    return true;
  } // native: with no production the test is skipped and the node is picked
  const faster = fasterPlanets(env, skipped.n, planet, Math.trunc(design.capacity / perTick), design.capacity, target);
  if (faster <= skipped.n) {
    return true;
  }
  skipped.n++;
  return false;
};

/** 004afa80: scan queue 3 for a node this planet builds; the last match wins as natively. */
const scanFreeBuildQueue = (env: ShipOrderEnv, planet: EconPlanet, buckets: readonly PlanBucket[]): PlanNode | null => {
  let picked: PlanNode | null = null;
  const skipped = { n: 0 };
  for (const bucket of buckets) {
    for (const node of bucket.nodes) {
      if (!unassigned(node)) {
        continue;
      }
      if (node.kind === 1 || node.kind === 2) {
        picked = node;
      } else if (node.kind === 6) {
        if (reachable(node.target, planet.star)) {
          picked = node;
        }
      } else if (node.kind === KIND_BUILD_DESIGN) {
        if (factoryCount(planet) === 0 || !reachable(node.target, planet.star) || !node.build) {
          continue;
        }
        if (takesNode(env, planet, node.build, node.target, skipped)) {
          picked = node;
        }
      }
    }
  }
  return picked;
};

// Planning may inspect a slot many times. Only advance its rotation once a ship is queued.
const orderSlot = (g: Galaxy, owner: number, node: PlanNode) => {
  const kind = node.kind === KIND_COLONY_8 ? KIND_COLONY_5 : node.kind;
  return g.designVariants?.[designIndex(owner, kind, node.sub)];
};

const orderDesign = (g: Galaxy, owner: number, node: PlanNode) => {
  const slot = orderSlot(g, owner, node);
  return (
    (slot && slot.next > 0 ? slot.extras[slot.next - 1] : undefined) ??
    designFor(g, owner, node.sub, node.kind === KIND_COLONY_8 ? KIND_COLONY_5 : node.kind)
  );
};

/** 004afc70: scan queue 2 (build orders that need a design lookup). */
const scanDesignQueue = (env: ShipOrderEnv, planet: EconPlanet, buckets: readonly PlanBucket[]): PlanNode | null => {
  if (factoryCount(planet) === 0) {
    return null;
  }
  const owner = planet.owner;
  const skipped = { n: 0 };
  for (const bucket of buckets) {
    if (!reachable(bucket.key, planet.star)) {
      continue;
    }
    for (const node of bucket.nodes) {
      if (!unassigned(node)) {
        continue;
      }
      const design = orderDesign(env.g, owner, node);
      if (!design) {
        throw new Error(`004afc70: no design for race ${owner} kind ${node.kind} sub ${node.sub}`);
      }
      if (takesNode(env, planet, design, node.target, skipped)) {
        return node;
      }
    }
  }
  return null;
};

/** 00422f80: a loaded carrier fleet of the owner waits at the star (not yet underway) with a full hangar. */
const carrierWaitsFull = (env: ShipOrderEnv, star: Star, owner: number): boolean => {
  const c = env.ctx();
  return star.fleets.some((f) => {
    const head = f.groups[0];
    return (
      f.owner === owner &&
      head !== undefined &&
      head.kind === 4 &&
      head.state !== 4 &&
      hangarIsFull(env.g, c.rng, c.world, head)
    );
  });
};

/** 00422fd0: a carrier fleet of the owner is on its way to this star (state 6 = going to its staging star). */
const carrierBoundFor = (g: Galaxy, owner: number, star: Star): boolean =>
  g.fleets.some(
    (f) => f.owner === owner && f.groups[0]?.kind === 4 && f.groups[0].state === 6 && f.groups[0].target === star,
  );

const firstUnassigned = (buckets: readonly PlanBucket[], keep: (b: PlanBucket) => boolean): PlanNode | null => {
  for (const bucket of buckets) {
    if (keep(bucket)) {
      for (const node of bucket.nodes) {
        if (unassigned(node)) {
          return node;
        }
      }
    }
  }
  return null;
};

/** 004230e0: the planned ship this idle AI planet should build, or null. */
export const findShipToBuild = (env: ShipOrderEnv, planet: EconPlanet): PlanNode | null => {
  const g = env.g;
  const owner = planet.owner;
  if (owner === g.player) {
    return null;
  }
  const queues = g.ai[owner].plans;
  const star = planet.star;
  let node = scanFreeBuildQueue(env, planet, queues.q3);
  if (!node && (carrierWaitsFull(env, star, owner) || carrierBoundFor(g, owner, star))) {
    node = firstUnassigned(queues.q1, () => true);
  }
  node ??= firstUnassigned(queues.q0, (b) => b.key === star);
  node ??= scanDesignQueue(env, planet, queues.q2);
  if (!node && !idleFleetsFillHangarLimit(g, owner, star)) {
    node = firstUnassigned(queues.q1, (b) => reachable(b.key, star));
  }
  return node;
};

const newShipGroup = (design: ShipDesign, owner: number): ShipGroup => ({
  kind: 0,
  state: 0,
  target: null,
  design,
  count: design.health,
  modules: 0,
  loaded: design.hangarLimit ?? 0,
  range: design.range,
  owner,
  children: [],
});

/** 004234c0: queue the ship as an order item at the end of the planet's list; its payment list is the design's costs. */
export const queueShipOrder = (planet: EconPlanet, design: ShipDesign, sub: number, serial: number): void => {
  const ship = newShipGroup(design, planet.owner);
  void sub; // native stores it in the ship's byte +1; our ShipGroup takes kind / state from the plan node when the ship is delivered
  design.refs = (design.refs ?? 0) + 1;
  const item: Item = {
    type: design.bodyId! + SHIP_ORDER_TYPE,
    costs: null,
    w8: serial,
    mark: 0,
    ship,
    shipName: design.name,
    sub: [{ kind: 8, amt: design.capacity }, ...[4, 3, 2, 1, 0].map((k) => ({ kind: k, amt: design.costs[k] }))],
  };
  planet.items.push(item);
};

/** The planner hook (native 00423800 after 004230e0): true when the planet took a planned ship. */
export const takeShipToBuild = (env: ShipOrderEnv, planet: EconPlanet): boolean => {
  if (planet.star !== null && intersects(planet.star.fleetOwners, env.g.races[planet.owner].enemies)) {
    return false;
  } // 00423800: no ship is started at a star where an enemy owns a planet
  const node = findShipToBuild(env, planet);
  if (!node) {
    return false;
  }
  const design = node.kind === KIND_BUILD_DESIGN ? node.build : orderDesign(env.g, planet.owner, node);
  if (!design) {
    throw new Error(`00423800: no design to build for plan ${node.serial}`);
  }
  queueShipOrder(planet, design, node.sub, node.serial);
  const slot = node.kind === KIND_BUILD_DESIGN ? undefined : orderSlot(env.g, planet.owner, node);
  if (slot) {
    slot.next = (slot.next + 1) % (slot.extras.length + 1);
  }
  node.build = design;
  node.buildStar = planet.star;
  planet.plannerState = "queued";
  return true;
};

/** 004ae5b0: a paid ship order is delivered. Returns true when the order item is done (false: stays queued, e.g. heavy ships forbidden). */
const shipBuilt = (env: ShipOrderEnv, serial: number, ship: ShipGroup, star: Star, owner: number): boolean => {
  const g = env.g;
  if (g.races[owner].noHeavyShips && ship.design.sizeIndex > LIGHT_HULL_MAX) {
    return false;
  }
  ship.range = ship.design.range;
  const node = takePlanBySerial(g, owner, serial);
  if (node) {
    ship.kind = node.kind;
    ship.state = node.flag;
    ship.target = node.target;
    ship.dpn = node.dpn;
  }
  if (owner === g.player) {
    // 004ae480 (reduced): join a resting player fleet whose slot 0 ship is of the same kind (same design), else a new fleet.
    // The new ship takes the fleet's next free slot, after the ships already in it.
    // Not native: with the "Separate Colonist ships on creation" rule a ship with colony modules always starts its own fleet (playercolony.ts gives colony orders to single-group fleets only).
    const alone = g.separateColonyFleets && (ship.design.colonyModules ?? 0) > 0;
    const mate =
      !alone &&
      star.fleets.find((f) => f.owner === owner && f.route.length === 0 && f.groups[0]?.design === ship.design);
    if (mate) {
      mate.groups.push(ship);
      mate.owners.add(owner);
    } else {
      createFleet(g, [ship], star);
    }
    return true;
  }
  if (!node) {
    // "not found in NeededShips Q": the ship is discarded
    ship.design.refs = (ship.design.refs ?? 1) - 1;
    return true;
  }
  const fleet = createFleet(g, [ship], star);
  mergeIntoEarlier(env.ctx(), star, fleet);
  return true;
};

/** A ship order loaded from a save carries only its design name (ecosav.11 does not write the ship group): find the design again. */
const designNamed = (g: Galaxy, owner: number, name: string): ShipDesign | null =>
  (owner === g.player ? g.playerDesigns?.find((d) => d.name === name) : undefined) ??
  g.designs.find((d) => d?.name === name) ??
  null;

/** The tick.c step for a ship order whose payment list is used up: deliver it, clear the planet's order flag. True = remove the item. */
export const finishShipOrder = (env: ShipOrderEnv, planet: EconPlanet, item: Item): boolean => {
  const g = env.g;
  const owner = planet.owner;
  const orders = planet.items.filter((it) => isShipOrderType(it.type)).length;
  if (!item.ship && item.shipName) {
    const design = designNamed(g, owner, item.shipName);
    if (design) {
      item.ship = newShipGroup(design, owner);
      design.refs = (design.refs ?? 0) + 1;
    }
    // The loader cannot restore the ship group of a queued order from ecosav.11, so without this the order never delivered and blocked the planet's queue.
    // If the saved design is gone the order is dropped.
    else {
      return true;
    }
  }
  let done = false;
  if (!intersects(planet.star.fleetOwners, g.races[owner].enemies) && item.ship) {
    done = shipBuilt(env, item.w8 ?? 0, item.ship, planet.star, owner);
  }
  planet.plannerState = "idle";
  if (done && owner === g.player && orders < 2) {
    // the journal entry names the delivered fleet (a click selects it), the star when the ship is gone from the map
    const fleet = planet.star.fleets.find((f) => f.groups.includes(item.ship!));
    logMessage(g, KIND_FLEET_BUILT, fleet ?? planet.star, `Fleet built: ${planet.star.name}`, [planet.star.name]);
  }
  return done;
};
