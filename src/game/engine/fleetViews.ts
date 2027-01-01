// The UI's fleet list, read from the AI galaxy (the single fleet state of the engine once the AI runs).
import { isHangarCraft, isSatellite, hangarDivisor, GroupState, NO_EMPIRE, type Galaxy, type IdleReason } from "./ai/model";
import type { FleetCard, FleetIcon, FleetInit, FleetView } from "./types";
import type { Fleet } from "./ai/model";
import { availableHangar, boardingCost } from "./ai/playerorders";
import { slowestDesignSpeed, slowestSpeed } from "./ai/fleetmove";
import { HULL_CLASS_NAMES } from "./nativeWords";
import type { ShipDesign } from "./ai/model";

/** 004aac00: the fleet mark glyph. Over the groups of the fleet: a group whose design body has class (Ship_Type +0x20) above 1 makes the mark a warship (glyph 3), and one of body type (+0x24) 9 or 10
 *  makes it a capital ship (glyph 5); a fleet with no such group (or no group) is "small" (glyph 4). ShipDesign.shipClass = body.class, sizeIndex = body.typeNo. */
export const fleetIcon = (f: Fleet): FleetIcon => {
  const big = f.groups.filter((grp) => grp.design.shipClass > 1);
  if (big.length === 0) {
    return "small";
  }
  return big.some((grp) => grp.design.sizeIndex === 9 || grp.design.sizeIndex === 10) ? "capital" : "warship";
};

type Point = { x: number; y: number; z: number };

/** A fleet standing at a star sits at its coordinates; a moving fleet sits on the line from its star (the departure of the current hop) to route[0], `progress / hopLength` of the way. */
const positionOf = (f: Fleet, t: number): Point => {
  const from = f.star;
  const dest = f.route[0] ?? null;
  if (!from) {
    return { x: 0, y: 0, z: 0 };
  }
  if (!dest) {
    return { x: from.x, y: from.y, z: from.z };
  }
  return {
    x: from.x + (dest.x - from.x) * t,
    y: from.y + (dest.y - from.y) * t,
    z: from.z + (dest.z - from.z) * t,
  };
};

/** The size category (index into SHIP_CLASSES) of a hull by its size index (HULL_CLASS_NAMES): 9 combat satellite, 10 orbital platform, 0-2 small, 3-4 large, 5-6 very large, 7-8 gigantic. */
const sizeCategoryOf = (sizeIndex: number): number => {
  if (sizeIndex >= 10) {
    return 1;
  }
  if (sizeIndex === 9) {
    return 0;
  }
  if (sizeIndex < 3) {
    return 2;
  }
  if (sizeIndex < 5) {
    return 3;
  }
  return sizeIndex < 7 ? 4 : 5;
};

/** Ships per size category (SHIP_CLASSES index) from the design bodies; a fleet without groups takes the ship list of its init record (class as the native save loader sets it). */
const shipsOf = (f: Fleet, initShips: readonly { class: number; count: number }[] | undefined): Map<number, number> => {
  const ships = new Map<number, number>();
  for (const grp of f.groups) {
    const cls = sizeCategoryOf(grp.design.sizeIndex);
    ships.set(cls, (ships.get(cls) ?? 0) + 1); // a group is one ship (its count is the hit points)
  }
  if (f.groups.length === 0) {
    for (const s of initShips ?? []) {
      ships.set(s.class, (ships.get(s.class) ?? 0) + s.count);
    }
  }
  return ships;
};

/** Native steps to the end of the current hop and to the end of the whole route, at the fleet's speed (004aad10: distance per step = 3 * slowest group). */
const etaOf = (f: Fleet, speed: number): { etaSteps: number; etaStepsTotal: number } => {
  if (f.route.length === 0) {
    return { etaSteps: 0, etaStepsTotal: 0 };
  }
  const stepsFor = (dist: number): number => (speed > 0 ? Math.ceil(dist / speed) : 0);
  const etaSteps = stepsFor(f.hopLength - f.progress);
  let etaStepsTotal = etaSteps;
  for (let i = 0; i + 1 < f.route.length; i++) {
    etaStepsTotal += stepsFor(f.route[i].links.find((l) => l.star === f.route[i + 1])?.dist ?? 0);
  }
  return { etaSteps, etaStepsTotal };
};

