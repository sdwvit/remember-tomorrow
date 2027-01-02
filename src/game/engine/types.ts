import type { DesignDraft } from "./ai/playerdesign";
import type { DesignStats, PlacedItem } from "./ai/designeditor";
import type { ScienceState } from "./nativeTypes";
import type { EconSnapshot } from "./economy/state";
import type { DiplomacyView } from "./diplomacy";
// Public API of the TypeScript game engine (WEB_MIGRATION_PLAN.md, Stage 0).
// The core is pure: no React, canvas, wall-clock time, fetch or IndexedDB. The host feeds it bytes and commands;
// everything it returns is plain data (JSON-serialisable) so fixtures and the browser see the same values.
// Status: the shapes below are the contract for w1/w2 to code against; fields marked TBD are filled in during Stage 0/1.

// ---- stable entity ids -------------------------------------------------------------------------------------------
// Ids are the 0-based index of the record in the scenario file (stars in `star` order, planets in order of appearance
// inside their star), never a pointer or a display name. They stay the same across save/restore.
export type { EconSnapshot } from "./economy/state";
import type { BattleResult } from "./battle/types";
export type StarId = number;
export type PlanetId = number;
export type EmpireId = number; // 0-based index of the race/empire slot as the game orders them (TBD in Stage 1)

