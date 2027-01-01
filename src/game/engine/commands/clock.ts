import { checkRelics } from "../relics";
import { checkScoreVictory } from "../winConditions";
import { recordTechnology } from "../technologyHistory";
import { recordEmpires } from "../empireHistory";
import { advanceGate } from "../tomorrowGate";
import { raceOfScript } from "../views/dialogView";
import { trackTreaties } from "../mergerHistory";
import { aiMergers } from "../mergers";
import type { Command, CommandResult, Effect } from "../types";
import type { EngineCtx } from "../context";
import type { StepCtx } from "../ai/step";
import { monthlyResearch, researchRunsAt, researchSpeed, TECH_TREE } from "../research";
import { setScientists } from "../ai/science";
import { SPEED_FRAMES } from "../types";
import { EMPIRE_COUNT } from "../races";
import { accepted, fail } from "./result";
import { announceResearch } from "../research";
import { takePauseEvent } from "../ai/messages";
import type { LogEvent } from "../ai/model";

type Advance = Extract<Command, { type: "advanceTick" | "advanceStep" }>;

/** advanceStep = one native step (g_004a0e50); advanceTick = the steps up to the next tick % 10 == 0 (10 from a month start). */
const stepsToRun = (ctx: EngineCtx, cmd: Advance): number => (cmd.type === "advanceStep" ? 1 : 10 - (ctx.tick % 10));

/** 0048bf50: research_grow + notify_technology_unlocked, run every RESEARCH_RUN_TICKS ticks, fewer at a research speed below 1. Returns the techs that opened. */
const runResearch = (ctx: EngineCtx, speed: number): string[] => {
  const { tables, econ, research } = ctx;
  if (!researchRunsAt(ctx.tick, speed) || !tables || !econ || !research) {
    return [];
  }
  ctx.refreshTotal();
  const previous = ctx.galaxy.temporal?.[ctx.galaxy.player]?.points ?? 0;
  const opened = monthlyResearch(research, TECH_TREE);
  for (const id of opened) {
    recordTechnology(ctx.galaxy, ctx.galaxy.player, id);
    announceResearch(ctx.galaxy, id);
  }
  if (ctx.galaxy.temporal && !ctx.gameOver) {
    advanceGate(ctx, previous);
  }
  return opened;
};

/** The monthly economy tick rewrote the scientists of every empire (DAT_005e1340); the AI empires research with them. */
const shareScientistsWithAi = (ctx: EngineCtx): void => {
  if (ctx.tables && ctx.aiGalaxy) {
    setScientists(
      ctx.aiGalaxy.science,
      ctx.tables.prov.map((p) => p.total),
    );
  }
};

/** Whether the run has to stop after this step: an event with its pause setting on was posted, a script opened a conversation (the clock waits for the answer),
 * or a battle waits for the player (native blocks in the battle screen). */
const stopsClock = (ctx: EngineCtx): boolean =>
  !!ctx.galaxy.messages.pauseEvent || !!ctx.aiScript?.pendingDialog?.() || !!ctx.battle.pending;

export function advance(ctx: EngineCtx, cmd: Advance): CommandResult {
  const { tables, econ } = ctx;
  let economyRan = false;
  ctx.galaxy.messages.pauseEvent = null; // only events of this run can stop it
  ctx.galaxy.messages.pausedBy = null;
  const unlocked: string[] = [];
  const speed = researchSpeed(ctx.galaxy.stars.length);
  for (let i = 0, n = stepsToRun(ctx, cmd); i < n; i++) {
    ctx.tick++;
    ctx.galaxy.messages.tick = ctx.tick; // the journal stamps events with it
    const c: StepCtx = { tick: ctx.tick, phase: ctx.tick % 10, rng: ctx.rng, researchSpeed: speed };
    if (tables && econ) {
      ctx.steps.run(c);
    }
    if (c.phase === 0) {
      economyRan = true;
    }
    unlocked.push(...runResearch(ctx, speed));
    for (const p of ctx.galaxy.planets) {
      if (p.integration && (p.integration.owner !== p.owner || ctx.tick >= p.integration.until)) {
        delete p.integration;
      }
    }
    trackTreaties(ctx.galaxy, ctx.tick);
    aiMergers(ctx);
    checkRelics(ctx);
    if (ctx.aiGalaxy) {
      checkScoreVictory(ctx);
      recordEmpires(ctx);
    }
    if (ctx.gameOver || stopsClock(ctx)) {
      break;
    }
  }
  if (economyRan) {
    shareScientistsWithAi(ctx);
  }
  const paused = takePauseEvent(ctx.galaxy);
  if (paused) {
    ctx.paused = true;
    ctx.galaxy.messages.pausedBy = paused.id;
  }
  ctx.commit(cmd);
  ctx.revision++;
  return {
    ok: true,
    revision: ctx.revision,
    effects: advanceEffects(ctx, economyRan, paused, unlocked),
  };
}

