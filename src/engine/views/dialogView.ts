// What the player's conversation screen needs of a script conversation (native 0044ef60 + the audience screen 00432c80): who speaks, what the script said, the options.
import { RACES, type RaceCode } from "../races";
import type { DialogRequest } from "../ai/script";

/** A script conversation as the UI shows it. `answerDialog(value)` of the picked option continues the script; a show-only conversation (`waitForChoice` false) is dismissed with any value. */
export type DialogView = DialogRequest & {
  /** The empire that speaks (the race whose script rule opened the conversation), or null when the rule belongs to no race (a global rule). */
  speakerRace: number | null;
  /** Asset code of the speaker (public/videos/<code>.webm is its video portrait), null with `speakerRace`. */
  speakerCode: RaceCode | null;
};

/** The class scope of race r is r + 2 (scopes 0 and 1 are the global classes); anything else is no race. */
export const FIRST_RACE_SCOPE = 2;
export const raceOfScript = (scope: number): number | null =>
  scope >= FIRST_RACE_SCOPE && scope < FIRST_RACE_SCOPE + RACES.length
    ? scope - FIRST_RACE_SCOPE
    : null;

export const dialogView = (
  request: DialogRequest | null | undefined,
): DialogView | null => {
  if (!request) return null;
  const speakerRace = raceOfScript(request.speaker);
  return {
    ...request,
    speakerRace,
    speakerCode: speakerRace === null ? null : RACES[speakerRace].code,
  };
};