// ---- commands ------------------------------------------------------------------------------------------------------
export type Command =
  // Run the per-planet production pass (phase 5c of the native economy tick, 00425730 / modules/economy/tick_output.c)
  // for one planet. First command of the Stage 0 fixture.
  | { type: "tickOutput"; planetId: PlanetId }
  // One full economy tick of every planet (g_00425730): output, food balance, stock pay, idle planner. Needs the economy state.
  | { type: "advanceTick" } // advances the clock to the next economy tick (the next tick counter that is a multiple of 10, 1 month) and runs it
  // Research settings of the player's race (need the bundled research state, else "no-economy"): the share of scientists on the core
  // sciences (0..1, native SABar / 10000), the research weight of an applied tech row (0 = off, 1..20) and the lock of a core science bar (0..3).
  | { type: "setScientistShare"; share: number }
  | { type: "advanceStep" } // one native step of g_004a0e50 (a month is 10); advanceTick = the steps up to the next month start
  | { type: "setTechWeight"; techId: string; weight: number }
  | { type: "setTechShare"; techId: string; share: number } // quota bar of an applied tech (0..1); the open applied techs' bars always sum to 100%
  | { type: "setTechLock"; index: number; locked: boolean }
  | { type: "resetQuotas"; scope?: "core" | "applied" } // quotas back to the start of the game: the open applied techs to equal weights, the four core bars to their start values; no scope = both
  // The share (0..1) of the four core-science scientists a discipline gets (index 0..3: BIOLOGY, CHEMISTRY, MATHEMATICS, PHYSICS). The engine rescales the other unlocked
  // ones so the four stay a whole and leaves the locked ones (native FUN_0048de90); the result is ResearchView.disciplineShares. Built in engine/research.ts (native FUN_0048de90 / 0048f9f0 / 0048e090): the bar is capped by the locked ones, min 1/10000 for the others, the first unlocked other bar takes the remainder.
  | { type: "setDisciplineShare"; index: number; share: number }
  // Clock (native widget DAT_005b458c: +0x28 running flag, speed step DAT_005b4590 0..7). The host paces advanceTick by `clock.ticksPerSecond`.
  | { type: "setPaused"; paused: boolean }
  // Diplomacy (engine/diplomacy.ts). `race` is the other empire's scenario (Russian) name. meetRace = first contact (sets the knownby bits).
  | { type: "recoverAttitudes" } // the monthly attitude drift toward neutral; the host sends it while the "Attitude recovery" setting is on
  | { type: "setScientificExchange"; on: boolean } // the "Scientific exchange" setting: joint research works as the exchange of scientificExchange.ts instead of the original quarter-of-the-best-partner bonus
  | { type: "setSeparateColonyFleets"; on: boolean } // the "Separate Colonist ships on creation" setting: every new player ship with colony modules starts its own fleet
  | { type: "checkContacts" } // run the first-contact rule (planet or fleet in a shared star); also runs once at engine creation
  | { type: "meetRace"; race: string }
  | { type: "proposeMerger"; race: string; terms: import("./mergers").Terms }
  | { type: "proposeAlliance"; race: string }
  | { type: "breakAgreement"; race: string }
  | { type: "stopJointResearch"; race: string }
  | { type: "setSpeed"; step: number }
  // The player's answer to the conversation a script run waits on (Snapshot.dialog): the value of the picked option (ignored by a show-only conversation). Native: the key press of 0044ef60.
  | { type: "answerDialog"; choice: number }
  | { type: "talkTo"; race: number } // the player asks a met race for an audience: its script opens the talk menu (attache / politics / economy)
  | {
      type: "buildingAction";
      planetId: number;
      kind: number;
      action: "info" | "destroy" | "destroyOne" | "destroyAll";
    } // a row of a building's floating window (native 0042c2a0)
  | {
      type: "projectChoose";
      planetId: number;
      item: string;
      choice?: string;
      count?: number;
    } // a row of "Project choice" (native 00429fa0) + the id picked in its second window; count = ships of the ship picker
  | { type: "cancelProject"; planetId: number; index: number } // the second click on a selected row of the planet's queue (native 00428bd0): index = QueueRow.index
  | { type: "saveDesign"; draft: DesignDraft; ifMissing?: boolean } // a Constructor design becomes (or replaces by name) a player design the ship picker lists; ifMissing: only when no player design has that name
  | { type: "deleteDesign"; name: string; bodyId?: number } // bodyId: the stock design of that name and hull is hidden from the Constructor too
  // A player order from the fleet context menu (ai/playerorders.ts, native 004a7580 / 004a79f0). Needs the AI galaxy (createEngine ai: true), else "no-economy".
  // "route" = shortest route (any star on the way), needs `starId`; with `safe` the safe route (no star where a race at war with the player or hostile to it has a colony or
  // a fleet, the target and stars where a player fleet is aside). The others act on the fleet alone.
  | {
      type: "fleetOrder";
      fleetId: number;
      order:
        | "route"
        | "cancelRoute"
        | "autoColonize"
        | "cancelAutoColonize"
        | "autoScout"
        | "cancelAutoScout"
        | "autoTroops"
        | "cancelAutoTroops"
        | "boardColonists"
        | "boardTroops"
        | "pickUpSatellites"
        | "deploySatellites"
        | "breakDownFleet"
        | "attack"
        | "colonize"
        | "landColonists"
        | "landTroops";
      starId?: StarId;
      targetFleetId?: number;
      slot?: number;
      safe?: boolean;
    }
  // "Fleet formation" > "Split fleet" (native 004a6b30): the ships of the named designs leave the player's fleet for a new fleet at the same star; the rest stays. Both parts must be non-empty.
  | {
      type: "splitFleet";
      carrier?: { model: string; owner: number };
      fleetId: number;
      designs: string[];
      counts?: Record<string, number>;
    }
  // "Fleet formation" > "Destroy" (native 004a5f70): destroy the selected ships and their attached fighters; retire an emptied fleet.
  | { type: "emptyHangars"; fleetId: number; carriers: { model: string; owner: number; count: number }[] }
  | { type: "fillHangars"; fleetId: number }
  | { type: "putIntoHangar"; fleetId: number; designs: string[]; counts?: Record<string, number> }
  | { type: "destroyShips"; fleetIds: number[] }
  | { type: "destroyShips"; fleetId: number; designs: string[]; counts?: Record<string, number> }
  // "Fleet formation" > "Transfer to another fleet": the ships of the named designs join another player fleet at the same star; an emptied fleet is retired.
  | {
      type: "transferShips";
      carrier?: { model: string; owner: number };
      fromFleetId: number;
      toFleetId: number;
      designs: string[];
      counts?: Record<string, number>;
    }
  // SPACEPORT (native 0042b740): send `amount` of a resource kind (0..5) from one owned planet to another owned planet that has a spaceport; the destination gets amount / 1.2.
  | {
      type: "spaceportTransfer";
      fromPlanetId: PlanetId;
      toPlanetId: PlanetId;
      resource: number;
      amount: number;
    }
  // Message journal (ai/messages.ts, native Monitor window). setNotification: the per-kind "pause the game" setting (native filter bit of 00491f00; default off, saved with the
  // command log). markEventsRead: all events up to `upToId` (all when omitted); clearEvents empties the journal.
  | { type: "setNotification"; kind: number; pause: boolean }
  | { type: "markEventsRead"; upToId?: number }
  | { type: "clearEvents" }
  // The player's finished interactive battle (Engine.pendingBattle): its result is applied to the fleets of the star. Rejected when no battle waits.
  | { type: "battleResult"; result: BattleResult };
// Later (not part of Stage 0): setSpeed, pause, issueOrder, advanceDays ...

export type CommandError = {
  code: "unknown-entity" | "refused" | "invalid-command" | "not-implemented" | "no-economy";
  message: string;
};

