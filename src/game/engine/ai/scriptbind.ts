import { recordBreach } from "../mergerHistory";
// Binds the script VM's engine seam (ScriptEngineState, script.ts) to the AI galaxy: every state method the VM calls (native switch 0044d3a0, ids 1-77 and 80; 78 and 79 do not exist
// natively) is bound here, split into `world` (galaxy-wide) and `pair` (the race pair state of the diplomacy table, native DAT_00608c80 rows) partials. `unportedEngineState` stays the base
// so a method added to the interface without a binding throws loudly instead of inventing a value.
// Row masks: enemies = war, allies = alliance, knownBy = contact, scientific = proposal pending / joint research (the mask 0048dcf0 reads), partners[] = partnership level bytes.
import { setScientific } from "../scientificExchange";
import { buildTimeRange } from "../economy/buildtime";
import { inheritDesigns } from "./playerdesign";
import { DESIGNS_PER_RACE, designFor, designIndex } from "./designs";
import { refreshFleetOwnership, releaseGroupRefs, removeFleet } from "./fleetops";
import { deleteInvasion } from "./invasionlist";
import { addPlan } from "./plans";
import { isTechResearched } from "./designworld";
import { fleetStrength, shipStrength, winProbability } from "./strength";
import {
  NO_EMPIRE,
  type Empire,
  type Fleet,
  type Galaxy,
  type RaceRow,
  type ShipDesign,
  type ShipGroup,
  type Star,
} from "./model";
import type { EconPlanet } from "../economy/tickOutput";
import { unportedEngineState, type ScriptEngineState } from "./script";
import { EMPIRE_COUNT } from "../races";
import { GroupState as S } from "./model";
import { intersects } from "./empireSet";
import { HULL_CLASS_NAMES, RESOURCE_NAMES } from "../nativeWords";
import { firstPlanetIndex } from "./planetindex";

/** Both directions of a pair mask, as the native cases write them. */
const setBoth = (
  g: Galaxy,
  a: Empire,
  b: Empire,
  field: "enemies" | "allies" | "knownBy" | "scientific",
  on: boolean,
): void => {
  if (field === "scientific") {
    setScientific(g.races, a, b, on, g.messages.tick); // keeps the signing date with the bit
    return;
  }
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    const row = g.races[from];
    if (on) {
      row[field].add(to);
    } else {
      row[field].delete(to);
    }
  }
};
const has = (g: Galaxy, a: Empire, b: Empire, field: "enemies" | "allies" | "knownBy" | "scientific"): boolean =>
  g.races[a][field].has(b);

/** id 24 (0044c3b0 + the bit clearing loop): forget the race everywhere; its own row is emptied. */
const clearRace = (g: Galaxy, race: Empire): void => {
  const own: RaceRow = g.races[race];
  own.enemies = new Set();
  own.allies = new Set();
  own.knownBy = new Set();
  own.scientific = new Set();
  own.scientificSigned = new Map();
  own.partners = own.partners.map(() => 0);
  for (let other = 0; other < EMPIRE_COUNT; other++) {
    const row = g.races[other];
    for (const field of ["enemies", "allies", "knownBy", "scientific"] as const) {
      row[field].delete(race);
    }
    row.scientificSigned?.delete(race);
    if (race < row.partners.length) {
      row.partners[race] = 0;
    }
  }
};

/** id 39 / 40: the tech of a name (the tech id of TECH.ALL, case-insensitive); null for "NONE" or an unknown name. */
const techByName = (g: Galaxy, name: string) => {
  const wanted = name.toUpperCase();
  return g.science.techs.find((t) => t.id.toUpperCase() === wanted) ?? null;
};

/** id 80 (0049f2e0): drop the head invasion plan of the race when it is primary, not yet executing and no enemy of the race is at (or has a fleet at) the target. */
const abandonInvasionPlan = (g: Galaxy, race: Empire): void => {
  const head = g.ai[race].invasions[0];
  if (!head || !head.primary || head.executing) {
    return;
  }
  if (
    intersects(g.races[race].enemies, head.target.fleetOwners) ||
    intersects(g.races[race].enemies, head.target.presence)
  ) {
    return;
  }
  deleteInvasion(g, race, head);
};

