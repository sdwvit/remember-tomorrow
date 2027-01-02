import { empireScores } from "./score";
import type { EngineCtx } from "./context";

// The native elimination/conquest check runs before Gate completions in empire order.
export function recordVictory(ctx: EngineCtx, winner: number, condition: WinCondition) {
  if (ctx.gameOver !== null) {
    return;
  }
  ctx.galaxy.victory = { winner, condition };
  ctx.gameOver = winner === ctx.galaxy.player ? "victory" : "failure";
}

export type WinCondition = "conquest" | "technology" | "scoreTarget" | "scoreDeadline" | "relics";
export type Victory = { winner: number; condition: WinCondition };
export const WIN_CONDITIONS: readonly WinCondition[] = ["conquest", "technology", "scoreTarget", "scoreDeadline", "relics"];
export const conditionLabels = {
  relics: "Relics",
  conquest: "Conquest",
  technology: "Technology victory",
  scoreTarget: "Target score",
  scoreDeadline: "Highest score on date",
};
export const DEFAULT_WIN_CONDITIONS: readonly WinCondition[] = ["conquest", "technology", "relics"];

/** A win condition list without duplicates, or the first problem. An empty list is allowed (the game cannot be won). */
export const validateWinConditions = (
  list: readonly string[],
): { ok: true; conditions: WinCondition[] } | { ok: false; error: string } => {
  const bad = list.find((w) => !(WIN_CONDITIONS as readonly string[]).includes(w));
  return bad === undefined
    ? { ok: true, conditions: [...new Set(list as readonly WinCondition[])] }
    : { ok: false, error: `unknown win condition ${bad}` };
};

export function checkScoreVictory(ctx: EngineCtx) {
  const { winConditions, scoreTarget, scoreDeadline } = ctx.init;
  if (ctx.gameOver || !winConditions) {
    return;
  }
  const deadline = winConditions.includes("scoreDeadline") && ctx.tick >= scoreDeadline!;
  const target = winConditions.includes("scoreTarget") ? scoreTarget : undefined;
  if (!deadline && target === undefined) {
    return;
  }

  const g = ctx.galaxy;
  const scores = empireScores(g);
  const survivors = scores
    .map((_, i) => i)
    .filter((i) => g.races[i].present && g.stars.some((star) => star.presence.has(i)))
    .sort((a, b) => scores[b].total - scores[a].total);
  const [first, second] = survivors;
  // A tied lead keeps both rules live for the next step, including past the deadline.
  if (first === undefined || scores[first].total === scores[second]?.total) {
    return;
  }
  if (target !== undefined && scores[first].total >= target) {
    recordVictory(ctx, first, "scoreTarget");
  } else if (deadline) {
    recordVictory(ctx, first, "scoreDeadline");
  }
}