/** The fuel the fitted tanks hold: the sum of the fuel specials' value. design.range is the map's link-length sum (the jump range base), not the tanks. */
/** The own-fleet panel lines: design names with counts, slowest design speed, smallest design range (the tank), colony modules loaded / possible. */
const detailsOf = (f: Pick<Fleet, "groups">) => {
  const counts = new Map<string, number>();
  let capacity = 0,
    loaded = 0,
    colonyShips = 0,
    troopShips = 0,
    troopsLoaded = 0,
    satelliteBays = 0,
    satellites = 0,
    troopCapacity = 0;
  const tanks: number[] = [],
    reserves: number[] = [];
  for (const g of f.groups) {
    counts.set(g.design.name, (counts.get(g.design.name) ?? 0) + 1); // a group is one ship, its count is that ship's hit points
    capacity += (g.design.colonyModules ?? 0) * g.count;
    loaded += g.modules * g.count; // same weighting as the capacity, so a fully loaded fleet reads n/n
    colonyShips += (g.design.colonyModules ?? 0) > 0 ? 1 : 0;
    troopShips += g.design.invasionModules > 0 ? 1 : 0;
    troopsLoaded += g.descent ?? 0;
    satelliteBays += g.design.satelliteBays ?? 0;
    satellites += g.children.filter(isSatellite).length;
    troopCapacity += g.design.invasionModules;
    const tank = g.design.range; // the design range is the tanks' volume (toShipDesign), the group's range the fuel left in them
    if (tank !== undefined) {
      tanks.push(tank);
      reserves.push(Math.min(tank, Math.max(0, g.range ?? tank)));
    }
  }
  const names = [...counts];
  return {
    hullClass:
      HULL_CLASS_NAMES[Math.min(Math.max(...f.groups.map((g) => g.design.sizeIndex)), HULL_CLASS_NAMES.length - 1)],
    model: names.length === 1 ? names[0][0] : names.map(([n, c]) => `${n} x${c}`).join(", "),
    designSpeed: slowestDesignSpeed(f),
    ...(tanks.length > 0 ? { fuelTank: Math.min(...tanks), fuelReserve: Math.min(...reserves) } : {}),
    colony: { loaded: Math.floor(loaded / 300), capacity: Math.floor(capacity / 300) }, // shown per 300 ships
    colonyShips, // ships fitted with colony modules
    troopShips, // ships fitted with descent (troop) modules
    ...(satelliteBays && { satellites: { loaded: satellites, capacity: satelliteBays } }),
    troops: { loaded: troopsLoaded, capacity: troopCapacity }, // descent modules on board / the designs' slots (playerorders troopsAboard / troopCapacity)
  };
};

/** Ships per hull class (HULL_CLASS_NAMES index = the design body's size index), smallest class first; a group is one ship. */
const hullsOf = (f: Fleet): { cls: number; count: number }[] => {
  const n = new Map<number, number>();
  for (const g of f.groups) {
    const cls = Math.min(g.design.sizeIndex, HULL_CLASS_NAMES.length - 1);
    n.set(cls, (n.get(cls) ?? 0) + 1);
  }
  return [...n].sort((a, b) => a[0] - b[0]).map(([cls, count]) => ({ cls, count }));
};

const hangarOf = (groups: Fleet["groups"]): Pick<FleetCard, "hangar" | "hangarSpace"> => {
  let used = 0;
  let capacity = 0;
  const projects = new Map<string, { type: number; count: number }>();
  for (const group of groups) {
    capacity += group.design.hangarLimit ?? 0;
    for (const { design } of group.children.filter(isHangarCraft)) {
      used += hangarDivisor(design);
      const row = projects.get(design.name) ?? { type: design.sizeIndex, count: 0 };
      row.count++;
      projects.set(design.name, row);
    }
  }
  if (!projects.size && !capacity) {
    return {};
  }
  const hangar = [...projects]
    .sort(([, a], [, b]) => a.type - b.type)
    .map(([project, { type, count }]) => ({ project, hullClass: HULL_CLASS_NAMES[type], count }));
  return { hangar, hangarSpace: { used, capacity } };
};

/** One card per project (design) name and owner: the ships of that pair only, with the same details as the whole fleet. */
const cardsOf = (f: Fleet, details: ReturnType<typeof detailsOf>): FleetCard[] => {
  const byKey = new Map<string, Fleet["groups"]>();
  for (const g of f.groups) {
    const key = `${g.design.name}|${g.owner ?? f.owner}`;
    const list = byKey.get(key);
    if (list) {
      list.push(g);
    } else {
      byKey.set(key, [g]);
    }
  }
  const room = f.route.length || !f.star || f.star.transit.includes(f)
    ? 0
    : f.groups.reduce((max, group) => Math.max(max, availableHangar(group)), 0);
  return [...byKey.values()].map((groups) => ({
    shipCount: groups.length,
    ...hangarOf(groups),
    ...(groups.some((group) => group.children.some(isHangarCraft)) && { hangarOwner: groups[0].owner ?? f.owner }),
    ...(groups.some((group) => boardingCost(group) <= room) && { canBoard: true }),
    hp: groups.reduce((n, g) => n + g.count, 0),
    maxHp: groups.reduce((n, g) => n + g.design.health, 0),
    ...(byKey.size === 1 ? details : detailsOf({ groups })), // one card holds the whole fleet: its details are the fleet's
  }));
};