/** What the script state needs from the economy side. */
export type ScriptStateEnv = {
  /** native 0042f850: a planet slot changes hands (colonize.ts). */
  colonize: (g: Galaxy, slot: number, star: Star, owner: Empire, invaded: boolean) => void;
  /** Browser random source in [0, 1) for the auto-resolved test battle of id 65. */
  random: () => number;
  /** The battle screen for the duel of id 65: `first` (20 ships of the strongest design) against `second` (20 ships of the race's design) of `race`. Returns false when the
   *  screen cannot be used now (another fight waits); otherwise `done(result byte)` is called once the player has fought it. Absent: the duel is auto-resolved. */
  duel?: (first: ShipDesign, second: ShipDesign, race: Empire, done: (result: number) => void) => boolean;
};

/** Opaque numbers the script world holds for stars, fleets, groups and designs; 0 is "none". Planets use their index in g.planets directly. */
export class Handles {
  private readonly objects: object[] = [];
  private readonly ids = new WeakMap<object, number>();
  of(o: object | null | undefined): number {
    if (!o) {
      return 0;
    }
    let id = this.ids.get(o);
    if (id === undefined) {
      this.objects.push(o);
      id = this.objects.length;
      this.ids.set(o, id);
    }
    return id;
  }
  /** The handed-out objects in handle order (handle n is entry n - 1): script variables hold these numbers, so a save keeps the order. */
  list(): object[] {
    return [...this.objects];
  }
  /** Restores the table of a save (on a fresh Handles). */
  load(objects: object[]): void {
    this.objects.length = 0;
    this.objects.push(...objects);
    objects.forEach((o, i) => this.ids.set(o, i + 1));
  }
  get<T extends object>(handle: number): T | null {
    return (this.objects[handle - 1] as T | undefined) ?? null;
  }
}

/** Ships on each side of the test battle of id 65 (0044c640 builds two 20-ship fleets). */
const TEST_BATTLE_SHIPS = 20;
const SMALL_HULL_LIMIT = 4; // 0044c640 only considers hulls with a size index below 4
const NO_STRONG_DESIGN_ANSWER = 1; // native result when no design qualifies
const SCRIPT_RACE_ANY = null;
const RESOURCE_BASE = 0x34; // planet +0x34 + 4 * resource: the stock floats
const AUX_BASE = 0x10;
const PLANET_TOTAL = 0x5c;
const OLD_COLONY_BODY = 8; // script body type 8 is read as 5 (id 68)

/** What the binding groups share: the galaxy, the host, the handle table and the lookups the native cases repeat. */
type ScriptContext = {
  g: Galaxy;
  env: ScriptStateEnv | undefined;
  handles: Handles;
  planetAt: (h: number) => EconPlanet;
  starIdx: (star: Star) => number;
  wanted: (race: Empire, filter: number | null) => boolean;
  designOwner: (d: ShipDesign) => number;
  ownedPlanets: (race: Empire) => EconPlanet[];
  resourceTotal: (race: Empire, resource: number) => number;
};

const makeContext = (g: Galaxy, env: ScriptStateEnv | undefined, handles: Handles): ScriptContext => {
  const active = (race: Empire): boolean => race < NO_EMPIRE && g.races[race].present;
  const ownedPlanets = (race: Empire): EconPlanet[] => g.planets.filter((p) => p.owner === race);
  return {
    g,
    env,
    handles,
    ownedPlanets,
    planetAt: (h) => g.planets[h],
    starIdx: (star) => firstPlanetIndex(g, star),
    wanted: (race, filter) => active(race) && (filter === SCRIPT_RACE_ANY || filter === race),
    designOwner: (d) => {
      const i = g.designs.indexOf(d);
      return i < 0 ? NO_EMPIRE : Math.floor(i / 0x2a);
    },
    resourceTotal: (race, resource) =>
      ownedPlanets(race).reduce((sum, p) => sum + p.getF(RESOURCE_BASE + 4 * resource), 0),
  };
};

