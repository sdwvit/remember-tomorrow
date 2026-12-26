import { trackTreaties } from "../mergerHistory";
import { merge, mergerView } from "../mergers";
import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import { accepted, fail } from "./result";

export function diplomacyCommand(
  ctx: EngineCtx,
  cmd: Extract<
    Command,
    {
      type: "proposeMerger" | "meetRace" | "proposeAlliance" | "breakAgreement" | "stopJointResearch";
    }
  >,
): CommandResult {
  const { diplomacy } = ctx;
  const e = diplomacy.index(cmd.race);
  if (e < 0) {
    return fail(ctx, "unknown-entity", `race ${String(cmd.race)}`);
  }
  let err;
  if (cmd.type === "proposeMerger") {
    const a = ctx.galaxy.player;
    if (!merge(ctx, a, e, cmd.terms, mergerView(ctx, a, e, diplomacy.shown(e)))) {
      return fail(ctx, "refused", "Merger conditions are not met");
    }
  } else if (cmd.type === "meetRace") {
    err = diplomacy.meet(e);
  } else if (cmd.type === "proposeAlliance") {
    err = diplomacy.proposeAlliance(e);
  } else if (cmd.type === "breakAgreement") {
    err = diplomacy.breakAgreement(e);
  } else {
    err = diplomacy.stopJointResearch(e);
  }
  if (err) {
    return fail(ctx, "refused", err);
  }
  if (cmd.type === "breakAgreement" || cmd.type === "stopJointResearch") {
    ctx.galaxy.mergers?.[ctx.galaxy.player].broken.add(e);
  }
  trackTreaties(ctx.galaxy, ctx.tick);
  const result = accepted(ctx, cmd, "diplomacy");
  ctx.refreshTotal(); // an alliance changes the shared scientists
  return result;
}
