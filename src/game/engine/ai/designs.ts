// Race design table of the native AI: DAT_005e13a0 (0x2a entries per race = 7 design types x 6 subtypes) and its lazy filler 00494df0, which calls the ported 00406240 (createDesign.ts).
// The rand() stream, the body table and the economy hooks 00406240 needs come from `designContext` (set by the host / the AI step), because the callers of designFor carry only the galaxy.
import type { MsvcRng } from "../rng";
import {
  bodyOf,
  highestLargeBody,
  highestSmallBody,
  isBodyAvailable,
  randomBodyOf3,
  randomBodyOf4,
  selectLargeBody,
  type DesignWorld,
} from "./bodies";
import { combatOfRecord } from "../battle/combat";
import { fuelOfItems } from "./equip";
import { createDesign, type CreateEnv, type DesignRecord } from "./createDesign";
import { designTraits, type DesignTraits } from "./designFlags";
import { hangarDivisor, type Empire, type Galaxy, type ShipDesign, type Star } from "./model";
import { GroupKind as K, GroupState as S } from "./model";

export const DESIGNS_PER_RACE = 0x2a;
export const DESIGN_TYPES = 7;
export const DESIGNS_PER_TYPE = 6;

/** Native index of entry (type, sub) of a race: 00494df0 stores at DAT_005e13a0 + (race*0x2a + type*6 + sub) * 4 for every type 0..6 (the explicit 0x5e13a8.. addresses of the switch are the same linear layout). */
export const designIndex = (race: Empire, type: number, sub: number): number =>
  race * DESIGNS_PER_RACE + type * DESIGNS_PER_TYPE + sub;

/** What the design creator reads from outside the galaxy: the rand() stream (the same generator as env.rand), the body table with the per-race tech flags, and the CreateEnv hooks (items, fit map, availability, economy build time, generation counters, id counter, race names). */
export type DesignContext = {
  rng: MsvcRng;
  world: DesignWorld;
  env: CreateEnv;
  /** DAT_005b4517: the race index set by the science loader / 004a0d.. (the leading tech race); type 3 asks whether its body 10 is researched. */ scienceRace: () => Empire;
};
export const designContext: { current: DesignContext | null } = {
  current: null,
};
const context = (): DesignContext => {
  const c = designContext.current;
  if (c === null) {
    throw new Error(
      "designContext is not set: the AI step must install the rng / body world / CreateEnv before designs are created",
    );
  }
  return c;
};

/** DesignRecord (the 0xf8 byte Ship_Design of 00406240) -> the ShipDesign the AI reads.
 *  NOT NATIVE: the range is what the fitted fuel tanks hold (map units), not the record's g.linkStats.min + max; a design the record gives no range (fighters, large hulls) keeps 0. */
export const toShipDesign = (r: DesignRecord): ShipDesign => ({
  id: r.id,
  invasionModules: r.descentModules,
  colonyModules: r.colonyModules,
  scannerRange: r.scannerRange,
  health: r.health,
  shieldReload: r.shieldReload,
  shipClass: r.body.class,
  range: r.range > 0 ? fuelOfItems(r.items) : 0,
  speed: r.f30, // +0x30
  refs: 0,
  ...(r.satelliteBays && { satelliteBays: r.satelliteBays }),
  hangarLimit: r.hangarLimit,
  attack: r.attack,
  defence: r.defence,
  name: r.name,
  capacity: r.capacity,
  productionCost: r.costs[5],
  costs: [r.costs[0], r.costs[1], r.costs[2], r.costs[3], r.costs[4]],
  sizeIndex: r.body.typeNo,
  items: r.items.map((i) => ({ tech: i.tech, forClass: i.forClass })),
  combat: combatOfRecord(r),
  bodyId: r.body.id, // a ship order's item type is bodyId + 1000 (004234c0); without it the economy queued items of type NaN
});