/** Stars, fleets and ship groups: who is where, and the fleet-changing calls. */
const starFleetBindings = ({ g, env, handles, starIdx, wanted }: ScriptContext): Partial<ScriptEngineState> => ({
  starsKnownTo: (race) =>
    g.stars.filter((s) => race === SCRIPT_RACE_ANY || s.presence.has(race)).map((s) => handles.of(s)),
  planetSlotsOwnedBy: (race) => {
    const out: number[] = [];
    // the first planet index of each star (starIdx), in one pass over the planets
    const firstOf = new Map<Star, number>();
    g.planets.forEach((p, i) => {
      if (!firstOf.has(p.star)) {
        firstOf.set(p.star, i);
      }
    });
    for (const star of g.stars) {
      const first = firstOf.get(star) ?? 0;
      star.slots.forEach((slot, k) => {
        if (race === SCRIPT_RACE_ANY || slot.owner === race) {
          out.push(first + k);
        }
      });
    }
    return out;
  },
  fleetsOfRace: (race) => g.fleets.filter((f) => wanted(f.owner, race)).map((f) => handles.of(f)),
  fleetsAtStar: (star, race) =>
    (handles.get<Star>(star)?.fleets ?? []).filter((f) => wanted(f.owner, race)).map((f) => handles.of(f)),
  groupsOf: (object) =>
    (handles.get<Fleet>(object)?.groups ?? []).map((group) => ({
      group: handles.of(group),
      members: group.children.map((c) => handles.of(c)),
    })),
  hasFleetAtStar: (star, race) => (handles.get<Star>(star)?.fleets ?? []).some((f) => wanted(f.owner, race)),
  fleetAttackPercent: (fleet) => {
    const f = handles.get<Fleet>(fleet);
    return f ? Math.trunc(fleetStrength(f).attack * 100) : 0;
  },
  hasPresenceAt: (star, race) => handles.get<Star>(star)?.presence.has(race) ?? false,
  nameOf: (object) => handles.get<{ name: string }>(object)?.name ?? "",
  starByName: (name) => handles.of(g.stars.find((s) => s.name.toLowerCase() === name.toLowerCase())),
  fleetOwner: (fleet) => handles.get<Fleet>(fleet)?.owner ?? NO_EMPIRE,
  removeShipGroup: (fleetHandle, groupHandle, release) => {
    // 004aa840 (+ 00422ae0 when release)
    const fleet = handles.get<Fleet>(fleetHandle);
    const group = handles.get<ShipGroup>(groupHandle);
    if (!fleet || !group) {
      return;
    }
    fleet.groups = fleet.groups.filter((x) => x !== group);
    fleet.owners = new Set(fleet.groups.map((x) => x.owner ?? fleet.owner));
    if (fleet.groups.length === 0) {
      removeFleet(g, fleet);
    }
    if (release) {
      releaseGroupRefs(group);
    }
  },
  reassignRace: (from, to) => {
    if (to === g.player && from !== to && from >= 0 && from < EMPIRE_COUNT) {
      inheritDesigns(g, from);
    }
    for (const star of g.stars) {
      star.slots.forEach((slot, k) => {
        if (slot.owner !== from) {
          return;
        }
        slot.owner = to;
        if (env) {
          env.colonize(g, k, star, to, false);
        }
      });
      star.presence = new Set(star.slots.map((s) => s.owner));
      if (star.knownBy.has(from)) {
        star.knownBy.add(to);
      }
    }
    for (const fleet of g.fleets) {
      if (fleet.owner !== from) {
        continue;
      }
      fleet.owner = to;
      for (const group of fleet.groups) {
        if (to === g.player) {
          group.kind = 0x6f;
        }
        group.target = null;
        group.state = S.Free;
        group.owner = to;
        for (const c of group.children) {
          if (to === g.player) {
            c.kind = 0x6f;
          }
          c.target = null;
          c.state = 0;
          c.owner = to;
        }
      }
      refreshFleetOwnership(fleet);
    }
  },
});

/** Planets and the stocks on them. */
const planetBindings = (c: ScriptContext): Partial<ScriptEngineState> => {
  const { g, env, handles, planetAt, ownedPlanets, resourceTotal } = c;
  return {
    starOfPlanet: (planet) => handles.of(planetAt(planet).star),
    planetAuxStat: (planet, index) => Math.trunc(planetAt(planet).getF(AUX_BASE + 4 * index)),
    planetResource: (planet, resource) => Math.trunc(planetAt(planet).getF(RESOURCE_BASE + 4 * resource)),
    planetResourceTotal: (planet) => Math.trunc(planetAt(planet).getF(PLANET_TOTAL)),
    raceResourceTotal: (race, resource) => Math.trunc(resourceTotal(race, resource)), // 004312e0
    distributeResource: (race, resource, amount) => {
      // 004313c0: even share, the remainder goes to the first planet
      const owned = ownedPlanets(race);
      if (owned.length === 0) {
        return 0;
      }
      const share = Math.trunc(amount / owned.length);
      let rest = amount % owned.length;
      for (const p of owned) {
        p.setF(RESOURCE_BASE + 4 * resource, p.getF(RESOURCE_BASE + 4 * resource) + rest + share);
        rest = 0;
      }
      return share;
    },
    withdrawResource: (race, resource, amount) => {
      // 004314f0: pro rata; returns what the stock could not cover
      const owned = ownedPlanets(race);
      const total = Math.trunc(resourceTotal(race, resource));
      let uncovered = 0;
      if (total < amount) {
        uncovered = amount - total;
        amount = total;
      }
      if (total > 0 && owned.length > 0) {
        for (const p of owned) {
          const have = p.getF(RESOURCE_BASE + 4 * resource);
          if (!(have > 0)) {
            continue;
          }
          let take = Math.trunc((amount * have) / total + 1);
          if (take > have) {
            take -= 1;
          } // native: retries one less when the first share overshoots
          if (take <= have) {
            p.setF(RESOURCE_BASE + 4 * resource, have - take);
          }
        }
      }
      return uncovered;
    },
    setPlanetOwner: (planet, owner, amount, loseBuildings) => {
      // 0042f580 (the slot owner byte, then the ownership change)
      const p = planetAt(planet);
      const star = p.star;
      const slot = g.planets.filter((q) => q.star === star).indexOf(p);
      if (star.slots[slot]) {
        star.slots[slot].owner = owner;
      }
      if (p.owner === owner) {
        // same owner: the amount is added to the stocks
        p.stock48 += amount * 10;
        p.stock50 += amount;
        p.stock5c += amount;
        return 0;
      }
      if (!env) {
        throw new Error("script id 54: colonize host not wired");
      }
      env.colonize(g, slot, star, owner, loseBuildings);
      return 0;
    },
    queuedItemCount: (planet, itemType) => planetAt(planet).items.filter((it) => it.type === itemType).length,
  };
};