// One committed command = one revision. A rejected command changes nothing and keeps the revision.
export type CommandResult =
  { ok: true; revision: number; effects: Effect[] } | { ok: false; revision: number; error: CommandError };

// ---- effects (ordered, emitted by a committed step) -------------------------------------------------------------
export type Effect =
  // Result of a tickOutput step: the values the native probe prints (see tests/fn/tick/test_tick_output.py).
  // The exact field list is TBD with the Stage 0 fixture; numbers keep the native truncation / float32 behaviour.
  | { type: "planetOutput"; planetId: PlanetId; values: Record<string, number> }
  // `date` is the game date after the step; `bonusPlanet` is set when the random +111 f50/f5c event (g_0042ccf0, rand()%100 == 11) hit an owned planet
  | {
      type: "economyTick";
      planetIds: PlanetId[];
      date: GameDate;
      bonusPlanet?: PlanetId;
    } // planets present in the economy state, in the order the tick ran them
  | { type: "techAvailable"; techId: string } // native log "TECHNOLOGY AVAILABLE %s": the tech's prerequisites are met this month (TechState.open turned true)
  | { type: "message"; text: string };
// Later: battle transitions, sound cues, ...

// ---- snapshot (read-only view for the UI and for checkpoints) ----------------------------------------------------
export type StarView = {
  id: StarId;
  name: string; // as written in the scenario (cp1251 decoded, Russian game data)
  x: number;
  y: number;
  z: number;
  planetIds: PlanetId[];
};

// Economy state of a planet (native record fields); present when the engine was created with an economy snapshot.
export type PlanetEconView = {
  empire: number; // native empire id, 9 = neutral
  stock: number[]; // 13 floats at +0x34: kinds 0..4 resources, 5 food ... (kinds alias the named fields below)
  income?: number[]; // 6 floats: the planet's net rate of resource kinds 0..5 per tick (month): what its finished buildings add, less the provisions its population eats
  incomeChange?: number[]; // 6 floats: how fast that rate changed per month, averaged over the last year (or the months played)
  food: number; // +0x48
  reserve: number; // +0x4c (meaning not pinned down yet)
  freeStock: number; // +0x50 stock a project or colony module is paid from ("Budget" / "Free")
  production: number; // +0x54 monthly production, the divisor of the build-time months
  stockTotal: number; // +0x5c total that mirrors every +0x50 deduction (the star panel's "Pop" line)
  specialists: number; // +0x60 specialists (scientists) of the planet
  deficit: number; // +0x64 (int)
  prodMod: number; // +0xac production multiplier (1.29 = "Prod: +29%" in the star details)
  sciMod: number; // +0xb0 science multiplier
  popMod: number; // +0xb4 population growth multiplier
  resources: boolean[]; // 6 resource kinds present on the planet (native g_0042fb50)
  queue: number[]; // every item of the planet in native order: built buildings (type < 0x6f), project orders (0x6f + kind) and ship orders (>= 1000)
  plannedProduction: number; // what the queued items add up to per tick (native 004237c0): the divisor of the designer's build months, 0 = the sentinel 30000
  orders: number; // how many of them are still in progress (the rows of planetQueue / the star panel's current item): what "building" means to the player
};
export type PlanetView = {
  id: PlanetId;
  starId: StarId;
  name: string;
  econ?: PlanetEconView;
};

// A fleet on the star map. Plain JSON, loaded from the native dump today (FleetInit), the new-game constructor later.
// Position: while `starId` is set the fleet sits at that star; while travelling, `fromStarId` -> `destStarId` along a tunnel
// and `progress` (0..1) is how far along it is. x/y/z are the world position the map can draw directly.
export type FleetShip = { class: number; count: number }; // class = ship design/class index as the game stores it
/** One ship group of a fleet as the native save stores it (the ship line of [Fleets]); the design is named by its id (design record +0x40). */
export type GroupInit = {
  designId: number;
  designName?: string; // the design name of the ship line (node +0x14 is first resolved by it, 004b02e0); used when the id has no design
  kind: number; // native node byte +0 (the order kind of the group)
  state: number; // byte +2 (order state)
  targetStarId: StarId | null; // node +4
  dpn: number; // byte +8
  count: number; // node +0x24
  range: number; // node +0x18 (FUEL)
  colonyModules: number;
  descentModules: number;
  fighters: GroupInit[]; // escort / fighter groups (node +0xc), head first
};
export type FleetInit = {
  id?: number; // stable id; defaults to array order
  owner: EmpireId;
  starId: StarId | null; // star the fleet is at (null while in transit)
  fromStarId?: StarId | null;
  destStarId?: StarId | null; // destination star, null/undefined when idle
  progress?: number;
  ships: FleetShip[];
  groups?: GroupInit[]; // the ship groups with their orders (native save); without them the fleet has no groups and the AI ignores it
  name?: string;
};
/** The mark of a fleet on the star map (native glyph 4 / 3 / 5 of 004aac00): only small ships; at least one ship of a hull class above 1; such a ship of body type 9 or 10 (the largest hulls). */
export type FleetIcon = "small" | "warship" | "capital";
/** One card of the own-fleet panel: the ships of one project (design) name, with the details of the whole-fleet fields below. */
export type FleetCard = {
  hp: number;
  maxHp: number;
  canBoard?: boolean;
  hangarOwner?: number;
  hangarSpace?: { used: number; capacity: number };
  hangar?: { project: string; hullClass: string; count: number }[];
} & Pick<
  FleetView,
  "shipCount" | "hullClass" | "model" | "designSpeed" | "fuelReserve" | "fuelTank" | "colony" | "troops" | "satellites"
