// The diplomacy screen's adapter over the engine's view (engine/diplomacy.ts, snapshot.diplomacy): per-empire display data and the words the screen shows.
import { parseUkTable } from "./tech";
import { withParagraphs } from "./raceBreaks";
import type { RelationBand, RelationStatus } from "../engine/diplomacy";

import { raceByNativeName } from "../engine/races";
import { assetUrl } from "../lib/assetUrl";
export const empireOf = raceByNativeName; // native slot order: engine/races.ts

// English UI keys (translated through the D table)
export const BAND_LABEL: Record<RelationBand, string> = {
  war: "War",
  hostile: "Hostile",
  neutral: "Neutral",
  friendly: "Friendly",
  allied: "Allied",
};
export const STATUS_LABEL: Record<RelationStatus, string> = {
  war: "War",
  neutral: "Neutral",
  allied: "Allied",
};

// The native race descriptions: game/lang/{en,uk}.tsv rows "NAME \n text" (the \n is two characters), one per empire.
const HEADING: Record<string, string> = {
  Шаратары: "ШАРАТАРЫ",
  Эрианцы: "ЭРИАНЦЫ",
  Дрилы: "ДРИЛЫ",
  Гавакены: "ГАВАКЕНЫ",
  Логане: "ЛОГАНЕ (ОГРЫЗКИ)",
  Магеланцы: "МАГЕЛАНЦЫ",
  Чуловеки: "ЛЮДИ",
  Вагалары: "ВАГАЛАРЫ",
  Урганы: "УРГАНЫ",
};
export type RaceTexts = { en: Map<string, string>; uk: Map<string, string> };
let texts: Promise<RaceTexts> | undefined;
/** The en and uk tables from the dev server; a failure is not cached. */
export const loadRaceTexts = (): Promise<RaceTexts> => {
  texts ??= Promise.all([
    fetch(assetUrl("/api/lang/en")).then((r) => r.text()),
    fetch(assetUrl("/api/lang/uk")).then((r) => r.text()),
  ])
    .then(([en, uk]) => ({ en: parseUkTable(en), uk: parseUkTable(uk) }))
    .catch((err) => {
      texts = undefined;
      throw err;
    });
  return texts;
};
/** The description of one empire (scenario name) in a language, without its heading line; "" when the game has none. */
export const raceDescription = (
  tx: RaceTexts,
  ru: string,
  lang: "en" | "uk",
): string => {
  const head = HEADING[ru];
  if (!head) return "";
  const key = [...tx.en.keys()].find(
    (k) => k.startsWith(head) && /^\s*\\n/.test(k.slice(head.length)),
  );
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
