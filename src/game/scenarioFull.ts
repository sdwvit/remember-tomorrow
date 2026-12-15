// Full scenario reader of the .scn.json files (pure). Stable ids are 0-based indexes in file order.
// Mirrors the writer in modules/saveload/save_scenario_data.c and the readers in modules/parser/fn_00492cb0.c (star coords),
// modules/ai/fn_004b1600.c (tunnels).
import { nameWord } from "./scenarioNames";
import { parseScenario, readScnJson, type ScnJson, type ScenarioHeader } from "./scenario";

export type ScnPlanet = { type: string; n: number; owner: string };
export type ScnStar = {
  name: string;
  type: string;
  x: number;
  y: number;
  z: number;
  visited: string[];
  planets: ScnPlanet[];
};
export type ScnTunnel = { a: number; b: number; cost: number }; // star indexes
/** One [Relations] race block (print_race_relations 004b1a10 writes it, parse_race_design_file 004b1760 / 004b07e0 read it). `partners` are the names listed; `partnerLevel` the level written after a name ("Value n", absent = 1).
 *  knownby / scientific exist only in saved scenarios (a save's GALAXY.SCN); shipped scenarios omit them. */
export type ScnRace = {
  name: string;
  enemies: string[];
  allies: string[];
  partners: string[];
  partnerLevel: Record<string, number>;
  knownby: string[];
  scientific: string[];
};
export type ScnFull = {
  header: ScenarioHeader;
  stars: ScnStar[];
  tunnels: ScnTunnel[];
  races: ScnRace[];
  playerRace?: string;
  settings: Record<string, string>; // key (as written) -> raw rest of line
  warnings: string[];
};

/** A .scn.json scenario as the same structure (tunnel ends become star indexes). */
function fromJson(j: ScnJson, header: ScenarioHeader): ScnFull {
  const out: ScnFull = {
    header,
    stars: [],
    tunnels: [],
    races: [],
    playerRace: j.globals.playerRace,
    settings: { ...j.settings },
    warnings: [],
  };
  const ix = new Map<string, number>();
  j.stars.forEach((s, i) => {
    const name = nameWord(s.name);
    ix.set(name.toLowerCase(), i);
    const [x = 0, y = 0, z = 0] = s.coord;
    out.stars.push({
      name,
      type: s.type,
      x,
      y,
      z,
      visited: s.visited,
      planets: s.planets,
    });
  });
  for (const t of j.tunnels) {
    const a = ix.get(nameWord(t.a).toLowerCase());
    const b = ix.get(nameWord(t.b).toLowerCase());
    if (a === undefined || b === undefined) {
      out.warnings.push(`tunnel ${nameWord(t.a)} - ${nameWord(t.b)}: unknown star`);
    } else {
      out.tunnels.push({ a, b, cost: t.cost });
    }
  }
  for (const r of j.relations) {
    out.races.push({
      name: r.race,
      enemies: r.enemies,
      allies: r.allies,
      partners: r.partners.map((p) => p.race),
      partnerLevel: Object.fromEntries(r.partners.map((p) => [p.race, p.value ?? 1])),
      knownby: r.knownby ?? [],
      scientific: r.scientific ?? [],
    });
  }
  return out;
}

export function parseScenarioFull(bytes: Uint8Array): ScnFull {
  const header = parseScenario(bytes);
  const json = readScnJson(bytes);
  if (!json) {
    return { header, stars: [], tunnels: [], races: [], settings: {}, warnings: ["not a scenario .json file"] };
  }
  return fromJson(json, header);
}
