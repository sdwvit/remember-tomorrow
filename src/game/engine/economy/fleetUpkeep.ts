// Fleet upkeep of the monthly economy tick (g_00425730): every ship group of an empire adds a demand to the empire's
// resource rows, and an empire that cannot pay (a resource kind with demand the planets did not cover) loses ships.
//   addFleetUpkeep   = the fleet pass at the start of the tick, per group 004251c0
//   disbandUnpaidFleets = the tail after the stock payment: message kind 3, then per fleet the disband loop with 004254c0, message kind 4
import { logMessage, MESSAGE_KIND } from "../ai/messages";
import { NO_EMPIRE, type Fleet, type Galaxy, type ShipDesign, type ShipGroup } from "../ai/model";
import { removeFleet } from "../ai/fleetops";

const KINDS = 9;
/** DAT_004e1c40..60: the upkeep of one small hull (class < 2) per resource kind. */
const SMALL_HULL_UPKEEP = [0.01, 0.05, 0.1, 0.1, 0.5, 2.0, 0, 0, 0];
/** DAT_004e1c1c..3c: the upkeep per class step above 1 of a bigger hull (class >= 2). */
const BIG_HULL_UPKEEP = [0.5, 0.5, 0.5, 0.5, 0.5, 50.0, 0, 0, 0];
/** The shield adds this many times the first kind's upkeep (2 * DAT_004e1c40 / 2 * DAT_004e1c1c). */
const SHIELD_FACTOR = 2;

/** Size index of the hull (design body typeNo) -> factor of the upkeep of a big hull (004251c0: index 9 = 0.25, 10 = 2, else 1). */
const sizeFactor = (design: ShipDesign): number => {
  if (design.sizeIndex === 9) {
    return 0.25;
  }
  if (design.sizeIndex === 10) {
    return 2.0;
  }
  return 1.0;
};
const hasShield = (design: ShipDesign): boolean => (design.shieldReload ?? 0) > 0; // design +0x54

const charge = (rows: Float64Array, base: number, design: ShipDesign, ships: number): void => {
  const small = design.shipClass < 2;
  const rates = small ? SMALL_HULL_UPKEEP : BIG_HULL_UPKEEP;
  const scale = ships * (small ? 1 : (design.shipClass - 1) * sizeFactor(design));
  for (let k = 0; k < KINDS; k++) {
    rows[base + k] += scale * rates[k];
  }
  if (hasShield(design)) {
    rows[base] += SHIELD_FACTOR * rates[0] * scale;
  }
};

export const shipMonthlyUpkeep = (design: ShipDesign): number[] => {
  const row = new Float64Array(KINDS);
  charge(row, 0, design, 1);
  return Array.from(row.subarray(0, 6));
};

/** Charge surviving ships, including damaged ships and carried fighters. */
export const addGroupUpkeep = (rows: Float64Array, empire: number, group: ShipGroup): void => {
  const ships = Math.ceil(Math.max(0, group.count) / Math.max(1, group.design.health));
  charge(rows, empire * KINDS, group.design, ships);
  for (const child of group.children) {
    addGroupUpkeep(rows, empire, child);
  }
};

/** Phase 1 of the tick: every live fleet's groups load the empire's demand rows. */
export const addFleetUpkeep = (rows: Float64Array, fleets: readonly Fleet[]): void => {
  for (const fleet of fleets) {
    if (fleet.owner >= NO_EMPIRE) {
      continue;
    }
    for (const group of fleet.groups) {
      addGroupUpkeep(rows, fleet.owner, group);
    }
  }
};

/** Monthly demand for one fleet, in resource order, including carried groups. */
export const fleetMonthlyUpkeep = (fleet: Fleet): number[] => {
  const row = new Float64Array(KINDS);
  for (const group of fleet.groups) {
    addGroupUpkeep(row, 0, group);
  }
  return Array.from(row.subarray(0, 6));
};

/** What the empire's fleets cost per month of each resource kind 0..5 (the demand addFleetUpkeep loads for it). */
export const localFleetUpkeep = (galaxy: Galaxy, empire: number): number[] => {
  const rows = new Float64Array(81);
  addFleetUpkeep(rows, galaxy.fleets);
  return Array.from(rows.subarray(empire * KINDS, empire * KINDS + 6));
};

/** Takes `amount` off a demand that is still positive; the empire's count of unpaid kinds drops when it reaches zero. */
const payBack = (rows: Float64Array, counts: number[], empire: number, kind: number, amount: number): void => {
  const at = empire * KINDS + kind;
  if (!(rows[at] > 0)) {
    return;
  }
  rows[at] -= amount;
  if (rows[at] <= 0) {
    counts[empire]--;
  }
};