>;
export type FleetView = {
  id: number;
  owner: EmpireId;
  starId: StarId | null;
  fromStarId: StarId | null;
  destStarId: StarId | null;
  progress: number;
  x: number;
  y: number;
  z: number;
  shipCount: number; // sum of ships[].count
  ships: FleetShip[];
  name: string;
  icon?: FleetIcon; // known when the fleet comes from the AI galaxy (the design bodies are needed); undefined for the static init fleets
  // Flight data, known when the fleet comes from the AI galaxy:
  moving?: boolean; // on its way between two stars (destStarId set)
  routeStarIds?: StarId[]; // the stops still ahead, next star first (empty when resting)
  etaSteps?: number; // native steps (3 game days each) until the next star
  etaStepsTotal?: number; // native steps until the last star of the route
  speed?: number; // distance per step: 3 x the speed of the slowest group
  range?: number; // jump range left (smallest over the groups)
  // Details of the star map's own-fleet panel (native: Model, Speed, Fuel tank volume, Fuel reserve, Colony modules):
  hullClass?: string; // the native hull class name of the largest ship (Corvette, Dreadnought, ...)
  model?: string; // the design name (several designs: "Name x3, Other x1")
  designSpeed?: number; // the slowest group's design speed before the travel minimum
  fuelReserve?: number; // the fuel left: the tank scaled by the share of the design range the fleet has left (smallest over the groups)
  fuelTank?: number; // the smallest fuel capacity of the fitted tanks among the groups (the design range when the items are unknown)
  colony?: { loaded: number; capacity: number }; // colony modules on board / the designs' slots
  hulls?: { cls: number; count: number }[]; // ships per hull class (HULL_CLASS_NAMES index), smallest first
  topDesign?: { name: string; count: number }; // the project of the highest hull class and its ship count
  colonyShips?: number; // ships fitted with colony modules
  troopShips?: number; // ships fitted with descent (troop) modules
  satellites?: { loaded: number; capacity: number };
  troops?: { loaded: number; capacity: number }; // descent modules on board / the designs' slots
  cards?: FleetCard[]; // the panel shows one card per project name
  auto?: "colonize" | "scout" | "troops"; // the player's fleet is in auto-colonization / auto-scouting / auto-troops mode
  idleReason?: string; // in an auto mode: why the fleet stands still, an English UI text with "{star}" for idleStar
  idleStar?: string; // the star the reason names
};

// Game clock. The native counter (DAT_005a7288) ticks once per 3 game days: 10 ticks = 1 month, 120 = 1 year, day of month =
// (tick % 10) * 3 + 1, year = 2030 + tick / 120. The economy tick (g_0042ccf0) runs when tick % 10 == 0, i.e. once per month.
export type GameDate = {
  tick: number;
  year: number;
  month: number;
  day: number;
}; // month 1..12, day 1..28

// Research state of the player's race (read-only view for the Tech screen). Undefined until the engine has the data:
// the scenario file carries none, it comes from the New-game tech init / science.dat (not dumped yet).
// Native speed table (exe 0x4dd614): the step timer fires when the frame counter has moved SPEED_FRAMES[step] + 1 units (0048da60: counter - last > interval), one native step (3 days) per fire.
// The counter of the native Linux build runs at 180 units a second (measured by rt-w3, build/oracle/clock_pace.json; the Windows original is 60).
export const SPEED_FRAMES = [40, 30, 20, 10, 7, 5, 3, 1] as const;
export const NATIVE_COUNTER_HZ = 180;
/** Native steps (3 days each) per second at a speed step. */
export const stepsPerSecond = (step: number): number => NATIVE_COUNTER_HZ / (SPEED_FRAMES[step] + 1);
export interface ClockView {
  paused: boolean;
  speed: number;
  ticksPerSecond: number;
}

