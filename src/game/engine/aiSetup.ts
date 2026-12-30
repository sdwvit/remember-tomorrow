import { colonyCounts } from "./ai/willingness";
import { queueInteractiveBattle, startDuelBattle, startInteractiveBattle } from "./battle/pending";
import { retreatLinks } from "./ai/orbit";
import type { EngineCtx } from "./context";
import type { TickEconomyOpts } from "./economy/tick";
import { finishShipOrder, takeShipToBuild } from "./economy/shiporders";
import type { Galaxy } from "./ai/model";
import { makeTurnHost } from "./aiHost";
import { unansweredScript, type ScriptHost } from "./ai/script";
import { makeVmScriptHost } from "./ai/vmhost";
import { buildTimeRange } from "./economy/buildtime";
import { wireAi } from "./ai/wiring";
import { newGameScienceModel, openStartingTechs } from "./ai/science";
import { RACES } from "./races";
import { DEFAULT_WIN_CONDITIONS, recordVictory, validateWinConditions } from "./winConditions";
import { BODY_TABLE } from "./ai/bodyTable";
import { applyAiDesigns } from "./ai/racedesigns";
import { inheritDesigns, seedStockDesigns } from "./ai/playerdesign";
import { applyAiTuning, freePaymentOf, skillOf, validateAiTuning } from "./ai/tuning";

