import type { Galaxy } from "./ai/model";
import type { BattleSlot } from "./battle/pending";
import type { AiCtx } from "./ai/aictx";
import type { ScriptHost } from "./ai/script";
import type { StepTable } from "./ai/step";
import type { Diplomacy } from "./diplomacy";
import type { EconPlanet, TickOutTables } from "./economy/tickOutput";
import type { PlannerData } from "./economy/planner";
import type { MsvcRng } from "./rng";
import type {
  Command,
  EconSnapshot,
  EngineInit,
  GameDate,
  PlanetView,
  ResearchView,
  StarView,
} from "./types";
import type { ScnFull } from "../scenarios/scenarioFull";

/**
 * Everything one engine instance owns, shared by the command handlers (commands/) and the read-only views (views/).
 * createEngine builds it once; the fields in the last block change while the game runs, the rest is fixed after setup.
 */
export type EngineCtx = {
  readonly init: EngineInit;
  readonly header: ScnFull["header"];
  readonly stars: StarView[];
  readonly planets: PlanetView[];
  readonly econ: EconSnapshot | undefined;
  readonly tables: TickOutTables | null;
  readonly plannerData: PlannerData | undefined;
  readonly research: ResearchView | undefined;
  /** Economy planet by file planet id (undefined: no economy for that planet). */
  readonly econPlanets: (EconPlanet | undefined)[];
  /** The economy planets in the native array order (the order the economy tick scans them). */
  readonly nativePlanets: EconPlanet[];
  readonly diplomacy: Diplomacy;
  readonly steps: StepTable;
  readonly rng: MsvcRng;
  /** The command log a save replays. */
  readonly committed: Command[];

  // helpers built in createEngine
  /** Logs a command that changed the state. */
  commit(cmd: Command): void;
  /** Recomputes the scientist total (allies share some of theirs). */
  refreshTotal(): void;
  /** The first-contact rule: empires sharing a star with the local empire have met it. */
  meetNeighbours(): void;
  dateOf(tick: number): GameDate;
  /** The local empire's planets in native array order. */
  ownedPlanets(): EconPlanet[];
  /** Display name of a planet: "Star-slot". */
  planetLabel(p: EconPlanet): string;

  // state that changes while the game runs
  /** The native-layout galaxy, built once in createEngine (RT-188); stars, planets and (later) fleets and races are read from it. */
  galaxy: Galaxy;
  /** The same galaxy once the AI runs (undefined for an engine made without the AI). */
  aiGalaxy: Galaxy | undefined;
  /** The script host of the AI: a run of it can wait on a player conversation. */
  aiScript: ScriptHost | undefined;
  /** The script world (VM + handle table) of the AI, for a save (RT-199). */
  aiWorld: (() => ScriptHost["world"]) | undefined;
  /** The AI context builder of the wiring: the player orders (ai/playerorders.ts) run the same battle / economy hosts. */
  aiContext: ((c: { tick: number; rng: MsvcRng }) => AiCtx) | undefined;
  /** The interactive battle the player has to play before time goes on (battle/pending.ts). */
  readonly battle: BattleSlot;
  /** Set by the AI driver's verdict (ai/driver.ts, native 0049ffa0): the game is over and time stays stopped. */
  gameOver: import("./types").GameOutcome | null;
  tick: number;
  revision: number;
  paused: boolean;
  speed: number;
  /** The planet that got the month's random bonus, reported once in the next economyTick effect. */
  bonusPlanet: number | undefined;
  /** The local empire's fleet upkeep (kinds 0..5) at the start of each of the last ticks, oldest first, at most INCOME_WINDOW_MONTHS (not saved). */
  fleetUpkeepHistory: number[][];
  /** Command-log coalescing, see commands/research.ts. */
  run: { key: string; base: number[] } | null;
  /** How many times the first-contact rule ran (debug). */
  contactChecks: number;
};
