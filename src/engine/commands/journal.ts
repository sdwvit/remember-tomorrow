import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import { clearEvents, markEventsRead, MESSAGE_KINDS, setNotification } from "../ai/messages";
import { accepted, fail } from "./result";

type JournalCommand = Extract<Command, { type: "setNotification" | "markEventsRead" | "clearEvents" }>;

/** The message journal commands: the per-kind notification setting, read marks, clearing. */
export function journalCommand(ctx: EngineCtx, cmd: JournalCommand): CommandResult {
  const g = ctx.galaxy;
  if (cmd.type === "setNotification") {
    if (!(MESSAGE_KINDS as readonly number[]).includes(cmd.kind)) {
      return fail(ctx, "invalid-command", "unknown message kind");
    }
    setNotification(g, cmd.kind, cmd.pause);
  } else if (cmd.type === "markEventsRead") {
    if (cmd.upToId !== undefined && !Number.isInteger(cmd.upToId)) {
      return fail(ctx, "invalid-command", "upToId must be an integer");
    }
    markEventsRead(g, cmd.upToId);
  } else {
    clearEvents(g);
  }
  return accepted(ctx, cmd, "journal");
}
