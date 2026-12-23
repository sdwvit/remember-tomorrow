// Initial planet economy of a scenario, constructed from the file the way the native new-game setup does it:
//  - the main rng is seeded and the draws of the setup that runs before the planets are skipped (PRE_PLANET_DRAWS: g_004a92c0 9,
//    g_0048b310 48; the counts were measured on KING, their effect is not ported);
//  - every planet of the file goes through the planet constructor (genPlanet = g_00424250 + the item queue of g_00424db0) with its
//    type word and owner, in native array order: stars in reverse file order, a star's planets in file order;
//  - the global data (item tables, planner constants, type records, research state, rng plan) is economyBase.
// Verified on TheKingOnAHill.SCN: all 50 planets and the 485 draws consumed equal the native dump (scenarioEconomy.test.ts).
import { MsvcRng } from "../rng";
import { EMPIRE_RACES } from "../races";
import { PLANET_TYPE } from "../nativeWords";
import type { ScnFull } from "../../scenarios/scenarioFull";
import type { EconomyBase } from "./economyBase";
import { planetGenDataOf } from "./extraPlanets";
import { genPlanet } from "./planetGen";
import { dumpPlanet, loadTables, type EconPlanetJson, type EconSnapshot } from "./state";

const PRE_PLANET_DRAWS = 9 + 48;
const NEUTRAL = 9;
const DEFAULT_LOCAL = 6; // human
const TYPE_INDEX: Record<string, number> = { [PLANET_TYPE.rich]: 0, [PLANET_TYPE.poor]: 1, [PLANET_TYPE.normal]: 2 };

/** The player's empire id: the chosen race, else the scenario's own PlayerRace, else the default (human). */
export const localEmpireOf = (scn: ScnFull, playerRace: string | undefined, fallback: number): number => {
  const byName = (n: string | undefined): number => (n ? EMPIRE_RACES.indexOf(n) : -1);
  const e = byName(playerRace);
  if (e >= 0) {
    return e;
  }
  const s = byName(scn.playerRace);
  if (s >= 0) {
    return s;
  }
  return fallback;
};

/** The starting economy of `scn`; undefined when it has no planets or the base has no planet type records. */
export function buildScenarioEconomy(
  scn: ScnFull,
  base: EconomyBase,
  playerRace: string | undefined,
  seed: number,
): EconSnapshot | undefined {
  const data = planetGenDataOf(base, loadTables({ ...base, localEmpire: 0, planets: [] }));
  if (!data) {
    return undefined;
  }
  const order = scn.stars
    .flatMap((s, star) => s.planets.map((p, slot) => ({ star, slot, p })))
    .sort((a, b) => b.star - a.star || a.slot - b.slot); // native array order
  const rng = new MsvcRng(seed);
  rng.skip(PRE_PLANET_DRAWS);
  const planets: EconPlanetJson[] = order.map(({ star, slot, p }, index) => {
    const empire = EMPIRE_RACES.indexOf(p.owner);
    const g = genPlanet(rng, TYPE_INDEX[p.type] ?? 2, empire >= 0 ? empire : NEUTRAL, data);
    return {
      star,
      slot,
      index,
      rec: dumpPlanet(g),
      items: g.items.map((i) => ({
        type: i.type,
        costs: i.costs ? i.costs.map((c) => [c.kind, c.amt] as [number, number]) : null,
      })),
    };
  });
  if (!planets.length) {
    return undefined;
  }
  return { ...base, localEmpire: localEmpireOf(scn, playerRace, DEFAULT_LOCAL), planets, rngDraws: rng.draws };
}
