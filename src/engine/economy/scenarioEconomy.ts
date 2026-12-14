// Initial planet economy for a scenario that has no native dump (everything but KING.SCN).
// Method (approximation, no native dump exists for these files):
//  - the global data (item tables, planner constants, research state, rng plan) is KING's snapshot: those are init.dat / game
//    constants, not per scenario;
//  - an owned planet starts as the KING home planet of the same empire (record + the 9 queued items of the native constructor
//    g_00424250 for an owned planet); the file's planet type word and n are NOT applied to it. A second planet of the same
//    empire (SPHERE, PEP1) gets a copy of that template;
//  - a neutral planet is built by the native constructor rules (genExtraPlanet) from a seed-derived private rng.
//  - native planet index = reverse file order, as in the KING dump.
import { MsvcRng } from "../rng";
import { EMPIRE_RACES } from "../races";
import type { ScnFull } from "../../game/scenarioFull";
import { genExtraPlanet } from "./extraPlanets";
import { dumpPlanet, loadTables, type EconPlanetJson, type EconSnapshot } from "./state";

const SEED_SALT = 0x5ce7; // private stream, separate from the engine's main rng and from the extra planets' stream (0x5017)

/** The player's empire id: the chosen race, else the scenario's own PlayerRace, else the KING default (human). */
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

/** Build the starting economy of `scn` from KING's snapshot (`base`); undefined when the base cannot make neutral planets. */
export function buildScenarioEconomy(
  scn: ScnFull,
  base: EconSnapshot,
  playerRace: string | undefined,
  seed: number,
): EconSnapshot | undefined {
  const tables = loadTables(base);
  const homeOf = new Map<number, EconPlanetJson>(); // KING home planet by empire id (own planets have 9 items)
  for (const p of base.planets) {
    const empire = new DataView(Uint8Array.from(p.rec.match(/../g)!.map((h) => parseInt(h, 16))).buffer).getInt32(
      0xc,
      true,
    );
    if (empire !== 9 && !homeOf.has(empire)) {
      homeOf.set(empire, p);
    }
  }
  const rng = new MsvcRng((seed ^ SEED_SALT) >>> 0);
  const out: EconPlanetJson[] = [];
  for (let star = 0; star < scn.stars.length; star++) {
    scn.stars[star].planets.forEach((planet, slot) => {
      const empire = EMPIRE_RACES.indexOf(planet.owner);
      const template = empire >= 0 ? homeOf.get(empire) : undefined;
      if (template) {
        out.push({
          star,
          slot,
          rec: template.rec,
          items: structuredClone(template.items),
        });
        return;
      }
      const g = genExtraPlanet(base, tables, rng, planet.type);
      if (!g) {
        return;
      }
      out.push({
        star,
        slot,
        rec: dumpPlanet(g),
        items: g.items.map((i) => ({
          type: i.type,
          costs: i.costs ? i.costs.map((c) => [c.kind, c.amt] as [number, number]) : null,
        })),
      });
    });
  }
  if (!out.length) {
    return undefined;
  }
  out.forEach((p, k) => {
    p.index = out.length - 1 - k;
  });
  const { scenarioSha256: _drop, ...rest } = base;
  return {
    ...rest,
    localEmpire: localEmpireOf(scn, playerRace, base.localEmpire),
    planets: out,
  };
}
