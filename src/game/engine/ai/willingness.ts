import { logMessage, MESSAGE_KIND } from "./messages";
import type { Galaxy } from "./model";
import { GATE_COST } from "../research";
import { RACES } from "../races";
import { relationValue } from "./relations";
import type { ScriptHost } from "./script";

export function colonyCounts(g: Galaxy) {
  const counts = RACES.map(() => 0);
  for (const p of g.planets) {
    if (p.owner < counts.length) {
      counts[p.owner]++;
    }
  }
  return counts;
}

// A passive rule should only create pressure after expansion, even on asymmetric maps.
function conquestShare(g: Galaxy, target: number, counts: number[]) {
  if (!g.conquestStart || counts[target] <= g.conquestStart[target]) {
    return 0;
  }
  const total = counts.reduce((a, b) => a + b, 0);
  const share = counts[target] / Math.max(total, 1);
  return share >= 0.75 ? share : 0;
}

export function trackConquest(g: Galaxy) {
  if (!g.conquestStart) {
    return;
  }
  const counts = colonyCounts(g);
  const leader = RACES.find(({ slot }) => conquestShare(g, slot, counts) > 0);
  if (leader?.slot === g.conquestLeader) {
    return;
  }
  delete g.attackScores;
  for (const ai of g.ai) {
    ai.due = true;
  }
  if (leader) {
    logMessage(
      g,
      MESSAGE_KIND.planetCaptured,
      null,
      `${leader.name} now control at least 75% of settled planets and are close to conquest.`,
    );
  } else if (g.conquestLeader !== undefined) {
    logMessage(g, MESSAGE_KIND.planetCaptured, null, `${RACES[g.conquestLeader].name} have lost their conquest lead.`);
  }
  g.conquestLeader = leader?.slot;
}

export type AttackScore = ReturnType<typeof willingness>;
export function willingness(
  g: Galaxy,
  e: number,
  target: number,
  relation: number,
  distance: number,
  counts: number[],
) {
  const row = g.races[e];
  const own = g.ai[e].strength,
    other = g.ai[target].strength;
  const points = g.temporal?.[target]?.points ?? 0;
  const factors = {
    relations: (5 - relation) * 3,
    treaties: (row.allies.has(target) ? -18 : 0) + (row.scientific.has(target) ? -5 : 0),
    strength: Math.round((15 * (own - other)) / Math.max(1, own + other)),
    distance: -Math.min(20, Math.round(distance / 10)),
    wars: row.enemies.has(target) ? 20 : -Math.min(20, row.enemies.size * 6),
    technology: points > 0 ? 18 + Math.round((62 * points) / GATE_COST) : 0,
    conquest: Math.round(40 * conquestShare(g, target, counts)),
  };
  return { score: Math.max(0, Math.min(100, 45 + Object.values(factors).reduce((a, b) => a + b, 0))), factors };
}

export function assessRivals(g: Galaxy, script: ScriptHost, tick: number, e: number) {
  if (!g.temporal && !g.conquestStart) {
    return;
  }
  const counts = colonyCounts(g);
  const distances = RACES.map(() => Infinity);
  for (let n = g.starList; n; n = n.next) {
    if (n.star.knownBy.has(e)) {
      for (const s of n.star.slots) {
        if (s.owner < distances.length) {
          distances[s.owner] = Math.min(distances[s.owner], n.dist);
        }
      }
    }
  }
  const scores: Record<number, AttackScore> = {};
  for (const { slot: o } of RACES) {
    if (o === e || !g.races[o].present) {
      continue;
    }
    scores[o] = willingness(g, e, o, relationValue(g, script, tick, e, o), distances[o], counts);
  }
  (g.attackScores ??= {})[e] = scores;
  return scores;
}
