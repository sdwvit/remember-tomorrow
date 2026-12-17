// Puts the ported AI clusters into the engine's step table: the science model (native 0048bb80) and the AI driver (native 0049ffa0, which runs aiTurn per empire).
// Seams the engine has not filled yet stay explicit throws, so an unfinished part fails loudly instead of silently doing nothing.
import { unwiredBattleHost } from "./battle";
import type { AiCtx, TurnHost } from "./aictx";
import { aiTurn } from "./turn";
import { killRace } from "./killrace";
import { resetAiState, runAiDriver, type DriverResult } from "./driver";
import type { DesignWorld } from "./bodies";
import { makeDesignContext, type DesignHooks } from "./designworld";
import { designContext } from "./designs";
import type { Galaxy } from "./model";
import { researchQueue, stepScience } from "./science";
import { renewDesigns } from "./designrenewal";
import { stepFleets } from "./fleetmove";
import { unansweredScript, type ScriptHost } from "./script";
import type { StepTable } from "./step";

const notWired = (what: string): never => {
  throw new Error(`${what}: turn host not wired`);
};

/** The host of the AI turn with every economy / UI seam still throwing. The engine overrides what it implements. */
export const unwiredTurnHost: TurnHost = {
  ...unwiredBattleHost,
  fighterBuildTime: () => notWired("004316f0 fighter build time"),
  createAlliance: () => notWired("0044f3f0 create alliance"),
};

export type AiWiring = {
  g: Galaxy;
  /** Body table and tech flags; built from the galaxy (designworld.ts) when left out. */
  world?: DesignWorld;
  /** Economy hooks of the design creator (build time of 1000 units, race name). */
  designHooks: DesignHooks;
  host?: TurnHost;
  script?: ScriptHost;
  /** Called with what the driver found out: the player lost everything / one empire is left. */
  onResult?: (result: DriverResult) => void;
  /** native 00434930: an empire lost its last presence. */
  killRace?: (empire: number) => void;
  /** The AI state comes from a save of this engine: keep it, do not reset (RT-199). */
  keepState?: boolean;
};

/** Registers the science model and the AI driver in the step table and resets the AI state (native 004a01d0) for a new game / load. */
export const wireAi = (
  steps: StepTable,
  w: AiWiring,
): { context: (c: { tick: number; rng: AiCtx["rng"] }) => AiCtx } => {
  if (!w.keepState) {
    resetAiState(w.g);
  }
  const ctxOf = (c: { tick: number; rng: AiCtx["rng"] }): AiCtx => {
    const design = makeDesignContext(w.g, c.rng, w.designHooks);
    designContext.current = w.world ? { ...design, world: w.world } : design; // designFor / createDesignDirect read it
    return aiCtx(c, w.world ?? design.world);
  };
  const aiCtx = (
    c: { tick: number; rng: AiCtx["rng"] },
    world: DesignWorld,
  ): AiCtx => ({
    g: w.g,
    rng: c.rng,
    tick: c.tick,
    world,
    host: w.host ?? unwiredTurnHost,
    script: w.script ?? unansweredScript,
  });
  steps.register("0044bbc0", () => {
    w.script?.tick?.(1);
  });
  steps.register("0048bb80", (c) => stepScience(ctxOf(c)));
  steps.register("0048bf50", (c) => {
    researchQueue(ctxOf(c));
  });
  steps.register("004a0d20", (c) => renewDesigns(ctxOf(c)));
  steps.register("004adb10", (c) => stepFleets(ctxOf(c)));
  steps.register("0049ffa0", (c) => {
    const ctx = ctxOf(c);
    const result = runAiDriver(ctx, {
      empireTurn: aiTurn,
      killRace: w.killRace ?? ((e) => killRace(ctx, e)),
    });
    w.onResult?.(result);
  });
  return { context: ctxOf };
};