/** The project (design) of the highest hull class in the fleet and its ship count; among projects of that class, the one with most ships. */
const topDesignOf = (f: Fleet): { name: string; count: number } => {
  const top = Math.max(...f.groups.map((g) => g.design.sizeIndex));
  const counts = new Map<string, number>();
  for (const g of f.groups) {
    if (g.design.sizeIndex === top) {
      counts.set(g.design.name, (counts.get(g.design.name) ?? 0) + 1); // a group is one ship
    }
  }
  const [name, count] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
  return { name, count };
};

/** The panel fields of a fleet with groups: its details and its cards. */
const panelOf = (f: Fleet) => {
  const details = detailsOf(f);
  return { icon: fleetIcon(f), hulls: hullsOf(f), topDesign: topDesignOf(f), ...details, cards: cardsOf(f, details) };
};

/** The UI text of an idle reason ("{star}" stands for the star it names). */
const IDLE_TEXT: Record<IdleReason, string> = {
  noColonyTarget: "No star to colonize within range",
  noRoute: "No route to {star}",
  waitColonists: "Waiting for colonists at {star}",
  noBoardStar: "No star within range to take colonists aboard",
  noUnknownStar: "No unknown star within reach",
  noRefuelStar: "No refuelling star within reach",
  noTroopTarget: "No enemy planet guarded by our fleet within reach",
  waitTroops: "Waiting for troops at {star}",
  noTroopStar: "No star within reach to take troops aboard",
  enemyFleetAt: "Enemy fleet at {star}",
};

/** The auto mode of a fleet: auto-colonization as the fleet menu tells it (one group with colony module slots, not in the free state), or auto-scouting. */
const autoOf = (f: Fleet): "colonize" | "scout" | "troops" | undefined => {
  if (f.autoScout) {
    return "scout";
  }
  if (f.autoTroops) {
    return "troops";
  }
  const colonizes =
    f.groups.length === 1 && (f.groups[0].design.colonyModules ?? 0) > 0 && f.groups[0].state !== GroupState.Free;
  return colonizes ? "colonize" : undefined;
};

/** The auto mode of a player's fleet and, when it stands at a star, why it stands still. */
const autoFields = (g: Galaxy, f: Fleet, moving: boolean) => {
  const auto = f.owner === g.player ? autoOf(f) : undefined; // the AI races' fleets have no auto modes
  if (!auto) {
    return {};
  }
  const idle = !moving && f.idle ? { idleReason: IDLE_TEXT[f.idle.reason], idleStar: f.idle.star?.name } : {};
  return { auto, ...idle };
};

/** `initFleets` supplies the ship lists of fleets that have no groups yet (an engine without the AI has no design table to build groups from).
 *  A killed fleet (owner 9, no groups) stays in g.fleets until the fleet step unlinks it; it is left out. */
export const fleetViews = (g: Galaxy, initFleets: readonly FleetInit[] = []): FleetView[] =>
  g.fleets.flatMap((f, fi) => {
    if (f.owner === NO_EMPIRE) {
      return [];
    }
    const from = f.star;
    const dest = f.route[0] ?? null;
    const moving = dest !== null;
    const t = moving && f.hopLength > 0 ? Math.min(1, f.progress / f.hopLength) : 0;
    const ships = shipsOf(f, initFleets[fi]?.ships);
    const speed = f.groups.length > 0 ? slowestSpeed(f) * 3 : 0;
    return {
      id: f.id,
      owner: f.owner,
      moving,
      routeStarIds: f.route.map((s) => s.id),
      ...etaOf(f, speed),
      speed,
      range: f.groups.length > 0 ? Math.min(...f.groups.map((grp) => grp.range ?? 0)) : 0,
      starId: moving || from?.transit.includes(f) ? null : (from?.id ?? null),
      fromStarId: from?.id ?? null,
      destStarId: dest?.id ?? null,
      progress: t,
      ...positionOf(f, t),
      shipCount: [...ships.values()].reduce((n, c) => n + c, 0),
      ships: [...ships].map(([cls, count]) => ({ class: cls, count })),
      name: f.name,
      ...(f.groups.length > 0 ? panelOf(f) : {}),
      ...autoFields(g, f, moving),
    };
  });
