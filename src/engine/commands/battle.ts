import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import { startNextBattle } from "../battle/pending";
import { accepted, fail } from "./result";

/** The player's finished battle: the losses go to the star's fleets. The result is part of the command so that a replayed log reaches the same state. */
export function battleResult(ctx: EngineCtx, cmd: Extract<Command, { type: "battleResult" }>): CommandResult {
  const pending = ctx.battle.pending;
  if (!pending) {
    return fail(ctx, "refused", "no battle is waiting");
  }
  pending.resolve(cmd.result);
  startNextBattle(ctx.battle);
  return accepted(ctx, cmd, `battle at ${pending.place}: ${cmd.result.outcome}`);
}
