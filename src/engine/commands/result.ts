import type { Command, CommandError, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import type { EconPlanet } from "../economy/tickOutput";

/** A rejected command: nothing changed, the revision stays. */
export function fail(
  ctx: EngineCtx,
  code: CommandError["code"],
  message: string,
): CommandResult & { ok: false } {
  return { ok: false, revision: ctx.revision, error: { code, message } };
}

/** A command that changed the state: logs it, bumps the revision and answers with one message effect. */
export function accepted(
  ctx: EngineCtx,
  cmd: Command,
  text: string,
): CommandResult & { ok: true } {
  ctx.commit(cmd);
  ctx.revision++;
  return {
    ok: true,
    revision: ctx.revision,
    effects: [{ type: "message", text }],
  };
}

/** The planet a command acts on, or the rejection: it must exist and belong to the local empire. */
export function localPlanet(
  ctx: EngineCtx,
  planetId: number,
): EconPlanet | (CommandResult & { ok: false }) {
  const planet = ctx.econPlanets[planetId];
  if (!planet) return fail(ctx, "unknown-entity", `planet ${planetId}`);
  if (planet.owner !== ctx.econ!.localEmpire)
    return fail(ctx, "refused", "not the local empire's planet");
  return planet;
}

export const NO_ECONOMY = "no economy state for this scenario";