export type Discipline = "BIOLOGY" | "CHEMISTRY" | "MATHEMATICS" | "PHYSICS";
export type TechState = {
  open: boolean; // native +0xd8[slot]: the tech is open for the race
  scientists: number; // +0x90[slot]
  points: number; // +0xb4[slot]
  weight: number; // AppTechWindow row flag: 0 = not funded, 1..20 = research weight (the lamp is on when > 0)
  ramp?: number; // not native: research runs left before a newly opened tech researches at full speed (engine/research.ts RESEARCH_RAMP_RUNS); absent = full speed
};
export type ResearchView = {
  disciplines: Record<Discipline, { points: number; scientists: number }>; // the four root sciences (bar fill is derived by the UI)
  techs: Record<string, TechState>; // by TECH.ALL id
  share: number; // scientists on the core sciences / all, 0..1 (native SABar value / 10000)
  startShare?: number; // the quota each open applied tech had at the start of the game (an equal share): a double click on a quota slider sets it back to this
  startDisciplineShares?: number[]; // the four core bars at the start of the game, the default of their sliders
  disciplineShares?: number[]; // the four core-science bars, fractions v/10000 after the native rule (sum 1); the UI renders these (engine/research.ts; the UI falls back to scientists / sum)
  scientistsTotal?: number; // all scientists of the race (core + the rest); core = round(share * scientistsTotal)
  totals?: { scientists: number; points: number; others: number }; // snapshot only: core window totals row (core scientists, sum of the four points) and the applied window's total (scientists outside the core)
  pause?: number; // only in saves made before 2026-12-21: the native pause after an unlock (DAT_0058534c), dropped at the next research run
  efficiency?: number; // snapshot only: the research efficiency of the empire (engine/research.ts researchEfficiency), 1 up to the soft cap
  locks: boolean[]; // per core science (BIOLOGY, CHEMISTRY, MATHEMATICS, PHYSICS): a locked bar keeps its share when the others change; default all false
};

export type VictorySummary = {
  startTurn: number;
  elapsedTurns: number;
  history: import("./empireHistory").EmpireSeries[];
  colonies: number;
  population: number;
  ships: number;
  technologies: number;
  totalTechnologies: number;
  merged: { race: number; into?: number }[];
  eliminated: number[];
  survivors: { race: number; band: import("./diplomacy").RelationBand }[];
};

/** How a game ends (native states 4 = victory, 5 = failure of the main loop 004bf510; audio tracks "victory" / "failure"). */
export type GameOutcome = "victory" | "failure";

/** One journal entry. `text` is the finished native line; `args` are its template arguments (star / building / race names); starId / fleetId are what a click selects (absent when the object is gone). */
export type EventView = {
  id: number;
  kind: number;
  date: GameDate;
  text: string;
  args: string[];
  starId?: number;
  fleetId?: number;
  read: boolean;
};

/** A design the player made in the Constructor: what the editor needs to reopen it and what the ship picker shows. `layers` = placed items per deck (saved by saveDesign). */
export type PlayerDesignView = {
  name: string;
  bodyId: number;
  layers: PlacedItem[][];
  stats: DesignStats;
  instances: number; // the player's ship groups and queued ship orders of its name (designInstances): a design in use can no longer be changed, only copied
};

