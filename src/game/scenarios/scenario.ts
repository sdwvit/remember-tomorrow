// Scenario header reader for the .scn.json scenario files (tools/scenario-gen/scn-to-json.js writes them from the original .SCN text):
//   { description: { en, uk }, time: [5 ints], allow: [race], technologyScale?, stars, tunnels, relations, globals, settings }
// A file that is not such a JSON gives an empty header, so the menu can still list it (the title falls back to the file name).

import { RACES, type RaceCode } from "../engine/races";
import type { I18nText } from "./scenarioNames";
export type RaceId = RaceCode; // menu race ids = asset codes of engine/races.ts

export type ScenarioHeader = {
  en: string;
  uk?: string;
  races: RaceId[];
  // `Time` line: five ints (C stores them as 32-bit, 32-bit, byte, byte, 32-bit). Meaning of each is still unnamed.
  time?: [number, number, number, number, number];
  technologyScale: number; // C default 75 when the line is absent
};

/** The UTF-8 .scn.json form of a scenario. Words are English keys: race plurals ("Humans"), "Neutral", "Rich"/"Poor"/"Normal"/"Normal2", "Light blue giant". */
export type ScnJson = {
  description: { en: string; uk?: string };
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
/** The scenario JSON of the bytes, or undefined when they are not a JSON object. */
export function readScnJson(bytes: Uint8Array): ScnJson | undefined {
  let i = 0;
  while (i < bytes.length && bytes[i] <= 32) {
    i++;
  }
  if (bytes[i] !== 0x7b) {
    return undefined;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8").decode(bytes)) as ScnJson;
  } catch {
    return undefined;
  }
}

const raceIds = (names: string[]): RaceId[] => {
  const out: RaceId[] = [];
  for (const n of names) {
    const id = RACES.find((r) => r.playable && r.name.toLowerCase() === n.trim().toLowerCase())?.code;
    if (id && !out.includes(id)) {
      out.push(id);
    }
  }
  return out;
};

export function parseScenario(bytes: Uint8Array): ScenarioHeader {
  const json = readScnJson(bytes);
  if (!json) {
    return { en: "", races: [], technologyScale: 75 };
  }
  const n = json.time;
  return {
    en: json.description.en,
    uk: json.description.uk,
    races: raceIds(json.allow),
    time: n?.length === 5 ? (n as ScenarioHeader["time"]) : undefined,
    technologyScale: json.technologyScale ?? 75,
  };
}

// JSON row served by /api/scenarios (the title falls back to the file name).
export type ScenarioRow = {
  file: string;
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
    en: h.en || file,
    uk: h.uk,
    races: h.races,
    time: h.time,
    technologyScale: h.technologyScale,
  };
};
