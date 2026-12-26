// In-memory ScriptEngineState for VM tests: the diplomacy table (DAT_00608c80) as plain per-pair sets.
// Not the engine's model; the engine binds the same interface to its own state.
import { EMPIRE_COUNT } from "../../races";
import type { ScriptEngineState } from "../script";

const pairKey = (a: number, b: number) => a * EMPIRE_COUNT + b;

export function createMemoryState(
  overrides: Partial<ScriptEngineState> = {},
): ScriptEngineState & { names: string[]; active: boolean[] } {
  const war = new Set<number>(),
    allied = new Set<number>(),
    contact = new Set<number>(),
    proposal = new Set<number>();
  const level = new Map<number, number>();
  const both = (set: Set<number>, a: number, b: number, on: boolean) => {
    for (const k of [pairKey(a, b), pairKey(b, a)]) {
      on ? set.add(k) : set.delete(k);
    }
  };
  const names: string[] = [];
  const active: boolean[] = [];
  const state = {
    names,
    active,
    setRaceName: (race, name) => {
      names[race] = name;
    },
    selectRaceInDiplomacyScreen: () => {},
    setRaceActive: (race, on) => {
      active[race] = on;
    },
    clearRaceFromAllTables: (race) => {
      for (let o = 0; o < EMPIRE_COUNT; o++) {
        for (const set of [war, allied, contact, proposal]) {
          both(set, race, o, false);
        }
        level.delete(pairKey(race, o));
        level.delete(pairKey(o, race));
      }
    },
    hasContact: (a, b) => contact.has(pairKey(a, b)),
    isAllied: (a, b) => allied.has(pairKey(a, b)),
    isAtWarWithAnyone: (race) =>
      Array.from({ length: EMPIRE_COUNT }, (_, o) => o).some((o) => war.has(pairKey(race, o))),
    isAtWar: (a, b) => war.has(pairKey(a, b)),
    declareWar: (a, b) => {
      both(contact, a, b, true);
      both(war, a, b, true);
      both(allied, a, b, false);
      both(proposal, a, b, false);
      level.set(pairKey(a, b), 0);
      level.set(pairKey(b, a), 0);
    },
    makePeace: (a, b) => both(war, a, b, false),
    breakAlliance: (a, b) => both(allied, a, b, false),
    makeAlliance: (a, b) => {
      both(contact, a, b, true);
      both(allied, a, b, true);
      level.set(pairKey(a, b), 3);
      level.set(pairKey(b, a), 3);
    },
    markContact: (a, b) => both(contact, a, b, true),
    setPartnershipLevel: (a, b, v) => {
      level.set(pairKey(a, b), v);
      level.set(pairKey(b, a), v);
    },
    partnershipLevel: (a, b) => level.get(pairKey(a, b)) ?? 0,
    setProposalPending: (a, b) => both(proposal, a, b, true),
    clearProposalPending: (a, b) => both(proposal, a, b, false),
    hasProposalPending: (a, b) => proposal.has(pairKey(a, b)),
    abandonInvasionPlan: () => {},
    starOfPlanet: () => 0,
    planetAuxStat: () => 0,
    planetResource: () => 0,
    planetResourceTotal: () => 0,
    raceResourceTotal: () => 0,
    distributeResource: () => 0,
    withdrawResource: () => 0,
    setPlanetOwner: () => 0,
    queuedItemCount: () => 0,
    hasFleetAtStar: () => false,
    fleetAttackPercent: () => 0,
    shipGroupHullSize: () => 0,
    raceOfDesign: () => 0,
    hasPresenceAt: () => false,
    nameOf: () => "",
    starByName: () => 0,
    fleetOwner: () => 0,
    removeShipGroup: () => {},
    startStrongestDesignBattle: () => 0,
    designOf: () => 0,
    designByName: () => 0,
    designName: () => "",
    hullClassName: () => "",
    stringTableEntry: () => "",
    designStat: () => 0,
    shortestBuildTime: () => 0,
    queuePlanValue: (object) => object,
    reassignRace: () => {},
    starsKnownTo: () => [],
    planetSlotsOwnedBy: () => [],
    fleetsOfRace: () => [],
    fleetsAtStar: () => [],
    groupsOf: () => [],
    shipsOfRace: () => [],
    setResearchGoal: () => {},
    hasTechnology: () => false,
    setNoHeavyShips: () => {},
  } as ScriptEngineState & { names: string[]; active: boolean[] };
  return Object.assign(state, overrides);
}