export type Snapshot = {
  date: GameDate;
  clock: ClockView;
  revision: number; // bumped by every committed command
  seed: number;
  scenario: {
    file?: string;
    en: string;
    races: string[];
    technologyScale: number;
  };
  stars: StarView[]; // filled by the full scenario reader (Stage 0 step 2); empty in the stub
  knownStars?: number[]; // ids of the stars the local empire knows: its planets are there, or one of its fleets has been (a fleet entering orbit marks the star, also on the way along a route)
  fleetUpkeep?: number[]; // 6 floats: what the local empire's fleets cost per month of resource kinds 0..5 (paid from its planets' stock)
  fleetUpkeepChange?: number[]; // 6 floats: how fast that cost changed per month over the last year (or the months played)
  planets: PlanetView[];
  fleets: FleetView[]; // empty when the engine was created without fleet data
  diplomacy?: DiplomacyView; // relations of the local empire to every other empire
  scientificExchange?: boolean; // the "Scientific exchange" rule is on (engine/scientificExchange.ts)
  separateColonyFleets?: boolean; // the "Separate Colonist ships on creation" rule is on (economy/shiporders.ts shipBuilt)
  scoreTarget?: number;
  relics?: ReturnType<typeof import("./relics").relicStatus>;
  scoreDeadline?: GameDate;
  raceScores?: { race: string; temporalPoints?: number; score?: import("./score").EmpireScore }[];
  research?: ResearchView; // undefined until the tech state is bundled
  /** The game ended: the player's race is gone (failure) or is the last one standing (victory). Native: the end screens of 004bf510; time stops, the screen shows the story text and the player's click ends the game. */
  victorySummary?: VictorySummary;
  victory?: import("./winConditions").Victory;
  gameOver?: GameOutcome | null;
  hiddenStockDesigns?: string[]; // stock designs ("<bodyId>/<name>") the player deleted: the Constructor leaves them out
  mergedRaces?: number[];
  playerDesigns: PlayerDesignView[]; // the local player's Constructor designs in creation order (saveDesign adds / replaces by name, deleteDesign removes); empty without an AI galaxy
  events: EventView[]; // the message journal, oldest first (at most 1024)
  notifications: Record<number, boolean>; // per message kind (NOTIFICATIONS): true = a posted message of the kind pauses the game (setNotification, default on); every message is logged anyway
  pausedByEvent: number | null; // id of the event (in `events`) that stopped the clock because its kind has the pause setting on; null while nothing did (cleared when the clock runs again)
  dialog?: DialogView | null; // a script conversation waits for the player: the clock must stay stopped and the UI shows it (answerDialog)
};

// ---- save / restore -----------------------------------------------------------------------------------------------
// JSON-serialisable and versioned. The scenario bytes are embedded (base64) so restoreEngine(saved) needs nothing else
// (the biggest shipped scenario is 63 KB).
export type SavedState = {
  version: 1;
  seed: number;
  revision: number;
  scenario: string; // base64 of the original .SCN bytes
  commands?: Command[]; // committed commands in order: written only when the save has no `state` (the script VM was mid-run), as the best-effort fallback
  economy?: EconSnapshot | false; // the initial economy state the engine was created with (plain JSON); false = created with economy:false
  fleets?: FleetInit[]; // the initial fleets the engine was created with (plain JSON)
  ai?: boolean; // the engine runs the ported AI; a save without the flag is older than it and restores with the AI on (the browser always ran it)
  aiSkill?: AiSkill; // the difficulty the game was started with
  aiTuning?: AiTuning; // the custom difficulty of the game, if any
  aiDesigns?: AiDesigns;
  scoreTarget?: number;
  scoreDeadline?: number; // absolute game tick
  winConditions?: WinCondition[]; // absent in older conquest-only saves
  newGameTick?: boolean; // the engine was created with the New-game economy tick applied
  playerRace?: string; // race the player chose; a scenario without a native economy regenerates its start economy from seed + this
  extraPlanets?: ExtraPlanet[]; // the extra planets the engine was created with
  /** The state at the save point (RT-199): a restore installs it. Without it (or of another version) a restore replays `commands` as a best-effort approximation. */
  state?: import("./snapshot/state").StateSnapshot;
};

export type { DialogRequest } from "./ai/script";
export type { DialogView } from "./views/dialogView";
import type { DialogView } from "./views/dialogView";
export type { DesignDraft };
import type { DialogRequest } from "./ai/script";
export type { FleetMenuItem } from "./ai/playerorders";
export type {
  BuildingMenuRow,
  BuildingInfo,
  ProjectItem,
  ProjectInfo,
  PlanetBuildings,
  QueueRow,
  BuildingView,
  ShipOrderView,
} from "./economy/projects";
import type {
  BuildingMenuRow,
  BuildingInfo,
  ProjectItem,
  ProjectInfo,
  PlanetBuildings,
  QueueRow,
} from "./economy/projects";
import type { FleetMenuItem } from "./ai/playerorders";
export type { PlanetListColumn, PlanetListSort, PlanetListRow } from "./economy/planetList";
import type { PlanetListRow, PlanetListSort } from "./economy/planetList";
export { FLEET_TABLE_COLUMNS } from "./ai/fleettable";
export type { FleetTableColumn, FleetTableRow } from "./ai/fleettable";
import type { FleetTableRow } from "./ai/fleettable";
export type { PlanetStats } from "./economy/planetStats";
import type { PlanetStats } from "./economy/planetStats";