/** Direct call of 00406240(ecx = type, edx = code, body, race, sum): 0049e380 / 00499750 / 004b0610 make it with type 0 (table slot (0, 0) or (0, 2)), 004968d0 also with type 4 (code 0xe0). Returns null when no body / item fits (native returns 0). */
export type DirectDesignArgs = {
  type: number;
  traits: DesignTraits;
  body: number;
  race: Empire;
  sum: number;
};
export const createDesignDirect = (_g: Galaxy, a: DirectDesignArgs): ShipDesign | null => {
  const rec = createDesign(context().env, a.type, a.traits, a.body, a.race, a.sum);
  return rec === null ? null : toShipDesign(rec);
};

const T_ROCKET = designTraits("rocket");
const T_ENGINES_FIRST = designTraits("enginesFirst");
const T_TURRETS_FIRST = designTraits("turretsFirst");
const T_FIGHTER_BASE = designTraits("turretsFirst", "enginesFirst");
const T_FIGHTER_DAMAGE2_RELOAD = designTraits("turretsFirst", "enginesFirst", "damage2", "reload");
const T_DEFENDER_FIGHTER = designTraits("bigBudget", "damage2", "shield");
const T_SMALL_BUDGET_RELOAD = designTraits("bigBudget", "reload", "turretsFirst", "shield");
const T_SCANNER_PIERCE_RELOAD = designTraits("scanner", "pierce", "reload");

/** 00494df0 (race, sub, type) -> the arguments of its 00406240 call; null for the types it does not fill (>= 7). Type 3 uses DAT_005b4517 (context.scienceRace). */
export const lazyDesignArgs = (
  c: DesignContext,
  race: Empire,
  sub: number,
  type: number,
): Omit<DirectDesignArgs, "race" | "sum"> | null => {
  const { world, rng } = c;
  const player = c.scienceRace();
  switch (type) {
    case 0: {
      if (sub >= 6) {
        return {
          type: 0,
          traits: T_TURRETS_FIRST,
          body: randomBodyOf4(world, rng, race),
        };
      } // slot race*0x2a + sub (past the 6 subtypes, native layout)
      if (sub === 2) {
        return {
          type: 0,
          traits: T_DEFENDER_FIGHTER,
          body: highestSmallBody(world, race),
        };
      }
      if (sub === 3) {
        return {
          type: 0,
          traits: T_SMALL_BUDGET_RELOAD,
          body: randomBodyOf3(world, rng, race),
        };
      }
      if (sub === 4) {
        return {
          type: 0,
          traits: T_ROCKET,
          body: randomBodyOf3(world, rng, race),
        };
      }
      if (sub === 5) {
        return {
          type: 0,
          traits: T_ENGINES_FIRST,
          body: randomBodyOf3(world, rng, race),
        };
      }
      return {
        type: 0,
        traits: sub === 1 ? T_FIGHTER_DAMAGE2_RELOAD : T_FIGHTER_BASE,
        body: randomBodyOf3(world, rng, race),
      };
    }
    case 3: {
      const body = isBodyAvailable(world, player, bodyOf(world, player, 10)!) ? 10 : 9;
      if (sub === 2) {
        return {
          type: 3,
          traits:
            body === 9 ? designTraits("shield", "damage2", "turretsFirst") : designTraits("shield", "turretsFirst"),
          body,
        };
      }
      if (sub === 3) {
        return {
          type: 3,
          traits:
            body === 9
              ? designTraits("bigBudget", "scanner", "shield", "damage2", "turretsFirst")
              : designTraits("bigBudget", "scanner", "shield", "turretsFirst"),
          body,
        };
      }
      if (sub === 4) {
        return { type: 3, traits: designTraits(), body };
      }
      return {
        type: 3,
        traits: designTraits("scanner", "pierce", "reload", "shield"),
        body,
      };
    }
    case 4: {
      if (sub === 2) {
        return {
          type: 4,
          traits: designTraits("bigBudget", "scanner", "shield"),
          body: highestLargeBody(world, race),
        };
      }
      if (sub === 3) {
        return {
          type: 4,
          traits: designTraits("bigBudget", "scanner", "pierce", "reload", "shield"),
          body: highestLargeBody(world, race),
        };
      }
      if (sub === 4) {
        return {
          type: 4,
          traits: designTraits("scanner", "rocket"),
          body: selectLargeBody(world, rng, race),
        };
      }
      if (sub === 5) {
        return {
          type: 4,
          traits: designTraits("scanner", "enginesFirst"),
          body: selectLargeBody(world, rng, race),
        };
      }
      return {
        type: 4,
        traits: T_SCANNER_PIERCE_RELOAD,
        body: selectLargeBody(world, rng, race),
      };
    }
    case 5: {
      if (sub >= 6) {
        return {
          type: 5,
          traits: designTraits("scanner", "turretsFirst"),
          body: selectLargeBody(world, rng, race),
        };
      }
      if (sub === 0) {
        return {
          type: 5,
          traits: designTraits("scanner", "turretsFirst", "shield"),
          body: selectLargeBody(world, rng, race),
        };
      }
      if (sub === 1) {
        return {
          type: 5,
          traits: designTraits("scanner", "turretsFirst", "shield", "pierce", "reload"),
          body: selectLargeBody(world, rng, race),
        };
      }
      if (sub === 4) {
        return {
          type: 5,
          traits: T_ROCKET,
          body: selectLargeBody(world, rng, race),
        };
      }
      if (sub === 5) {
        return {
          type: 5,
          traits: designTraits("scanner", "turretsFirst", "enginesFirst"),
          body: selectLargeBody(world, rng, race),
        };
      }
      return {
        type: 5,
        traits: designTraits("bigBudget", "scanner", "turretsFirst", "shield"),
        body: highestLargeBody(world, race),
      }; // sub 2, 3
    }
    case 1:
    case 2:
    case 6:
      return { type, traits: designTraits("rocket", "enginesFirst"), body: 4 };
    default:
      return null;
  }
};

