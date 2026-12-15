// The words a .scn.json scenario uses, read into the words the engine keeps (engine/nativeWords.ts, engine/races.ts).
// Files carry English keys: race plurals ("Humans"), "Neutral", "Rich"/"Poor"/"Normal"/"Normal2",
// ("Light blue giant"). A star name and the scenario title are { en, uk }. The original Russian words are still accepted and pass through unchanged.
import { NEUTRAL_OWNER, PLANET_TYPE, STAR_COLOUR, STAR_SIZE_WORDS } from "../engine/nativeWords";
import { RACES } from "../engine/races";

/** A translated text, or a plain string (tunnel ends name a star by its en text; old files wrote the Russian name). */
export type I18nText = string | { en: string; uk?: string; ru?: string };

const RACE = new Map(RACES.map((r) => [r.name.toLowerCase(), r.nativeName]));
export const raceWord = (key: string): string => (key.toLowerCase() === "neutral" ? NEUTRAL_OWNER : (RACE.get(key.toLowerCase()) ?? key));

const PLANET: Record<string, string> = { rich: PLANET_TYPE.rich, poor: PLANET_TYPE.poor, normal: PLANET_TYPE.normal };
export const planetWord = (key: string): string => {
  const m = /^([A-Za-z]+)(\d?)$/.exec(key);
  const w = m && PLANET[m[1].toLowerCase()];
  return w ? w + m[2] : key;
};

const COLOUR: Record<string, string> = {
  yellow: STAR_COLOUR.yellow,
  blue: STAR_COLOUR.blue,
  "light blue": STAR_COLOUR.lightBlue,
  green: STAR_COLOUR.green,
  violet: STAR_COLOUR.violet,
  white: STAR_COLOUR.white,
  orange: STAR_COLOUR.orange,
  red: STAR_COLOUR.red,
};
const SIZE: Record<string, string> = { dwarf: STAR_SIZE_WORDS[0], giant: STAR_SIZE_WORDS[1], supergiant: STAR_SIZE_WORDS[2] };
export const starTypeWord = (key: string): string => {
  const m = /^(.+) (dwarf|giant|supergiant)$/i.exec(key);
  const c = m && COLOUR[m[1].toLowerCase()];
  return c ? `${c} ${SIZE[m[2].toLowerCase()]}` : key;
};

// Star names: the engine keeps the English text; Ukrainian is looked up here by the UI (lib/i18n.ts tr()).
const CUSTOM = new Map<string, { uk?: string }>();
export const customNameUk = (en: string): string | undefined => CUSTOM.get(en)?.uk;

/** A star name as the engine keeps it: { en, uk } -> en (uk remembered for display); a plain string (tunnel ends, old files) as it is. */
export const nameWord = (n: I18nText): string => {
  if (typeof n === "string") {
    return n;
  }
  if (n.uk) {
    CUSTOM.set(n.en, { uk: n.uk });
  }
  return n.en;
};
export const textIn = (n: I18nText, lang: "en" | "uk" | "ru"): string => (typeof n === "string" ? n : (n[lang] ?? n.en));