/** Designs, the test battle, text tables and the design plan. */
const designBindings = (c: ScriptContext): Partial<ScriptEngineState> => {
  const { g, env, handles, designOwner } = c;
  return {
    shipGroupHullSize: (group) => {
      const gr = handles.get<ShipGroup>(group);
      return gr?.design.sizeIndex ?? -1;
    },
    // native 0x2d walks the global design list (DAT_004e3e68): the PLAYER's designs (owner = DAT_005a9bec) whose hull class equals the argument (-1: every class).
    // Only the ship order dialog uses it (the player picks a class and model to order at a partner's factories); the argument is a hull class, not a race.
    shipsOfRace: (hullClass) =>
      g.designs
        .filter(
          (d): d is ShipDesign =>
            !!d && designOwner(d) === g.player && (hullClass === null || d.sizeIndex === hullClass),
        )
        .map((d) => handles.of(d)),
    raceOfDesign: (design) => {
      const d = handles.get<ShipDesign>(design);
      return d ? designOwner(d) : NO_EMPIRE;
    },
    designOf: (race, bodyType, sub) => handles.of(designFor(g, race, sub, bodyType === OLD_COLONY_BODY ? 5 : bodyType)),
    // id 65 (0044c640): the player's strongest small-hull design plays 20 ships against 20 ships of the race's own first design in the battle screen (StartE1XE), whose result byte is
    // the answer: 0 = the strongest design's side has ships left, 1 = it has none (or no such design exists). The engine shows the fight (env.duel, `resume` continues the script).
    // DEVIATION: with no battle screen (tests, another fight waiting) the fight is resolved by the strength formula of the brief battle (00499520).
    startStrongestDesignBattle: (race, resume) => {
      let strongest: ShipDesign | null = null;
      const start = designIndex(g.player, 0, 0);
      const playerSlots = g.designs.slice(start, start + DESIGNS_PER_RACE);
      for (const d of [...playerSlots, ...(g.playerDesigns ?? [])]) {
        if (d && d.sizeIndex < SMALL_HULL_LIMIT && (strongest === null || strongest.attack < d.attack)) {
          strongest = d;
        }
      }
      if (strongest === null) {
        return NO_STRONG_DESIGN_ANSWER;
      }
      const own = g.designs[designIndex(race, 0, 1)] ?? (race !== g.player ? designFor(g, race, 1, 0) : null);
      if (own === null) {
        return 0;
      } // native: no test design could be made -> 0
      if (resume && env?.duel?.(strongest, own, race, resume)) {
        return null;
      }
      const a = shipStrength(strongest),
        b = shipStrength(own);
      const win = winProbability(
        a.attack * TEST_BATTLE_SHIPS,
        a.defence * TEST_BATTLE_SHIPS,
        b.attack * TEST_BATTLE_SHIPS,
        b.defence * TEST_BATTLE_SHIPS,
      );
      return (env?.random() ?? 0.5) * 1000 < win ? 0 : 1;
    },
    hullClassName: (sizeIndex) => HULL_CLASS_NAMES[Math.min(Math.max(sizeIndex, 0), HULL_CLASS_NAMES.length - 1)],
    stringTableEntry: (index) => {
      const name = RESOURCE_NAMES[index];
      if (name === undefined) {
        throw new Error(`script id 72: text table index ${index} is past the table (native reads beyond it)`);
      }
      return name;
    },
    designByName: (name) => handles.of(g.designs.find((d) => d?.name === name)),
    designName: (design) => handles.get<ShipDesign>(design)?.name ?? "",
    designStat: (design, index) => {
      const d = handles.get<ShipDesign>(design);
      if (!d) {
        return 0;
      }
      if (index === 8) {
        return d.capacity;
      }
      return index >= 0 && index < 5 ? Math.trunc(d.costs[index]) : 0;
    },
    shortestBuildTime: (design, race) => {
      const d = handles.get<ShipDesign>(design);
      return d ? buildTimeRange(g.planets, d.capacity, race, true).min : 0;
    }, // 00431620
    queuePlanValue: (object, value) => {
      // 0044d3a0 case 0x4a: a kind 0x6f plan carrying the design handle in its build field
      const design = handles.get<ShipDesign>(value);
      const node = addPlan(g, object as Empire, 0x6f, 0, 0, null);
      node.build = design;
      return object;
    },
  };
};