/** Store a design into the table (loading a saved game / a native dump / tests). */
export const setDesign = (g: Galaxy, race: Empire, type: number, sub: number, design: ShipDesign | null): void => {
  g.designs[designIndex(race, type, sub)] = design;
};

/** 00494df0 (race, sub, type): the entry of the race design table, created lazily when it is still empty. Returns null when 00406240 finds no body for it (native returns 0; the slot stays empty and is retried). */
export const designFor = (g: Galaxy, race: Empire, sub: number, type: number): ShipDesign | null => {
  const i = designIndex(race, type, sub);
  const have = g.designs[i];
  if (have) {
    return have;
  }
  const c = context();
  const args = lazyDesignArgs(c, race, sub, type);
  if (args === null) {
    return null;
  }
  const made = createDesignDirect(g, {
    ...args,
    race,
    sum: g.linkStats.min + g.linkStats.max,
  });
  g.designs[i] = made;
  return made;
};

/** 00498790 (fleet, design): the number of `design` hangar units the fleet's loaded fighters fill: sum over the groups of fleet +0x34 of group.loaded (+0x2c) / DAT_004e21f0[size index of `design`] (C int division). */
export const loadedFighterUnits = (fleet: { groups: { loaded: number }[] }, design: ShipDesign): number => {
  const divisor = hangarDivisor(design);
  let total = 0;
  for (const g of fleet.groups) {
    total += Math.trunc(g.loaded / divisor);
  }
  return total;
};

/**
 * Do the idle fleets of `race` at `star` already fill the hangar limit of the race's carrier design (type 4, sub 0, at most 300)?
 * Each ship group of such a fleet uses up its hull's hangar divisor; the answer is yes as soon as the limit is used up. native 004987d0
 * NATIVE BUG FIXED: 004987d0 reads the design's hangar limit through a null slot when the player race has no such design; we answer false.
 */
export const idleFleetsFillHangarLimit = (g: Galaxy, race: Empire, star: Star): boolean => {
  const design = designFor(g, race, 0, 4);
  if (!design) {
    return false;
  }
  let left = Math.min(design.hangarLimit ?? 0, 300);
  for (const fleet of star.fleets) {
    const head = fleet.groups[0];
    if (fleet.owner !== race || !head || head.kind !== K.Fighter || head.state !== S.Free) {
      continue;
    }
    for (const group of fleet.groups) {
      left -= hangarDivisor(group.design);
      if (left < 1) {
        return true;
      }
    }
  }
  return false;
};
