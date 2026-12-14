import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import {
  buildingAction,
  cancelProject,
  projectChoose,
} from "../economy/projects";
import {
  RESOURCE_COUNT,
  spaceportDestinations,
  transferStock,
} from "../economy/planetList";
import { tickPlanetOutput } from "../economy/tickOutput";
import { accepted, fail, localPlanet, NO_ECONOMY } from "./result";

export function projectChooseCommand(
  ctx: EngineCtx,
  cmd: Extract<Command, { type: "projectChoose" }>,
): CommandResult {
  if (!ctx.econ || !ctx.plannerData || !ctx.aiGalaxy)
    return fail(ctx, "no-economy", NO_ECONOMY);
  const planet = localPlanet(ctx, cmd.planetId);
  if ("ok" in planet) return planet;
  const done = projectChoose(
    ctx.aiGalaxy,
    planet,
    ctx.plannerData,
    cmd.item,
    cmd.choice,
    cmd.count,
  );
  return done.ok
    ? accepted(ctx, cmd, "project")
    : fail(ctx, "refused", done.message);
}

export function cancelProjectCommand(
  ctx: EngineCtx,
  cmd: Extract<Command, { type: "cancelProject" }>,
): CommandResult {
  if (!ctx.econ || !ctx.plannerData) return fail(ctx, "no-economy", NO_ECONOMY);
  const planet = localPlanet(ctx, cmd.planetId);
  if ("ok" in planet) return planet;
  const done = cancelProject(planet, ctx.plannerData, cmd.index);
  return done.ok
    ? accepted(ctx, cmd, "queue")
    : fail(ctx, "refused", done.message);
}

export function buildingActionCommand(
  ctx: EngineCtx,
  cmd: Extract<Command, { type: "buildingAction" }>,
): CommandResult {
  if (!ctx.econ || !ctx.plannerData) return fail(ctx, "no-economy", NO_ECONOMY);
  const planet = localPlanet(ctx, cmd.planetId);
  if ("ok" in planet) return planet;
  const done = buildingAction(planet, ctx.plannerData, cmd.kind, cmd.action);
  return done.ok
    ? accepted(ctx, cmd, "building")
    : fail(ctx, "refused", done.message);
}

/** КОСМОПОРТ (native 0042b740): both planets must be the local empire's and the destination must have a spaceport. */
export function spaceportTransfer(
  ctx: EngineCtx,
  cmd: Extract<Command, { type: "spaceportTransfer" }>,
): CommandResult {
  if (!ctx.econ) return fail(ctx, "no-economy", NO_ECONOMY);
  const from = ctx.econPlanets[cmd.fromPlanetId];
  const to = ctx.econPlanets[cmd.toPlanetId];
  if (!from || !to)
    return fail(
      ctx,
      "unknown-entity",
      `planet ${cmd.fromPlanetId} / ${cmd.toPlanetId}`,
    );
  const resource =
    Number.isInteger(cmd.resource) &&
    cmd.resource >= 0 &&
    cmd.resource < RESOURCE_COUNT;
  const local = ctx.econ.localEmpire;
  const offered =
    resource &&
    from !== to &&
    from.owner === local &&
    to.owner === local &&
    spaceportDestinations([{ planet: to }]).length > 0;
  if (!offered)
    return fail(ctx, "refused", "the spaceport does not offer this transfer");
  if (!transferStock(from, to, cmd.resource, cmd.amount))
    return fail(ctx, "refused", "nothing to send");
  return accepted(ctx, cmd, "spaceport");
}

/** Test command: one planet's monthly output step, answers with the values the native probe prints. */
export function tickOutput(
  ctx: EngineCtx,
  cmd: Extract<Command, { type: "tickOutput" }>,
): CommandResult {
  if (!ctx.tables || !ctx.econ) return fail(ctx, "no-economy", NO_ECONOMY);
  const p = ctx.econPlanets[cmd.planetId];
  if (!p) return fail(ctx, "unknown-entity", `planet ${cmd.planetId}`);
  tickPlanetOutput(ctx.tables, [p], ctx.econ.localEmpire);
  ctx.commit(cmd);
  ctx.revision++;
  const values: Record<string, number> = {
    empire: p.empire,
    food: p.food,
    f4c: p.reserve,
    f50: p.freeStock,
    f54: p.production,
    f5c: p.population,
    f60: p.research,
    deficit: p.deficit,
  };
  return {
    ok: true,
    revision: ctx.revision,
    effects: [{ type: "planetOutput", planetId: cmd.planetId, values }],
  };
}
