// Full scenario reader (pure; TextDecoder only). Stable ids are 0-based indexes in file order.
// Mirrors the writer in modules/saveload/save_scenario_data.c and the readers in modules/parser/fn_00492cb0.c (star coords),
// modules/ai/fn_004b1600.c (tunnels). Keywords are case-insensitive, strings are cp1251 up to the next quote.
// Unknown lines inside a section are skipped; a line that is wrong in a known construct is reported in `warnings`.
import { nameWord, planetWord, raceWord, starTypeWord } from "./scenarioNames";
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

const quoted = (s: string) => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]);

/** A .scn.json scenario as the same structure (tunnel ends become star indexes). */
function fromJson(j: ScnJson, header: ScenarioHeader): ScnFull {
  const race = raceWord;
  const out: ScnFull = {
    header,
    stars: [],
    tunnels: [],
    races: [],
    playerRace: j.globals.playerRace && race(j.globals.playerRace),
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
      type: starTypeWord(s.type),
      x,
      y,
      z,
      visited: s.visited.map(race),
      planets: s.planets.map((p) => ({ ...p, type: planetWord(p.type), owner: race(p.owner) })),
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
      name: race(r.race),
      enemies: r.enemies.map(race),
      allies: r.allies.map(race),
      partners: r.partners.map((p) => race(p.race)),
      partnerLevel: Object.fromEntries(r.partners.map((p) => [race(p.race), p.value ?? 1])),
      knownby: (r.knownby ?? []).map(race),
      scientific: (r.scientific ?? []).map(race),
    });
  }
  return out;
}

export function parseScenarioFull(bytes: Uint8Array): ScnFull {
  const header = parseScenario(bytes);
  const json = readScnJson(bytes);
  if (json) {
    return fromJson(json, header);
  }
  const out: ScnFull = {
    header,
    stars: [],
    tunnels: [],
    races: [],
    settings: {},
    warnings: [],
  };
  const lines = new TextDecoder("windows-1251").decode(bytes).split(/\r?\n/);
  const starIx = new Map<string, number>();
  let section = "";
  let star: ScnStar | null = null;
  let race: ScnRace | null = null;
  lines.forEach((raw, ln) => {
    const line = raw.trim();
    if (!line) {
      return;
    }
    const m = /^(\S+)\s*(.*)$/.exec(line)!;
    const key = m[1].toLowerCase();
    const rest = m[2];
    const warn = (t: string) => out.warnings.push(`line ${ln + 1}: ${t}`);
    if (key === "rename") {
      section = rest.trim().toLowerCase();
      return;
    } // "Rename [Stars]"
    if (key.startsWith("[") && key.endsWith("]")) {
      section = key;
      star = null;
      race = null;
      return;
    }
    if (section === "[stars]") {
      if (key === "star") {
        star = {
          name: quoted(rest)[0] ?? "",
          type: "",
          x: 0,
          y: 0,
          z: 0,
          visited: [],
          planets: [],
        };
        starIx.set(star.name.toLowerCase(), out.stars.length);
        out.stars.push(star);
      } else if (key === "end") {
        star = null;
      } else if (!star) {
        warn(`"${m[1]}" outside a star block`);
      } else if (key === "type") {
        star.type = quoted(rest)[0] ?? "";
      } else if (key === "coord") {
        const n = rest.split(",").map((v) => Number(v.trim()));
        if (n.length === 3 && n.every(Number.isFinite)) {
          [star.x, star.y, star.z] = n;
        } else {
          warn("bad coord");
        }
      } else if (key === "visited") {
        star.visited = quoted(rest);
      } else if (key === "planet") {
        const q = quoted(rest);
        const n = Number(/",\s*(-?\d+)\s*,/.exec(rest)?.[1]);
        if (q.length === 2 && Number.isFinite(n)) {
          star.planets.push({ type: q[0], n, owner: q[1] });
        } else {
          warn("bad planet");
        }
      }
    } else if (section === "[tonnels]") {
      if (key === "connect") {
        const q = quoted(rest);
        const cost = Number(/,\s*(-?\d+)\s*$/.exec(rest)?.[1]);
        const a = starIx.get((q[0] ?? "").toLowerCase());
        const b = starIx.get((q[1] ?? "").toLowerCase());
        if (a === undefined || b === undefined || !Number.isFinite(cost)) {
          warn("bad connect");
        } else {
          out.tunnels.push({ a, b, cost });
        }
      }
    } else if (section === "[relations]") {
      if (key === "race") {
        race = {
          name: quoted(rest)[0] ?? "",
          enemies: [],
          allies: [],
          partners: [],
          partnerLevel: {},
          knownby: [],
          scientific: [],
        };
        out.races.push(race);
      } else if (key === "end") {
        race = null;
      } else if (race && key === "partners") {
        let last: string | null = null;
        for (const t of rest.matchAll(/"([^"]*)"|\bvalue\s+(-?\d+)/gi)) {
          if (t[1] !== undefined) {
            last = t[1];
            race.partners.push(last);
            race.partnerLevel[last] = 1;
          } else if (last !== null) {
            race.partnerLevel[last] = Number(t[2]);
          }
        }
      } else if (race && (key === "enemies" || key === "allies" || key === "knownby" || key === "scientific")) {
        race[key].push(...quoted(rest));
      }
    } else if (section === "[globals]") {
      if (key === "playerrace") {
        out.playerRace = quoted(rest)[0];
      }
    } else if (section === "[settings]") {
      out.settings[m[1]] = rest;
    }
  });
  return out;
}