/** 004254c0(counts, empire, group): credit one upkeep installment and apply the native shortage damage in hit points. */
export const disbandGroupStep = (rows: Float64Array, counts: number[], empire: number, group: ShipGroup): void => {
  const design = group.design;
  if (design.shipClass < 2) {
    for (let k = 0; k < KINDS; k++) {
      payBack(rows, counts, empire, k, SMALL_HULL_UPKEEP[k]);
    }
    if (hasShield(design)) {
      payBack(rows, counts, empire, 0, SMALL_HULL_UPKEEP[0]);
    } // NATIVE: pays back the shield term once where 004251c0 added it twice
  } else {
    // NATIVE: 004254c0 leaves out the hull size factor that 004251c0 applied; kept (payback of a size 9 / 10 hull is off by the factor)
    const scale = design.shipClass - 1;
    for (let k = 0; k < KINDS; k++) {
      payBack(rows, counts, empire, k, scale * BIG_HULL_UPKEEP[k]);
    }
    if (hasShield(design)) {
      payBack(rows, counts, empire, 0, scale * BIG_HULL_UPKEEP[0]);
    }
  }
  group.count -= Math.max(1, Math.trunc(design.health / 100));
};

export type UpkeepEnv = {
  galaxy: Galaxy;
  localEmpire: number; // DAT_005a9bec
  difficulty: number; // DAT_004dd17f
  produced: Float64Array; // DAT_0050abd0, per empire * 9 + kind
};

/** An AI empire is cut down when its first-kind demand is more than (production + 1) times this (DAT_004dd17f 1 / 2 / other). */
const aiTolerance = (difficulty: number): number => {
  if (difficulty === 1) {
    return 3;
  }
  if (difficulty === 2) {
    return 5;
  }
  return 2;
};

/** The group leaves the fleet: its children take its place in the list (native 00425730 does this at the head of the list whichever group it is). */
const removeGroup = (fleet: Fleet, index: number): void => {
  const group = fleet.groups[index];
  // NATIVE BUG FIXED: 00425730 sets the fleet's head to the group's next / children although the group need not be the head, which dropped the groups before it
  fleet.groups.splice(index, 1, ...group.children);
  group.children = [];
  group.design.refs = (group.design.refs ?? 1) - 1; // design +0xf0
};

/** The disband loop of one fleet: groups from the head while the empire still has an unpaid kind; a group whose ships are used up leaves the fleet. */
const disbandFleet = (env: UpkeepEnv, rows: Float64Array, counts: number[], fleet: Fleet): void => {
  let i = 0;
  while (i < fleet.groups.length && counts[fleet.owner] > 0) {
    const group = fleet.groups[i];
    disbandGroupStep(rows, counts, fleet.owner, group);
    if (group.count < 1) {
      removeGroup(fleet, i);
    } // the promoted children are looked at next, at the same index
    else {
      i++;
    }
  }
  if (fleet.groups.length === 0 && fleet.owner === env.localEmpire) {
    logMessage(env.galaxy, MESSAGE_KIND.fleetLost, fleet.star, "Fleet destroyed for lack of resources.");
  }
};

const fleetIsCut = (env: UpkeepEnv, rows: Float64Array, counts: number[], fleet: Fleet): boolean => {
  if (counts[fleet.owner] < 1 || fleet.route.length > 0) {
    return false;
  } // a moving fleet is spared
  if (fleet.owner === env.localEmpire) {
    return true;
  }
  const at = fleet.owner * KINDS;
  return rows[at] > (env.produced[at] + 1.0) * aiTolerance(env.difficulty);
};

/** The tail of the tick (00425730 lines ~716-890): warns the player once, cuts the fleets of empires that could not pay, kills the fleets left empty. */
export const disbandUnpaidFleets = (env: UpkeepEnv, rows: Float64Array, counts: number[]): void => {
  const log = env.galaxy.messages;
  if (counts[env.localEmpire] < 1) {
    log.upkeepWarned = false;
  } // DAT_005b43b8
  else if (!log.upkeepWarned) {
    log.upkeepWarned = true;
    logMessage(env.galaxy, MESSAGE_KIND.fleetUpkeepShort, null, "Not enough resources to keep the fleet.");
  }
  const fleets = [...env.galaxy.fleets];
  for (const fleet of fleets) {
    if (fleet.owner >= NO_EMPIRE || !fleetIsCut(env, rows, counts, fleet)) {
      continue;
    }
    disbandFleet(env, rows, counts, fleet);
  }
  for (const fleet of fleets) {
    if (fleet.owner < NO_EMPIRE && fleet.groups.length === 0) {
      removeFleet(env.galaxy, fleet);
    }
  }
};
