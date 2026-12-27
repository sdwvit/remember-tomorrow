import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import {
  TEMPORAL,
  applyBars,
  dragBar,
  dragWeights,
  DEFAULT_WEIGHT,
  isApplied,
  neededSciences,
  TECH_TREE,
} from "../research";
import { fail } from "./result";

type ResearchCommand = Extract<
  Command,
  {
    type: "setScientistShare" | "setTechWeight" | "setTechShare" | "setTechLock" | "setDisciplineShare" | "resetQuotas";
  }
>;

/** The four discipline bars (share * 10000) of a research state. */
export const barsOf = (r: NonNullable<EngineCtx["research"]>): number[] =>
  r.disciplineShares!.map((x) => Math.round(x * 10000));

/**
 * Command-log coalescing: a slider drag dispatches many setDisciplineShare / setScientistShare in a row. A command that directly
 * follows one of the same kind (and bar index) replaces it in the log. dragBar depends on the previous bars, so the run remembers
 * the bars from before its first command; a coalescing command starts from them again, which makes the live state equal to
 * replaying the one logged command. Any other committed command ends the run (ctx.commit).
 */
export function researchCommand(ctx: EngineCtx, cmd: ResearchCommand): CommandResult {
  const { research, committed } = ctx;
  if (!research) {
    return fail(ctx, "no-economy", "no research state for this scenario");
  }
  ctx.refreshTotal();
  const bad = (m: string) => fail(ctx, "invalid-command", m);
  let key = "";
  if (cmd.type === "setScientistShare") {
    key = "s";
  } else if (cmd.type === "setDisciplineShare") {
    key = "d" + String(cmd.index);
  } else if (cmd.type === "setTechShare") {
    key = "t" + cmd.techId;
  }
  const merge = key !== "" && ctx.run?.key === key && committed.length > 0;
  const appliedIds = Object.keys(research.techs).filter(isApplied);
  const needed = TECH_TREE.techs.length ? neededSciences(research, TECH_TREE) : undefined;
  const eligible = (id: string) => research.techs[id].open && (!needed || needed.has(id));
  let runBase; // the bars before the first command of this run
  if (merge) {
    runBase = ctx.run!.base;
  } else if (cmd.type === "setTechShare") {
    runBase = appliedIds.map((id) => research.techs[id].weight);
  } else {
    runBase = barsOf(research);
  }
  if (cmd.type === "setScientistShare") {
    if (!(cmd.share >= 0 && cmd.share <= 1)) {
      return bad("share must be 0..1");
    }
    research.share = cmd.share;
    applyBars(research, barsOf(research), research.scientistsTotal!);
  } else if (cmd.type === "setDisciplineShare") {
    if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index > 3) {
      return bad("discipline index must be 0..3");
    }
    if (!(cmd.share >= 0 && cmd.share <= 1)) {
      return bad("share must be 0..1");
    }
    applyBars(research, dragBar(runBase, cmd.index, cmd.share * 10000, research.locks), research.scientistsTotal!);
  } else if (cmd.type === "setTechShare") {
    const k = appliedIds.indexOf(cmd.techId);
    if (k < 0) {
      return fail(ctx, "unknown-entity", "unknown tech " + cmd.techId);
    }
    if (!(cmd.share >= 0 && cmd.share <= 1)) {
      return bad("share must be 0..1");
    }
    if (!eligible(cmd.techId)) {
      return bad("tech cannot take a research share");
    }
    const w = dragWeights(runBase, appliedIds.map(eligible), k, cmd.share);
    appliedIds.forEach((id, j) => {
      research.techs[id].weight = id === TEMPORAL && k === j && cmd.share === 0 ? 0 : w[j];
    });
  } else if (cmd.type === "setTechWeight") {
    const t = research.techs[cmd.techId];
    if (!t) {
      return fail(ctx, "unknown-entity", "unknown tech " + cmd.techId);
    }
    if (!Number.isInteger(cmd.weight) || cmd.weight < 0 || cmd.weight > 20) {
      return bad("weight must be an integer 0..20");
    }
    if (cmd.weight && isApplied(cmd.techId) && needed && !needed.has(cmd.techId)) {
      return bad("no further research needed");
    }
    t.weight = cmd.weight;
  } else if (cmd.type === "resetQuotas") {
    for (const id of cmd.scope === "core" ? [] : appliedIds) {
      const t = research.techs[id];
      t.weight = eligible(id) ? DEFAULT_WEIGHT : 0;
    }
    if (cmd.scope !== "applied") {
      const start = research.startDisciplineShares ?? [0.25, 0.25, 0.25, 0.25];
      applyBars(
        research,
        start.map((x) => Math.round(x * 10000)),
        research.scientistsTotal!,
      );
    }
  } else {
    if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index > 3) {
      return bad("lock index must be 0..3");
    }
    research.locks[cmd.index] = cmd.locked;
  }
  if (merge) {
    committed[committed.length - 1] = cmd;
  } else {
    ctx.commit(cmd);
    if (key !== "") {
      ctx.run = { key, base: runBase };
    }
  }
  ctx.revision++;
  return {
    ok: true,
    revision: ctx.revision,
    effects: [{ type: "message", text: "research" }],
  };
}
