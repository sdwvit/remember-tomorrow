import { recordTechnology } from "./technologyHistory";
import { recordVictory } from "./winConditions";
import type { Galaxy, Star } from "./ai/model";
import type { EngineCtx } from "./context";
import { effectiveScientists } from "./ai/science";
import { researchRateOf } from "./ai/tuning";
import { logMessage, MESSAGE_KIND } from "./ai/messages";
import { RACES } from "./races";
import { GATE_COST, TEMPORAL, isApplied, researchEfficiency, researchGain, temporalDiscovery, TECH_TREE } from "./research";

export function resetGate(g: Galaxy, empire: number, star: Star, slot: number) {
  const field = g.temporal?.[empire];
  if (!field) {
    return;
  }
  (g.gateCaptured ??= {})[empire] = g.messages.tick;
  if (!field.points) {
    return;
  }
  // Older saves with accumulated points already announced the discovery.
  if (empire !== g.player) {
    field.discoveryAnnounced = true;
  }
  field.points = 0;
  delete g.attackScores;
  for (const ai of g.ai) {
    ai.due = true;
  }
  logMessage(
    g,
    MESSAGE_KIND.research,
    star,
    `${RACES[empire].name} lost ${star.name}-${slot + 1}. Temporal Engineering knowledge reset to zero.`,
  );
}

// A loaded game may already meet the prerequisites when technology victory is first enabled.
export function revealGate(ctx: EngineCtx) {
  const g = ctx.galaxy;
  const fields = g.temporal;
  if (!fields || ctx.gameOver) {
    return;
  }
  const ordinary = TECH_TREE.techs.filter(([id]) => isApplied(id));
  const science = new Map(g.science.techs.map((t) => [t.id, t]));
  for (const { slot: e } of RACES) {
    if (!g.races[e].present || fields[e]) {
      continue;
    }
    const player = e === g.player;
    if (
      !ordinary.length ||
      !ordinary.every(([id]) => (player ? ctx.research?.techs[id]?.open : science.get(id)?.open[e]))
    ) {
      continue;
    }
    const field = { open: true, points: 0, weight: 0, scientists: 0 };
    fields[e] = field;
    recordTechnology(g, e, TEMPORAL);
    if (player && ctx.research) {
      ctx.research.techs[TEMPORAL] = field;
      logMessage(g, MESSAGE_KIND.research, null, temporalDiscovery(RACES[e].name), [TEMPORAL]);
    }
  }
}

// Run after invasions and the native verdict. Slot order breaks simultaneous Gate ties.
export function advanceGate(ctx: EngineCtx, previous: number) {
  const g = ctx.galaxy;
  const fields = g.temporal;
  if (!fields || ctx.gameOver) {
    return;
  }
  for (const { slot: e, name } of RACES) {
    if (!g.races[e].present) {
      continue;
    }
    const player = e === g.player;
    const field = fields[e];
    if (!field) {
      continue;
    }
    if (g.gateCaptured?.[e] === ctx.tick) {
      field.points = 0;
      continue;
    }
    const before = player ? previous : field.points;
    if (!player) {
      const total = effectiveScientists(g.science, g, e);
      field.scientists = total;
      field.points += researchGain(total, researchEfficiency(total, researchRateOf(g, e)));
    }
    if (!before && field.points > 0) {
      for (const ai of g.ai) {
        ai.due = true;
      }
      if (!player && !field.discoveryAnnounced) {
        field.discoveryAnnounced = true;
        logMessage(
          g,
          MESSAGE_KIND.research,
          null,
          `${name} discovered Temporal Engineering and began research.\nDon't let them finish it or you lose!`,
        );
      }
    }
    for (let percent = 5; percent < 100; percent += 5) {
      const threshold = (GATE_COST * percent) / 100;
      if (before < threshold && field.points >= threshold) {
        logMessage(
          g,
          MESSAGE_KIND.research,
          null,
          percent === 95
            ? `${name} reached 95%! Tomorrow Gate nearly complete!`
            : `${name} reached ${percent}% in Temporal Engineering.`,
        );
      }
    }
    if (field.points >= GATE_COST) {
      field.points = GATE_COST;
      recordVictory(ctx, e, "technology");
      return;
    }
  }
  // Newly eligible empires can start funding on the next run.
  revealGate(ctx);
}