/** Builds the AI galaxy and registers the AI in the step table. Returns the economy's ship-finish hook, which needs the AI. */
/** `restored`: the engine's own save is installed (RT-199): the galaxy, the AI state and the script world are already what they were, so nothing is initialised again. */
export function startAi(
  ctx: EngineCtx,
  g: Galaxy,
  restored?: {
    vm: { state: Record<string, unknown>; handles: object[]; gen: import("./ai/vm/rtqgen").RtqGen } | undefined;
    battle?: import("./battle/pending").BattleSetup | null;
    battleQueue?: import("./battle/pending").BattleSetup[];
  },
): TickEconomyOpts["finishShip"] {
  ctx.aiGalaxy = g;
  if (!g.mergedRaces) {
    g.mergedRaces = [];
    // Older saves only retain the transferred groups. Active empires can also gift ships.
    if (restored) {
      const transferredHulls = new Set<number>();
      for (const fleet of g.fleets) {
        if (fleet.owner !== g.player) {
          continue;
        }
        for (const group of fleet.groups) {
          if (group.kind !== 0x6f || group.owner !== g.player || group.design.bodyId === undefined) {
            continue;
          }
          transferredHulls.add(group.design.bodyId);
        }
      }
      const races = new Set<number>();
      for (const id of transferredHulls) {
        const race = BODY_TABLE.find((body) => body?.id === id)?.race;
        if (race !== undefined && race !== g.player && g.races[race]?.present === false) {
          races.add(race);
        }
      }
      for (const race of races) {
        inheritDesigns(g, race);
      }
    }
  }
  g.playerResearch = ctx.research ?? null; // one record of the player's research (a restored save already has it, the same object)
  const { init, diplomacy, plannerData, tables, rng, steps } = ctx;
  let finishShip: TickEconomyOpts["finishShip"];
  if (init.aiSkill !== undefined && !restored) {
    g.aiSkill = init.aiSkill;
  }
  if (init.aiTuning) {
    // custom difficulty: per-race AI knobs (ai/tuning.ts); the economy reads them through the planner data
    const checked = validateAiTuning(init.aiTuning);
    if (!checked.ok) {
      throw new Error(`aiTuning: ${checked.error}`);
    }
    if (!restored) {
      applyAiTuning(g, checked.tuning);
    }
    if (plannerData) {
      plannerData.skillOf = (e) => skillOf(g, e);
      plannerData.freePaymentOf = (e) => freePaymentOf(g, e);
      plannerData.payMultiplierOf = (e) => g.tuning?.[e]?.payMultiplier;
    }
  }
  const wins = validateWinConditions(init.winConditions ?? DEFAULT_WIN_CONDITIONS);
  if (!wins.ok) {
    throw new Error(`winConditions: ${wins.error}`);
  }
  if (wins.conditions.includes("technology")) {
    g.temporal ??= {};
  }
  const conquest = wins.conditions.includes("conquest");
  if (conquest) {
    g.conquestStart ??= colonyCounts(g);
  }
  let vmScript: ScriptHost = unansweredScript; // the VM host needs the galaxy's planets and the turn host's colonize, so it is created below
  const script: ScriptHost = {
    ask: (statement, args) => vmScript.ask(statement, args),
    tick: (units) => vmScript.tick?.(units),
    pendingDialog: () => vmScript.pendingDialog?.() ?? null,
    answerDialog: (choice) => vmScript.answerDialog?.(choice),
    talkTo: (race) => vmScript.talkTo?.(race),
  };
  ctx.aiScript = script;
  ctx.aiWorld = () => vmScript.world;
  const aiTurnHost = makeTurnHost(
    script,
    plannerData && tables ? { tables, planner: plannerData, rng } : undefined,
    ctx.battle,
  );
  if (restored) {
    // Older games skipped the Human Fighter because its stock turrets no longer fit the hull.
    seedStockDesigns(g, g.player, 96);
    // the galaxy of the save already holds the designs, the science model and the fleets; a fight that was waiting is set up again from its start
    if (restored.battle) {
      const setup = restored.battle;
      if (setup.opponentRetreat === undefined) {
        // a save made before the setup kept the opponent's retreat link: pick it again (the star has not changed while the fight waited)
        setup.opponentRetreat = retreatLinks(g, setup.star, setup.opponent).opponentRetreat;
      }
      startInteractiveBattle(ctx.battle, g, aiTurnHost, setup, false);
      for (const next of restored.battleQueue ?? []) {
        queueInteractiveBattle(ctx.battle, g, aiTurnHost, next);
      }
    }
  } else {
    g.science = newGameScienceModel();
    openStartingTechs(g);
    seedStockDesigns(g);
  } // a new game: the four core sciences and the techs that ask for no points are open at tick 0; designs are created lazily (00494df0)
  if (init.aiDesigns && !restored) {
    applyAiDesigns(g, init.aiDesigns);
  } // custom difficulty
  vmScript = makeVmScriptHost(
    g,
    {
      colonize: aiTurnHost.colonize,
      // the duel of script id 65 opens the battle screen (a fight already waiting: the script resolves the duel itself)
      duel: (first, second, race, done) => {
        if (ctx.battle.pending) {
          return false;
        }
        startDuelBattle(
          ctx.battle,
          { first, second, firstOwner: g.player, secondOwner: race, place: RACES[race].name, seed: rng.rand() },
          done,
        );
        return true;
      },
    },
    () => rng.rand() / 32768,
    undefined,
    restored?.vm,
  ); // a new game runs the startup statements
  diplomacy.attitudeSource = (e) => script.ask(`GET RELATIONS VALUE ${e}`); // the player's attitude is script state (update_relation_value 0044f0e0)
  const wired = wireAi(steps, {
    keepState: !!restored,
    g,
    host: aiTurnHost,
    script,
    onResult: (r) => {
      if (ctx.gameOver === null) {
        if (r.playerEliminated) {
          const survivors = RACES.filter(({ slot }) => g.stars.some((star) => star.presence.has(slot)));
          if (conquest && survivors.length === 1) {
            recordVictory(ctx, survivors[0].slot, "conquest");
          } else {
            ctx.gameOver = "failure";
          }
        } else if (r.lastEmpireStanding && conquest) {
          recordVictory(ctx, g.player, "conquest");
        }
      }
    }, // 00491720: DAT_005b44ea = failure, DAT_005b44eb = victory
    designHooks: {
      buildTime: (race) => buildTimeRange(g.planets, 1000, race), // 00431620
      raceName: (race) => RACES[race].name, // 00422350: cosmetic design name part (the native name also varies per body)
    },
  });
  ctx.aiContext = wired.context;
  if (plannerData) {
    const shipEnv = { g, ctx: () => wired.context({ tick: ctx.tick, rng }) };
    plannerData.aiShipToBuild = (p) => takeShipToBuild(shipEnv, p); // 004230e0 + 004234c0
    finishShip = (p, it) => finishShipOrder(shipEnv, p, it); // 004ae5b0
  }

  return finishShip;
}
