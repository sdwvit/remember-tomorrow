import { raceByName } from "../game/engine/races";
import { NEUTRAL_OWNER } from "../game/engine/nativeWords";

// The name of an owner as the game keeps it (the Russian scenario name of a race, "Neutral" for nobody, or a demo name) in the UI language.
// `t` is useT(): race names are ui.* entries of json/lang/uk.json keyed by the English plural ("Sharatars"), the neutral owner is "Neutral".
export const raceLabel = (t: (s: string) => string, owner: string): string => {
  const race = raceByName(owner);
  if (race) {
    return t(race.name);
  }
  return owner === NEUTRAL_OWNER ? t("Neutral") : t(owner);
};
