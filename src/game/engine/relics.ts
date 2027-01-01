import { NO_EMPIRE, type Galaxy, type Star } from "./ai/model";
import type { EngineCtx } from "./context";
import { MsvcRng } from "./rng";
import { RACES } from "./races";
import { recordVictory } from "./winConditions";

export const HOLD_TICKS = 100 * 120;

export function placeRelics(g: Galaxy, seed: number, reveal = false) {
  const occupied = g.stars.filter((s) => s.slots.some((p) => p.owner !== NO_EMPIRE));
  const candidates = g.planets.filter((p) => p.owner === NO_EMPIRE && !occupied.includes(p.star));
  const count = Math.min(9, 3 + 2 * Math.floor(g.stars.length / 50));
  const anchors = [...occupied];
  // Keep layout draws independent of the simulation and scenario generation.
  const rng = new MsvcRng(seed ^ 0x52454c49);
  const systems = [...new Set(candidates.map((p) => p.star))];
  const planets = [];
  while (planets.length < count && systems.length) {
    // Weight systems by distance to the closest starting colony or previous relic.
    // Each system gets one draw regardless of how many planets it has.
    const weights = systems.map((s) =>
      anchors.length ? Math.max(1, Math.min(...anchors.map((a) => Math.hypot(a.x - s.x, a.y - s.y, a.z - s.z)))) : 1,
    );
    let roll = (rng.rand() / 32768) * weights.reduce((sum, weight) => sum + weight, 0);
    let index = 0;
    while (index < weights.length - 1 && roll >= weights[index]) {
      roll -= weights[index++];
    }
    const [star] = systems.splice(index, 1);
    const eligible = candidates.filter((p) => p.star === star);
    const planet = eligible[rng.rand() % eligible.length];
    planets.push(planet);
    planet.relic = true;
    anchors.push(planet.star);
    if (reveal) {
      for (const race of RACES) {
        planet.star.knownBy.add(race.slot);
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
