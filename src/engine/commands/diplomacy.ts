import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import { accepted, fail } from "./result";

export function diplomacyCommand(
  ctx: EngineCtx,
  cmd: Extract<
    Command,
    {
      type:
        "meetRace" | "proposeAlliance" | "breakAgreement" | "stopJointResearch";
    }
  >,
): CommandResult {
  const { diplomacy } = ctx;
  const e = diplomacy.index(cmd.race);
  if (e < 0) return fail(ctx, "unknown-entity", `race ${String(cmd.race)}`);
  const err =
    cmd.type === "meetRace"
      ? diplomacy.meet(e)
      : cmd.type === "proposeAlliance"
        ? diplomacy.proposeAlliance(e)
        : cmd.type === "breakAgreement"
          ? diplomacy.breakAgreement(e)
          : diplomacy.stopJointResearch(e);
  if (err) return fail(ctx, "refused", err);
  const result = accepted(ctx, cmd, "diplomacy");
  ctx.refreshTotal(); // an alliance changes the shared scientists
  return result;
}
