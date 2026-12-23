// What the AI turn code (0049ffa0 and below) needs besides the galaxy: the random stream, the step tick, the design world (body / equip tables), the host (economy, script events, UI) and the script VM.
// One object per step, built by the engine; the ported functions take it instead of the long parameter lists of the first ports.
import type { DesignWorld } from "./bodies";
import type { BattleHost } from "./battle";
import type { Empire, Galaxy, ShipDesign, Star } from "./model";
import type { ScriptHost } from "./script";
import type { MsvcRng } from "../rng";

/** What the AI turn needs from the economy beyond the battle / order host. */
export interface TurnHost extends BattleHost {
  /** 004316f0(e, star, design, count): the time (ticks) the planets of e at `star` need to build `count` ships of the carrier-hangar design `design`; -1 when no planet there builds any (or count < 1... native returns -1 for count < 1 too). */
  fighterBuildTime(
    g: Galaxy,
    e: Empire,
    star: Star,
    design: ShipDesign,
    count: number,
  ): number;
  /** 0044f3f0 CREATE ALLIANCE: `joiner` joins `target`'s alliance (script event plus the relation changes). */
  createAlliance(g: Galaxy, joiner: Empire, target: Empire): void;
}

export interface AiCtx {
  g: Galaxy;
  rng: MsvcRng;
  /** DAT_005a7288: the step counter of this call of 004a0e50. */
  tick: number;
  world: DesignWorld;
  host: TurnHost;
  script: ScriptHost;
}
