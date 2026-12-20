// The AI driver, run once per game step (native 0049ffa0), and the AI state reset of a new game / load (native 004a01d0).
// Every empire that still has a presence at some star takes its turn (the player's idle colony ships are ordered, every other empire runs its full turn);
// an empire without any presence is dead: its fleets are removed and the race is killed.
import type { AiCtx } from "./aictx";
import { removeFleet } from "./fleetops";
import { type Empire, type Galaxy, NO_EMPIRE } from "./model";
import { orderPlayerColonyFleets } from "./playercolony";
import { orderPlayerScoutFleets } from "./playerscout";
import { orderPlayerTroopFleets } from "./playertroops";
import { freeStarList } from "./starlists";
import { groupAttack } from "./strength";
import { EMPIRE_COUNT } from "../races";

/** What the driver needs from the rest of the game. */
export type DriverSteps = {
  /** native 0049f590: the full turn of one AI empire. */
  empireTurn(ctx: AiCtx, empire: Empire): void;
  /** native 00434930: the empire lost its last presence (message, diplomacy and player-slot cleanup). */
  killRace(empire: Empire): void;
};

export type DriverResult = {
  /** The player lost every star presence: the game is over (native DAT_005b44ea). */
  playerEliminated: boolean;
  /** Exactly one empire still has a presence (native DAT_005b44eb). */
  lastEmpireStanding: boolean;
};

/** Total attack strength of the fleets of every empire (native DAT_005a2d48[e], used by the planners). */
function sumFleetStrengths(g: Galaxy): void {
  for (const ai of g.ai) {
    ai.strength = 0;
  }
  for (const fleet of g.fleets) {
    if (fleet.owner === NO_EMPIRE) {
      continue;
    }
    for (const group of fleet.groups) {
      g.ai[fleet.owner].strength += groupAttack(group);
    }
  }
}

/** Frees the sorted / value lists and the distance cache the turns of the last empire left behind (native 00494380 on each). */
function releaseStarLists(g: Galaxy): void {
  freeStarList(g, g.starList);
  freeStarList(g, g.valueList);
  for (const cached of g.distCache) {
    freeStarList(g, cached);
  }
  g.starList = null;
  g.valueList = null;
  g.distCache = [];
}

const hasPresence = (g: Galaxy, empire: Empire): boolean => g.stars.some((star) => star.presence.has(empire));

/** native 0049ffa0 */
export function runAiDriver(ctx: AiCtx, steps: DriverSteps): DriverResult {
  const { g } = ctx;
  let alive = 0;
  sumFleetStrengths(g);
  releaseStarLists(g);
  for (let empire = 0; empire < EMPIRE_COUNT; empire++) {
    if (hasPresence(g, empire)) {
      alive++;
      if (empire === g.player) {
        orderPlayerColonyFleets(ctx);
        orderPlayerScoutFleets(ctx);
        orderPlayerTroopFleets(ctx);
      } else {
        steps.empireTurn(ctx, empire);
      }
      releaseStarLists(g);
      continue;
    }
    for (const fleet of g.fleets) {
      if (fleet.owner === empire) {
        removeFleet(g, fleet);
      }
    }
    steps.killRace(empire);
    if (empire === g.player) {
      return { playerEliminated: true, lastEmpireStanding: false };
    }
  }
  return { playerEliminated: false, lastEmpireStanding: alive === 1 };
}

/** Empties the plans, invasion records and intel of every empire and restarts the plan serial numbers: the initial AI state of a new game or a load. native 004a01d0 */
export function resetAiState(g: Galaxy): void {
  for (const ai of g.ai) {
    ai.plans = { q0: [], q1: [], q2: [], q3: [] };
    ai.invasions = [];
    ai.intel = 0;
  }
  g.serial = 0;
}