const advanceEffects = (ctx: EngineCtx, economyRan: boolean, paused: LogEvent | null, unlocked: string[]): Effect[] => {
  if (!ctx.tables || !ctx.econ) {
    return [{ type: "economyTick", planetIds: [], date: ctx.dateOf(ctx.tick) }];
  }
  const effects: Effect[] = [];
  if (economyRan) {
    effects.push({
      type: "economyTick",
      planetIds: ctx.nativePlanets.map((p) => p.planetId),
      date: ctx.dateOf(ctx.tick),
      ...(ctx.bonusPlanet !== undefined ? { bonusPlanet: ctx.bonusPlanet } : {}),
    });
  }
  ctx.bonusPlanet = undefined;
  if (paused) {
    effects.push({
      type: "message",
      text: `paused by journal event ${paused.id} (kind ${paused.kind}): ${paused.text}`,
    });
  } // the clock is paused (Snapshot.clock.paused); the event is in Snapshot.events
  return [...effects, ...unlocked.map((techId) => ({ type: "techAvailable" as const, techId }))];
};

/** The host sends it every N months (UI setting); the rule also runs once at creation. */
export function checkContacts(ctx: EngineCtx, cmd: Command): CommandResult {
  ctx.meetNeighbours();
  return accepted(ctx, cmd, "contacts");
}

export function setClock(ctx: EngineCtx, cmd: Extract<Command, { type: "setPaused" | "setSpeed" }>): CommandResult {
  if (cmd.type === "setPaused") {
    ctx.paused = cmd.paused;
  } else if (!Number.isInteger(cmd.step) || cmd.step < 0 || cmd.step >= SPEED_FRAMES.length) {
    return fail(ctx, "invalid-command", "speed step must be 0..7");
  } else {
    ctx.speed = cmd.step;
  }
  return accepted(ctx, cmd, "clock");
}

/** The answer to the conversation a script opened. */
export function answerDialog(ctx: EngineCtx, cmd: Extract<Command, { type: "answerDialog" }>): CommandResult {
  const open = ctx.aiScript?.pendingDialog?.();
  if (!open) {
    return fail(ctx, "refused", "no conversation is open");
  }
  if (open.waitForChoice && !open.options.some((o) => o.value === cmd.choice)) {
    return fail(ctx, "invalid-command", "not one of the options");
  }
  const speaker = raceOfScript(open.speaker);
  const selected = open.options.find((o) => o.value === cmd.choice);
  if (
    speaker !== null &&
    selected &&
    ["end_the_allied", "break_the_military", "stop_joint_scientific"].includes(selected.label)
  ) {
    ctx.galaxy.mergers?.[ctx.galaxy.player].broken.add(speaker);
  }
  ctx.aiScript!.answerDialog!(cmd.choice);
  trackTreaties(ctx.galaxy, ctx.tick);
  return accepted(ctx, cmd, "dialog");
}

/** The player asks a race for an audience: the race script's MainConv opens the talk menu as a conversation (answer it with answerDialog). */
export function talkTo(ctx: EngineCtx, cmd: Extract<Command, { type: "talkTo" }>): CommandResult {
  const script = ctx.aiScript;
  if (!script?.talkTo) {
    return fail(ctx, "refused", "no script is running");
  }
  if (script.pendingDialog?.() || ctx.battle.pending) {
    return fail(ctx, "refused", "a conversation or a battle is already open");
  }
  if (!Number.isInteger(cmd.race) || cmd.race < 0 || cmd.race >= EMPIRE_COUNT || cmd.race === ctx.aiGalaxy?.player) {
    return fail(ctx, "invalid-command", "not a race to talk to");
  }
  script.talkTo(cmd.race);
  return accepted(ctx, cmd, "dialog");
}
