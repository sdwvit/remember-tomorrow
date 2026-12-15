// Scenario header parser (pure, no node/DOM APIs besides TextDecoder). Mirrors modules/newgame/parse_scenario_header.c (g_004a9700):
//   [Scenario]
//   Description "<ru>" "<en>"
//   Time a b c d e
//   allow <race>      (zero or more)
//   TechnologyScale n (optional, the game defaults to 75)
// Everything after that (Rename [Stars], star ... end) is parsed elsewhere and is not read here.
//
// Differences from the C original:
//  - C fails the whole load on a wrong token ("Expected %s, found %s", "Invalid race"). Here a missing/garbled field gives
//    undefined / is skipped, so the menu can still list the file (ru/en fall back to the caller's file name).
//  - C compares keywords case-insensitively (fold table at 004de160); so do we, for keywords and race names.
//  - C reads quoted strings up to 0x22 only; we do the same (no escapes).

import { RACES, type RaceCode } from "../engine/races";
import { raceWord, textIn, type I18nText } from "./scenarioNames";
export type RaceId = RaceCode; // menu race ids = asset codes of engine/races.ts

export type ScenarioHeader = {
  ru: string; // "" for a .scn.json title (it carries en and uk)
  en: string;
  uk?: string;
  races: RaceId[];
  // `Time` line: five ints (C stores them as 32-bit, 32-bit, byte, byte, 32-bit). Meaning of each is still unnamed.
  time?: [number, number, number, number, number];
  technologyScale: number; // C default 75 when the line is absent
};

const HEAD_BYTES = 4096; // the header is a few hundred bytes; the stars section after it is not needed

/** The UTF-8 .scn.json form of a scenario (tools/scenario-gen/scn-to-json.js), or undefined when the bytes are a native .SCN text. */
export type ScnJson = {
  description: { en: string; uk?: string; ru?: string }; // custom text: { en, uk }; ru only in files from before the English keys
  time: number[];
  allow: string[];
  technologyScale?: number;
  stars: { name: I18nText; type: string; coord: number[]; visited: string[]; planets: { type: string; n: number; owner: string }[] }[];
  tunnels: { a: I18nText; b: I18nText; cost: number }[];
  relations: {
    race: string;
    enemies: string[];
    allies: string[];
    partners: { race: string; value?: number }[];
    knownby?: string[];
    scientific?: string[];
  }[];
  globals: { playerRace?: string };
  settings: Record<string, string>;
};
export function readScnJson(bytes: Uint8Array): ScnJson | undefined {
  let i = 0;
  while (i < bytes.length && bytes[i] <= 32) {
    i++;
  }
  return bytes[i] === 0x7b ? (JSON.parse(new TextDecoder("utf-8").decode(bytes)) as ScnJson) : undefined;
}

const raceIds = (names: string[]): RaceId[] => {
  const out: RaceId[] = [];
  for (const n of names) {
    const id = RACES.find((r) => r.playable && r.nativeName.toLowerCase() === raceWord(n.trim()).toLowerCase())?.code;
    if (id && !out.includes(id)) {
      out.push(id);
    }
  }
  return out;
};

export function parseScenario(bytes: Uint8Array): ScenarioHeader {
  const json = readScnJson(bytes);
  if (json) {
    const n = json.time;
    return {
      ru: json.description.ru ?? "",
      en: textIn(json.description, "en"),
      uk: json.description.uk,
      races: raceIds(json.allow),
      time: n?.length === 5 ? (n as ScenarioHeader["time"]) : undefined,
      technologyScale: json.technologyScale ?? 75,
    };
  }
  const text = new TextDecoder("windows-1251").decode(bytes.subarray(0, HEAD_BYTES));
  const out: ScenarioHeader = {
    ru: "",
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
        out.ru = q[1];
        out.en = q[2];
      }
    } else if (key === "time") {
      const n = rest.split(/\s+/).slice(0, 5).map(Number);
      if (n.length === 5 && n.every(Number.isFinite)) {
        out.time = n as ScenarioHeader["time"];
      }
    } else if (key === "allow") {
      const id = RACES.find((r) => r.playable && r.nativeName.toLowerCase() === rest.trim().toLowerCase())?.code;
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

// JSON row served by /api/scenarios (same shape as before, ru/en fall back to the file name).
export type ScenarioRow = {
  file: string;
  ru: string;
  en: string;
  uk?: string;
  races: RaceId[];
  time?: ScenarioHeader["time"];
  technologyScale: number;
};
export const scenarioRow = (file: string, bytes: Uint8Array): ScenarioRow => {
  const h = parseScenario(bytes);
  return {
    file,
    ru: h.ru || h.en || file,
    en: h.en || file,
    uk: h.uk,
    races: h.races,
    time: h.time,
    technologyScale: h.technologyScale,
  };
};
