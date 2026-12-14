import { raceByNativeName } from "../engine/races";

// The name of an owner as the game keeps it (the Russian scenario name of a race, "Ничья" for nobody, or a demo name) in the UI language.
// `t` is useT(): race names are D entries keyed by the English plural ("Sharatars"), the neutral owner is "Neutral".
export const raceLabel = (t: (s: string) => string, owner: string): string => {
  const race = raceByNativeName(owner);
  if (race) return t(race.name);
  return owner === "Ничья" ? t("Neutral") : t(owner);
};
