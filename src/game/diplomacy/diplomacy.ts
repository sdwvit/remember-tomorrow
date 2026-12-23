// The diplomacy screen's adapter over the engine's view (engine/diplomacy.ts, snapshot.diplomacy): per-empire display data and the words the screen shows.
import { parseLang } from "../tech/tech";
import { withParagraphs } from "./raceBreaks";
import type { RelationBand, RelationStatus, TechStanding } from "../engine/diplomacy";

import { assetUrl } from "../../resources/assetUrl";
import { raceByName, type RaceCode } from "../engine/races";
export const empireOf = raceByName; // native slot order: engine/races.ts

// English UI keys (translated through the ui.* entries of json/lang/uk.json)
export const BAND_LABEL: Record<RelationBand, string> = {
  war: "War",
  hostile: "Hostile",
  neutral: "Neutral",
  friendly: "Friendly",
  allied: "Allied",
};
export const TECH_LABEL: Record<TechStanding, string> = {
  farBehind: "Far behind",
  behind: "Behind",
  par: "On par",
  ahead: "Ahead",
  farAhead: "Far ahead",
};
export const STATUS_LABEL: Record<RelationStatus, string> = {
  war: "War",
  neutral: "Neutral",
  allied: "Allied",
};

// The native race descriptions: json/lang/{en,uk}.json entries "race.<CODE>" = "NAME \n text" (the \n is two characters), one per empire.

export type RaceTexts = { en: Map<string, string>; uk: Map<string, string> };
let texts: Promise<RaceTexts> | undefined;
/** The en and uk tables from the dev server; a failure is not cached. */
export const loadRaceTexts = (): Promise<RaceTexts> => {
  texts ??= Promise.all([
    fetch(assetUrl("/json/lang/en.json")).then((r) => r.text()),
    fetch(assetUrl("/json/lang/uk.json")).then((r) => r.text()),
  ])
    .then(([en, uk]) => ({ en: parseLang(en), uk: parseLang(uk) }))
    .catch((err) => {
      texts = undefined;
      throw err;
    });
  return texts;
};
/** The description of one empire (scenario name) in a language, without its heading line; "" when the game has none. */
export const raceDescription = (tx: RaceTexts, ru: string, lang: "en" | "uk"): string => {
  const code = raceByName(ru)?.code;
  const key = code && `race.${code}`;
  const text = key && (tx[lang].get(key) ?? tx.en.get(key));
  return text
    ? text
        .replace(/^[^\\]*\\n\s*/, "")
        .replace(/\\n/g, "\n")
        .trim()
    : "";
};

/** The description as paragraphs: the native line breaks plus the hand-placed ones of raceBreaks.ts. */
export const paragraphs = (text: string): string[] =>
  withParagraphs(text)
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