/** One entry of the spaceport pickers: a resource of the source planet (id = resource kind, `stock` = what the amount field starts with) or a destination planet (id = planet id). */
export type SpaceportRow = { id: number; label: string; stock?: number };

// ---- the engine ---------------------------------------------------------------------------------------------------
/** The route a route order would give a fleet: the star ids, the days it takes and the fuel (jump range) it needs between two refuelling stars. */
/** noFuel: a path exists but the fleet's range does not cover it (the first stretch it cannot fly: the fuel it needs and has); stars is empty then and the order would be refused. */
/** stars: the route (empty when there is none); risky: the indices i of the legs stars[i] -> stars[i+1] that end at a star of a race at war with the player (atWarWith);
 *  hostile: some leg is risky (the preview then adds "some hostilities risk"); blocked: a safe route found no way past the hostile stars
 *  though a shortest route would have one. */
export type RoutePreview = {
  stars: number[];
  days: number;
  fuel: number;
  noFuel?: { need: number; have: number };
  risky?: number[];
  hostile?: boolean;
  blocked?: boolean;
};

export interface Engine {
  dispatch(cmd: Command): CommandResult;
  snapshot(options?: { includeSummary?: boolean }): Readonly<Snapshot>;
  /** Cheap parts of the snapshot for per-step polling (the host timer): same values as snapshot().clock, a script conversation is open, a fleet has a route. */
  clock?(): Snapshot["clock"];
  dialogOpen?(): boolean;
  commandLog?(): Command[];
  fleetInFlight?(): boolean;
  /** Map data after a route change, without rebuilding planet and design views. */
  fleetMap?(): Pick<Snapshot, "stars" | "scenario" | "fleets">;
  /** The two rule switches of the snapshot (scientificExchange, separateColonyFleets), without building it: the host compares them with the settings every month. */
  rules?(): { scientificExchange: boolean; separateColonyFleets: boolean };
  /** The entries of the context menu of a player fleet (native 004a51e0); empty without the AI galaxy or for another empire's fleet. */
  /** The interactive battle the player has to play now (answer it with the battleResult command), null when none waits. */
  pendingBattle?(): import("./battle/types").BattleSession | null;
  /** The end of the game (victory / failure), null while it goes on. */
  gameOver?(): GameOutcome | null;
  boardingProblem?(fleetId: number): string | null;
  fleetMenu?(fleetId: number): FleetMenuItem[];
  /** The star ids of the route the "Shortest route" (or with `safe` the "Safe route") order would give the player fleet to the star (ai/playerorders.ts playerRoute, range included); null when there is no path, noFuel set when the range falls short. */
  routePreview?(fleetId: number, starId: number, safe?: boolean): RoutePreview | null;
  /** PLANET LIST (native 0042b370): the local empire's planets as table rows in the order the sort asks for; the pick opens that planet's economy screen. Empty without an economy. */
  /** The four numbers of the economy screen with their growth per year (economy/planetStats.ts); undefined for an unknown planet or without an economy. */
  planetStats?(planetId: PlanetId): PlanetStats | undefined;
  /** SPACEPORT window: all the player's fleets, docked or flying (ai/fleettable.ts); empty without the AI galaxy. Columns: FLEET_TABLE_COLUMNS. */
  spaceportFleets?(planetId: PlanetId): FleetTableRow[];
  planetList?(sort: PlanetListSort): PlanetListRow[];
  /** SPACEPORT (native 0042bf00 / 0042ba20): without `resource` the resources of the planet with stock > 0 (empty when the empire owns no other planet); with it the other owned planets that have a spaceport. */
  spaceportMenu?(planetId: PlanetId, resource?: number): SpaceportRow[];
  /** The slot indices of the fleet's star the slot dialog offers for a colonize / landColonists / landTroops order (native 004a4cd0). */
  /** "Project choice" (native 0042ab90): the rows of the planet's project window in native order (ids "kind:<k>", "ship", "automate", "changeAutomaton", "cancelAutomaton"); empty for a planet that is not the local empire's or without an economy. */
  projectMenu?(planetId: PlanetId): ProjectItem[];
  /** The second window of a row: "automate" / "changeAutomaton" -> automaton types ("automaton:<1..4>"), "ship" -> "newPrototype" (the UI opens the design screen) and the pickable designs ("design:<n>"). Other rows: empty. */
  projectChoices?(planetId: PlanetId, item: string): ProjectItem[];
  /** The info panel beside the highlighted "kind:<k>" row of the project window (native 004291a0): yield, months, cost lines; null for other rows. The native game has no actions for a building: it only shows this panel. */
  projectInfo?(planetId: PlanetId, item: string): ProjectInfo | null;
  /** The buildings of a planet for the economy view: per kind the built count and the queued orders with months left, plus the queued ships. Null without an economy. */
  planetBuildings?(planetId: PlanetId): PlanetBuildings | null;
  /** The status screen's queue of in-progress orders, first on top. */
  planetQueue?(planetId: PlanetId): QueueRow[] | null;
  /** The floating window of a building kind on the local empire's planet (native 0042c760): "info", then "destroy" or "destroyOne" / "destroyAll" (several built); a row is disabled where the native game does nothing (the last factory). Empty when none of the kind is built. */
  buildingMenu?(planetId: PlanetId, kind: number): BuildingMenuRow[];
  /** The "Information" text of a building kind (native EINFOW2 window of 0042c2a0). */
  buildingInfo?(kind: number): BuildingInfo;
  fleetSlots?(fleetId: number, order: "colonize" | "landColonists" | "landTroops"): number[];
  save(): SavedState;
  // test/debug only: raw native planet records (first 0xb8 bytes, hex) by native index, queue item types and the number of rand() calls made so far
  debugGalaxy?(): import("./ai/model").Galaxy | undefined; // test/debug only: the AI's galaxy (only with `ai` on)
  debugDump?(): {
    contactChecks: number;
    rngDraws: number;
    planets: { index: number; rec: string; queue: number[] }[];
  };
}

