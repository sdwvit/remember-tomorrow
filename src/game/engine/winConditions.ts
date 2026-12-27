import type { EngineCtx } from "./context";

// The native elimination/conquest check runs before Gate completions in empire order.
export function recordVictory(ctx: EngineCtx, winner: number, condition: WinCondition) {
  if (ctx.gameOver !== null) {
    return;
  }
  ctx.galaxy.victory = { winner, condition };
  ctx.gameOver = winner === ctx.galaxy.player ? "victory" : "failure";
}

export type WinCondition = "conquest" | "technology";
export type Victory = { winner: number; condition: WinCondition };
export const WIN_CONDITIONS: readonly WinCondition[] = ["conquest", "technology"];
export const conditionLabels = { conquest: "Conquest", technology: "Technology victory" };
/** New scenarios enable every registered rule. */
export const DEFAULT_WIN_CONDITIONS = WIN_CONDITIONS;

/** A win condition list without duplicates, or the first problem. An empty list is allowed (the game cannot be won). */
export const validateWinConditions = (
  list: readonly string[],
): { ok: true; conditions: WinCondition[] } | { ok: false; error: string } => {
  const bad = list.find((w) => !(WIN_CONDITIONS as readonly string[]).includes(w));
  return bad === undefined
    ? { ok: true, conditions: [...new Set(list as readonly WinCondition[])] }
    : { ok: false, error: `unknown win condition ${bad}` };
};