/** The race pair state of the diplomacy table, research and invasion plans. */
const pairBindings = (g: Galaxy): Partial<ScriptEngineState> => {
  const level = (a: Empire, b: Empire): number => g.races[a].partners[b] ?? 0;
  const setLevel = (a: Empire, b: Empire, v: number): void => {
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      if (to < g.races[from].partners.length) {
        g.races[from].partners[to] = v;
      }
    }
  };
  return {
    setRaceName: () => {}, // names come from the races table
    selectRaceInDiplomacyScreen: () => {}, // UI only
    setRaceActive: (race, active) => {
      g.races[race].present = active;
    },
    clearRaceFromAllTables: (race) => clearRace(g, race),
    hasContact: (a, b) => has(g, a, b, "knownBy"),
    isAllied: (a, b) => has(g, a, b, "allies"),
    isAtWarWithAnyone: (race) => g.races[race].enemies.size > 0,
    isAtWar: (a, b) => has(g, a, b, "enemies"),
    // id 29 falls through into the proposal clearing of id 37 (verified in 0044d3a0)
    declareWar: (a, b) => {
      recordBreach(g, a, b);
      setBoth(g, a, b, "knownBy", true);
      setBoth(g, a, b, "enemies", true);
      setBoth(g, a, b, "allies", false);
      setLevel(a, b, 0);
      setBoth(g, a, b, "scientific", false);
    },
    makePeace: (a, b) => {
      if (g.races[a].enemies.has(b)) {
        g.mergers?.[a].peace.set(b, g.messages.tick);
        g.mergers?.[b].peace.set(a, g.messages.tick);
      }
      setBoth(g, a, b, "enemies", false);
    },
    breakAlliance: (a, b) => {
      if (g.races[a].allies.has(b)) {
        recordBreach(g, a, b);
      }
      g.mergers?.[a].allies.delete(b);
      g.mergers?.[b].allies.delete(a);
      setBoth(g, a, b, "allies", false);
    },
    makeAlliance: (a, b) => {
      setBoth(g, a, b, "knownBy", true);
      setBoth(g, a, b, "allies", true);
      setLevel(a, b, 3);
    },
    markContact: (a, b) => setBoth(g, a, b, "knownBy", true),
    setPartnershipLevel: (a, b, v) => setLevel(a, b, v),
    partnershipLevel: (a, b) => level(a, b),
    setProposalPending: (a, b) => setBoth(g, a, b, "scientific", true),
    clearProposalPending: (a, b) => setBoth(g, a, b, "scientific", false),
    hasProposalPending: (a, b) => has(g, a, b, "scientific"),
    setResearchGoal: (race, name) => {
      g.science.target[race] = techByName(g, name);
    },
    hasTechnology: (race, name) => {
      const t = techByName(g, name);
      return !!t && isTechResearched(g, t.id, race);
    },
    setNoHeavyShips: (race, on) => {
      g.races[race].noHeavyShips = on;
    },
    abandonInvasionPlan: (race) => abandonInvasionPlan(g, race),
  };
};

export function makeGalaxyScriptState(
  g: Galaxy,
  env?: ScriptStateEnv,
  handles: Handles = new Handles(),
): ScriptEngineState {
  const c = makeContext(g, env, handles);
  return Object.assign(
    Object.create(unportedEngineState) as ScriptEngineState,
    starFleetBindings(c),
    planetBindings(c),
    designBindings(c),
    pairBindings(g),
  );
}
