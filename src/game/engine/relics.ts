import { NO_EMPIRE, type Galaxy, type Star } from "./ai/model";
import type { EngineCtx } from "./context";
import { RACES } from "./races";
import { recordVictory } from "./winConditions";

export const HOLD_TICKS = 100 * 120;

export function placeRelics(g: Galaxy, reveal = false) {
  const occupied = g.stars.filter((s) => s.slots.some((p) => p.owner !== NO_EMPIRE));
  const candidates = g.planets.filter((p) => p.owner === NO_EMPIRE && !occupied.includes(p.star));
  const count = Math.min(9, 3 + 2 * Math.floor(g.stars.length / 50));
  const anchors = [...occupied];
  const separation = (s: Star) => Math.min(...anchors.map((a) => Math.hypot(a.x - s.x, a.y - s.y, a.z - s.z)));
  // Farthest first, breaking ties by native planet order without consuming scenario RNG.
  const planets = [];
  while (planets.length < count) {
    const available = candidates.filter((p) => !anchors.includes(p.star));
    if (!available.length) {
      break;
    }
    const best = available.reduce((a, b) => (separation(a.star) >= separation(b.star) ? a : b));
    planets.push(best);
    best.relic = true;
    anchors.push(best.star);
    if (reveal) {
      for (const race of RACES) {
        best.star.knownBy.add(race.slot);
      }
    }
  }
  if (planets.length) {
    g.relics = { planets, held: 0 };
  }
}

export function checkRelics(ctx: EngineCtx) {
  const state = ctx.galaxy.relics;
  if (!state || ctx.gameOver) {
    return;
  }
  const owner = state.planets[0].owner;
  if (owner === NO_EMPIRE || !state.planets.every((p) => p.owner === owner)) {
    state.held = 0;
    delete state.holder;
    return;
  }
  if (state.holder !== owner) {
    state.holder = owner;
    state.held = 0;
  }
  if (++state.held >= HOLD_TICKS) {
    recordVictory(ctx, owner, "relics");
  }
}

export function relicStatus(g: Galaxy) {
  const state = g.relics;
  if (!state) {
    return;
  }
  return {
    years: Math.ceil((HOLD_TICKS - state.held) / 120),
    planets: state.planets.map((p) => ({
      starId: p.star.id,
      name: p.star.name,
      slot: p.star.planets.findIndex((q) => q.id === p.planetId),
      owner: RACES[p.owner]?.name,
    })),
  };
}
