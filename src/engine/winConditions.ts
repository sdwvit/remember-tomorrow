// The ways a game can be won, chosen before a new game (custom difficulty). Native has one end check (00491720): the player wins when no other empire is left, and loses when the player's empire dies.
// More conditions (score based, per-empire points) are planned as a separate feature; they join this set later. Several can be on at once: the game is won when any of them is met. Failure stays the native rule.
export type WinCondition = "conquest"; // conquest = the native rule: last empire standing

export const WIN_CONDITIONS: readonly WinCondition[] = ["conquest"];
/** Default of a game: the native rule only. */
export const DEFAULT_WIN_CONDITIONS: readonly WinCondition[] = ["conquest"];

/** A win condition list without duplicates, or the first problem. An empty list is allowed (the game cannot be won). */
export const validateWinConditions = (
  list: readonly string[],
): { ok: true; conditions: WinCondition[] } | { ok: false; error: string } => {
  const bad = list.find(
    (w) => !(WIN_CONDITIONS as readonly string[]).includes(w),
  );
  return bad === undefined
    ? { ok: true, conditions: [...new Set(list as readonly WinCondition[])] }
    : { ok: false, error: `unknown win condition ${bad}` };
};
