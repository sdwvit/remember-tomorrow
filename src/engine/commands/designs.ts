import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import { addPlayerDesign } from "../ai/playerdesign";
import { accepted, fail } from "./result";

export function saveDesign(ctx: EngineCtx, cmd: Extract<Command, { type: "saveDesign" }>): CommandResult {
  if (!ctx.aiGalaxy) {
    return fail(ctx, "no-economy", "no AI galaxy for this scenario");
  }
  if (cmd.ifMissing && ctx.aiGalaxy.playerDesigns?.some((d) => d.name === cmd.draft.name.trim())) {
    return accepted(ctx, cmd, "design"); // the game's own design of that name stays as it is
  }
  const done = addPlayerDesign(ctx.aiGalaxy, cmd.draft);
  if (!done.ok) {
    return fail(ctx, "refused", done.message);
  }
  return accepted(ctx, cmd, "design");
}

export function deleteDesign(ctx: EngineCtx, cmd: Extract<Command, { type: "deleteDesign" }>): CommandResult {
  const list = ctx.aiGalaxy?.playerDesigns ?? [];
  const at = list.findIndex((d) => d.name === cmd.name);
  if (at < 0) {
    return fail(ctx, "unknown-entity", `design ${cmd.name}`);
  }
  list.splice(at, 1);
  return accepted(ctx, cmd, "design");
}
