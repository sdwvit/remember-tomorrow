import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import { addPlayerDesign, STOCK_DRAFTS, stockForPlayer } from "../ai/playerdesign";
import { accepted, fail } from "./result";

export function saveDesign(ctx: EngineCtx, cmd: Extract<Command, { type: "saveDesign" }>): CommandResult {
  if (!ctx.aiGalaxy) {
    return fail(ctx, "no-economy", "no AI galaxy for this scenario");
  }
  const key = `${cmd.draft.bodyId}/${cmd.draft.name.trim()}`;
  if (
    cmd.ifMissing &&
    (ctx.aiGalaxy.playerDesigns?.some((d) => d.name === cmd.draft.name.trim()) || ctx.aiGalaxy.hiddenStockDesigns?.includes(key))
  ) {
    return accepted(ctx, cmd, "design"); // the game's own design of that name stays as it is, a stock design deleted in the game stays deleted
  }
  const done = addPlayerDesign(ctx.aiGalaxy, cmd.draft);
  if (!done.ok) {
    return fail(ctx, "refused", done.message);
  }
  const g = ctx.aiGalaxy;
  g.hiddenStockDesigns = g.hiddenStockDesigns?.filter((k) => k !== key); // a saved design of a deleted stock one's name and hull lists it again
  return accepted(ctx, cmd, "design");
}

export function deleteDesign(ctx: EngineCtx, cmd: Extract<Command, { type: "deleteDesign" }>): CommandResult {
  const list = ctx.aiGalaxy?.playerDesigns ?? [];
  const at = list.findIndex((d) => d.name === cmd.name);
  const stock =
    ctx.aiGalaxy && cmd.bodyId !== undefined && stockForPlayer(STOCK_DRAFTS, ctx.aiGalaxy.player).some((d) => d.name === cmd.name && d.bodyId === cmd.bodyId);
  if (at < 0 && !stock) {
    return fail(ctx, "unknown-entity", `design ${cmd.name}`);
  }
  if (at >= 0) {
    list.splice(at, 1);
  }
  if (stock) {
    // otherwise the Constructor lists the stock design again in place of the deleted copy
    const hidden = (ctx.aiGalaxy!.hiddenStockDesigns ??= []);
    const key = `${cmd.bodyId}/${cmd.name}`;
    if (!hidden.includes(key)) {
      hidden.push(key);
    }
  }
  return accepted(ctx, cmd, "design");
}