// A neutral planet the web game adds to a star of the scenario (the scenario file itself stays as the native game reads it).
// Planet ids of extras follow the file's planets, so ids of file planets never move. Generated with the native planet constructor
// rules from a private rng (seed-derived), so the main rng stream and the native parity do not change.
/** The AI difficulty of a new game (native DAT_004dd17f, set from the menu button): 0 easy, 1 normal, 2 hard. */
export type AiSkill = 0 | 1 | 2;

export type ExtraPlanet = {
  star: string;
  type?: PlanetTypeWord;
  n?: number;
};

export type EngineInit = {
  /** restore only: the decoded state snapshot; the galaxy, economy planets, tables, research, AI and script world come from it (see snapshot/state.ts) */
  restore?: import("./snapshot/state").RestoredState;
  revision0?: number; // restore only: revision before the first replayed command (the log can be shorter than the revision, see coalescing)
  extraPlanets?: ExtraPlanet[]; // see ExtraPlanet; saved in SavedState so a restore rebuilds the same planets
  scenario: Uint8Array; // the raw .SCN file
  economy?: EconSnapshot | false; // initial planet economy. Omitted: the bundled KING economy when the scenario bytes are TheKingOnAHill.SCN (sha256 match), else none. false: none. Without an economy tickOutput/advanceTick reject with "no-economy" and snapshot planets have no econ
  playerRace?: string; // chosen race name (as in the scenario's race list); picks the local empire of a generated start economy
  ai?: boolean; // run the ported AI (science + driver) in the step table; off until all its seams are wired
  aiSkill?: AiSkill; // the difficulty (default 1 = normal)
  aiTuning?: AiTuning; // custom difficulty: per-race AI knobs (ai/tuning.ts), saved in SavedState
  scoreTarget?: number;
  scoreDeadline?: number; // absolute game tick
  revealRelics?: boolean;
  winConditions?: readonly WinCondition[]; // custom difficulty: when the player wins (winConditions.ts); saved in SavedState
  aiDesigns?: AiDesigns; // custom difficulty: replaces slots of a race's design table at game start (ai/racedesigns.ts), saved in SavedState
  newGameTick?: boolean; // run the economy tick that the native New game does once (InitECO1) on the economy snapshot before the first command; the snapshot dump is the state BEFORE it. Default false.
  fleets?: FleetInit[]; // initial fleets (native dump today, the constructor port later); omitted = no fleets
  seed: number; // 32-bit unsigned; drives the (MSVCR100-compatible) RNG once rules draw from it
};

import type { WinCondition } from "./winConditions";
export type { WinCondition } from "./winConditions";
export { WIN_CONDITIONS } from "./winConditions";
import type { AiTuning } from "./ai/tuning";
export type { AiTuning, AiTuningKey, AiTuningValues, AiTuningParam } from "./ai/tuning";
export { AI_TUNING_PARAMS, defaultAiTuning } from "./ai/tuning";
import type { AiDesigns } from "./ai/racedesigns";
export type { AiDesigns, AiDesignOverride, RaceDesignRow } from "./ai/racedesigns";
import type { PlanetTypeWord } from "./nativeWords";
