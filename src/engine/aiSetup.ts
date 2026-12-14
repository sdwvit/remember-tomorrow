import type { EngineCtx } from "./context";
import type { TickEconomyOpts } from "./economy/tick";
import { finishShipOrder, takeShipToBuild } from "./economy/shiporders";
import { installFleetGroups } from "./ai/galaxy";
import type { Galaxy } from "./ai/model";
import { applyAiState } from "./ai/aiload";
import { makeTurnHost } from "./aiHost";
import { unansweredScript, type ScriptHost } from "./ai/script";
import { makeVmScriptHost } from "./ai/vmhost";
import { buildTimeRange } from "./economy/buildtime";
import { wireAi } from "./ai/wiring";
import { installNativeAiState } from "./ai/nativeState";
import { newGameScienceModel, openStartingTechs } from "./ai/science";
import { RACES } from "./races";
import { DEFAULT_WIN_CONDITIONS, validateWinConditions } from "./winConditions";
import { applyAiDesigns } from "./ai/racedesigns";
import { applyAiTuning, freePaymentOf, skillOf, validateAiTuning } from "./ai/tuning";

/** Builds the AI galaxy and registers the AI in the step table. Returns the economy's ship-finish hook, which needs the AI. */
export function startAi(ctx: EngineCtx, g: Galaxy): TickEconomyOpts["finishShip"] {
  ctx.aiGalaxy = g;
  const { init, diplomacy, plannerData, tables, rng, steps } = ctx;
  let finishShip: TickEconomyOpts["finishShip"];
  if (init.aiSkill !== undefined) {
    g.aiSkill = init.aiSkill;
  } // a native save overrides it below (applyAiState)
  if (init.aiTuning) {
    // custom difficulty: per-race AI knobs (ai/tuning.ts); the economy reads them through the planner data
    const checked = validateAiTuning(init.aiTuning);
    if (!checked.ok) {
      throw new Error(`aiTuning: ${checked.error}`);
    }
    applyAiTuning(g, checked.tuning);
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
  const conquest = wins.conditions.includes("conquest");
  let vmScript: ScriptHost = unansweredScript; // the VM host needs the galaxy's planets and the turn host's colonize, so it is created below
  const script: ScriptHost = {
    ask: (statement, args) => vmScript.ask(statement, args),
    tick: (units) => vmScript.tick?.(units),
    pendingDialog: () => vmScript.pendingDialog?.() ?? null,
    answerDialog: (choice) => vmScript.answerDialog?.(choice),
    talkTo: (race) => vmScript.talkTo?.(race),
  };
  ctx.aiScript = script;
  const aiTurnHost = makeTurnHost(
    script,
    plannerData && tables ? { tables, planner: plannerData, rng } : undefined,
    ctx.battle,
  );
  if (init.aiSave) {
    const designs = installNativeAiState(g, init.aiSave);
    const dropped = installFleetGroups(
      g,
      init.fleets ?? [],
      (id, name) => designs.get(id) ?? [...designs.values()].find((d) => d.name === name),
    );
    if (dropped.length > 0) {
      console.warn(
        "native save: ship groups whose design is in neither designs.dat by id nor by name were dropped:",
        dropped.map((x) => `${x.designName ?? "?"} #${x.designId} x${x.count}`),
      );
    }
    applyAiState(g, init.aiSave.ai);
  } else {
    g.science = newGameScienceModel();
    openStartingTechs(g);
  } // a new game: the four core sciences and the techs that ask for no points are open at tick 0; designs are created lazily (00494df0)
  if (init.aiDesigns) {
    applyAiDesigns(g, init.aiDesigns);
  } // custom difficulty: after a native save's designs, so the override wins
  vmScript = makeVmScriptHost(
    g,
    { colonize: aiTurnHost.colonize },
    () => rng.rand() / 32768,
    undefined,
    init.aiSave?.dipsav,
  ); // a loaded native save brings its script world (dipsav.11); a new game runs the startup statements
  diplomacy.attitudeSource = (e) => script.ask(`GET RELATIONS VALUE ${e}`); // the player's attitude is script state (update_relation_value 0044f0e0)
  const wired = wireAi(steps, {
    g,
    host: aiTurnHost,
    script,
    onResult: (r) => {
      if (ctx.gameOver === null) {
        if (r.playerEliminated) {
          ctx.gameOver = "failure";
        } else if (r.lastEmpireStanding && conquest) {
          ctx.gameOver = "victory";
        } else {
          ctx.gameOver = null;
        }
      }
    }, // 00491720: DAT_005b44ea = failure, DAT_005b44eb = victory
    designHooks: {
      buildTime: (race) => buildTimeRange(g.planets, 1000, race), // 00431620
      raceName: (race) => RACES[race].nativeName, // 00422350: cosmetic design name part (the native name also varies per body)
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
