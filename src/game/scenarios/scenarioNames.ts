// Names of a .scn.json scenario. A star name and the scenario title are { en, uk }; the engine keeps the English text, Ukrainian is looked up by the UI (i18n/i18n.ts tr()).

/** A translated text, or a plain string (tunnel ends name a star by its en text). */
export type I18nText = string | { en: string; uk?: string };

const CUSTOM = new Map<string, { uk?: string }>();
export const customNameUk = (en: string): string | undefined => CUSTOM.get(en)?.uk;

/** A star name as the engine keeps it: { en, uk } -> en (uk remembered for display); a plain string (tunnel ends) as it is. */
export const nameWord = (n: I18nText): string => {
  if (typeof n === "string") {
    return n;
  }
  if (n.uk) {
    CUSTOM.set(n.en, { uk: n.uk });
  }
  return n.en;
};
export const textIn = (n: I18nText, lang: "en" | "uk"): string => (typeof n === "string" ? n : (n[lang] ?? n.en));
