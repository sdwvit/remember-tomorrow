// The scenario text of an original game's save (GALAXY.SCN, cp1251) read into the same structure as a .scn.json (src/game/scenarioFull.ts), in English words.
// Mirrors the writer in modules/saveload/save_scenario_data.c and the readers in modules/parser/fn_00492cb0.c (star coords), modules/ai/fn_004b1600.c (tunnels).
// Keywords are case-insensitive, strings are cp1251 up to the next quote. Unknown lines inside a section are skipped; a line that is wrong in a known construct is reported in `warnings`.
import { RACES } from "../../src/engine/races";
import type { ScenarioHeader, ScnJson } from "../../src/game/scenario";
import type { ScnFull, ScnRace, ScnStar } from "../../src/game/scenarioFull";
import { english, englishDeep } from "./russian";

const HEAD_BYTES = 4096; // the header is a few hundred bytes; the stars section after it is not needed
const quoted = (s: string) => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]);

/** The `[Scenario]` header lines: Description, Time, allow, TechnologyScale. */
function parseHeader(bytes: Uint8Array): ScenarioHeader {
  const text = new TextDecoder("windows-1251").decode(bytes.subarray(0, HEAD_BYTES));
  const out: ScenarioHeader = {
    en: "",
    races: [],
    technologyScale: 75,
  };
  let sawScenario = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      continue;
    } // C tokenizer skips blank lines
    const kw = /^(\S+)\s*(.*)$/.exec(line)!;
    const key = kw[1].toLowerCase();
    const rest = kw[2];
    if (key === "[scenario]") {
      sawScenario = true;
      continue;
    }
    if (!sawScenario) {
      return out;
    } // C: "Expected [Scenario]"
    if (key === "description") {
      const q = /^"([^"]*)"\s*"([^"]*)"/.exec(rest);
      if (q) {
        out.en = q[2];
      }
    } else if (key === "time") {
      const n = rest.split(/\s+/).slice(0, 5).map(Number);
      if (n.length === 5 && n.every(Number.isFinite)) {
        out.time = n as ScenarioHeader["time"];
      }
    } else if (key === "allow") {
      const id = RACES.find((r) => r.playable && r.name.toLowerCase() === english(rest.trim()).toLowerCase())?.code;
      if (id && !out.races.includes(id)) {
        out.races.push(id);
      }
    } else if (key === "technologyscale") {
      const v = Number(rest.split(/\s+/)[0]);
      if (Number.isFinite(v)) {
        out.technologyScale = v;
      }
      break; // last header field
    } else {
      break; // first line past the header (Rename [Stars], star ...)
    }
  }
  return out;
}

/** The whole scenario text as a ScnFull (races, planet types and star types in the engine's English; star names as the file writes them). */
export function parseNativeScenario(bytes: Uint8Array): ScnFull {
  const header = parseHeader(bytes);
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
  return englishDeep(out);
}

/** A ScnFull as the .scn.json bytes the engine reads (star names stay the plain strings the file wrote). */
export function scnToJson(scn: ScnFull): Uint8Array {
  const json: ScnJson = {
    description: { en: scn.header.en },
    time: scn.header.time ? [...scn.header.time] : [],
    allow: scn.header.races.map((c) => RACES.find((r) => r.code === c)!.name),
    technologyScale: scn.header.technologyScale,
    stars: scn.stars.map((s) => ({
      name: s.name,
      type: s.type,
      coord: [s.x, s.y, s.z],
      visited: s.visited,
      planets: s.planets,
    })),
    tunnels: scn.tunnels.map((t) => ({ a: scn.stars[t.a].name, b: scn.stars[t.b].name, cost: t.cost })),
    relations: scn.races.map((r) => ({
      race: r.name,
      enemies: r.enemies,
      allies: r.allies,
      partners: r.partners.map((p) => ({ race: p, value: r.partnerLevel[p] ?? 1 })),
      knownby: r.knownby,
      scientific: r.scientific,
    })),
    globals: scn.playerRace ? { playerRace: scn.playerRace } : {},
    settings: scn.settings,
  };
  return new TextEncoder().encode(JSON.stringify(json));
}
