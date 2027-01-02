import { mapState } from "../../screens/starmap/mapState";
import type { DiplomacyView } from "../../game/engine/diplomacy";
import { create } from "zustand";
import { host } from "../../host/host";
import type {
  AiDesigns,
  Command,
  DesignDraft,
  DialogView,
  EventView,
  GameOutcome,
  WinCondition,
  FleetCard,
  PlanetEconView,
  PlanetListSort,
  PlayerDesignView,
  ResearchView,
} from "../../game/engine";
import type { BattleResult, BattleSession } from "../../game/engine/battle/types";
import type { AiTuning } from "../../game/engine";
import { FLEET_TABLE_COLUMNS } from "../../game/engine/ai/fleettable";
import { nextPlanetSort } from "../../game/engine/economy/planetList";
import { applyFullscreen, watchFullscreen } from "../../host/fullscreen";
import { routeFor, type ScreenName } from "../routing/routes";
import { listSlots, loadSettings, saveSettings } from "./persist";
import { assetUrl } from "../../resources/assetUrl";

// Game-owned values live here; the game will push them in. Stub data for the browser.
export type Slot = { n: number; date: string | null };
export type GameRules = Pick<Settings, "attitudeRecovery" | "scientificExchange">;
// Retain existing preferences as defaults for new games and saves made before rules were stored per game.
export const defaultGameRules = (): GameRules => {
  const { attitudeRecovery, scientificExchange } = useGame.getState().settings;
  return { attitudeRecovery, scientificExchange };
};
export type NewGameArgs = {
  gameRules?: GameRules;
  scenario: string;
  race: string;
  level: string;
  aiTuning?: AiTuning;
  aiDesigns?: AiDesigns;
  revealRelics?: boolean;
  scoreTarget?: number;
  scoreDeadline?: number; // absolute game tick
  winConditions?: WinCondition[];
  slot?: number; // the save slot the game occupies: its autosaves are written there too
};
export type Lang = "en" | "uk";
// All F10 settings of the game (modules/options/options.c, categories Display / Interface / Map / Gameplay). Values are the game's own numbers.
export type Settings = {
  fullscreen: boolean;
  doubleSize: boolean; // scale every element 2x
  language: Lang;
  depthShade: number /* 0..100 step 5 */;
  pauseOn: Record<number, boolean>; // per message kind: pause the game when posted; a missing kind is on. Kept here so it can be set before a game, applied when one starts or loads
  background: number /* -1 off, 0 auto, 1..bgCount */;
  mapContrast: number /* 0 off, 1 medium, 2 high */;
  attitudeRecovery: boolean;
  scientificExchange: boolean; // joint research works as an exchange of scientists (engine/scientificExchange.ts) instead of the original bonus; the host passes it to the engine
  separateColonyFleets: boolean; // every newly built ship with colony modules starts its own fleet (economy/shiporders.ts); the host passes it to the engine
  followClock: boolean;
  battleSpeed: number /* 1, 2, 4, 8 or 16: the battle screen's initial speed */;
  battleStartPaused: boolean; // a battle opens paused
  battleShowProjectiles: boolean; // draw beams, bolts and rockets
  battleShowOrders: boolean; // draw move paths of the selection
  starNames: boolean; // star map: draw the names
  battleZoom: number /* 50..2000 step 25: percent, how close the battle camera starts and where Home returns it; 100 = the whole field (NOT NATIVE) */;
  musicPercent: number /* 0..100; native REMEMBER.CFG MusicVolume is 0..128, 124 = 97% */;
  soundPercent: number /* 0..100; native SoundVolume is 0..128, 128 = 100%: interface clicks and effects */;
};
// One star system as the map shows it. Built from the engine snapshot (host/host.ts); x, y, z in 0..1 map units.
export type PlanetInfo = {
  id?: number;
  type: string;
  n: number;
  owner: string;
  home: boolean;
};
export type StarSystem = {
  id: number;
  kind?: number;
  sizeClass?: number;
  name: string;
  x: number;
  y: number;
  z?: number;
  owner: string;
  planets: number;
  pop: string;
  note: string;
  planetIds?: number[];
  starType?: string; // "Yellow dwarf" ...
  body?: string; // star colour (CSS), from the type's colour word
  size?: number; // body scale: dwarf < giant < supergiant
  explored?: boolean; // the scenario lists someone in the star's `visited`
  visitedBy?: string[];
  planetList?: PlanetInfo[];
  planetEcon?: { id: number; name: string; econ: PlanetEconView }[]; // economy of the star's planets, from engine.snapshot().planets (refreshed after each tick)
  home?: boolean; // a home planet of the player's race is here
};
// A fleet as the map draws it (engine FleetView in map units; owner = race name as in the scenario)
export type FleetMark = {
  id: number;
  owner: string;
  icon?: "small" | "warship" | "capital"; // map glyph by hull class (native 004aac00)
  starId: number | null;
  destStarId: number | null;
  name: string;
  shipCount: number;
  ships: { class: number; count: number }[];
  x: number;
  y: number;
  z: number;
  moving?: boolean;
  routeStarIds?: number[];
  etaSteps?: number;
  etaStepsTotal?: number;
  speed?: number;
  range?: number;
  hullClass?: string;
  model?: string;
  designSpeed?: number;
  fuelTank?: number;
  fuelReserve?: number;
  colony?: { loaded: number; capacity: number };
  hulls?: { cls: number; count: number }[];
  topDesign?: { name: string; count: number };
  colonyShips?: number;
  troopShips?: number;
  satellites?: { loaded: number; capacity: number };
  troops?: { loaded: number; capacity: number };
  cards?: FleetCard[];
  auto?: "colonize" | "scout" | "troops";
  idleReason?: string;
  idleStar?: string;
}; // flight data (engine FleetView)
export type Tunnel = { a: number; b: number; cost: number }; // star ids
export type LastCommand = {
  type: string;
  ok: boolean;
  text: string;
  revision: number;
};
export type { ScreenName };
const initialRoute = routeFor(location.pathname); // the address picks the first screen (no menu flash); router.ts settles it after the autosave restore
export const BG_COUNT = 9; // the pictures in public/ui/starmap/bg (assets/bg)
/** Pushes the saved pause-on-message settings into the engine of a game that just started or loaded. */
const applyPausePrefs = () => {
  for (const [kind, pause] of Object.entries(useGame.getState().settings.pauseOn)) {
    host.dispatch({ type: "setNotification", kind: Number(kind), pause });
  }
};
export const useGame = create<{
  scenarios: { file: string; en: string; uk?: string; races: string[] }[];
  slots: Slot[];
  inGame: boolean;
  settings: Settings;
  gameRules: GameRules | null;
  settingsOpen: boolean;
  screen: ScreenName;
  economyPlanetId: number | null; // the planet the economy screen shows (route /economy/<id>); null: none chosen
  paused: boolean; // game clock from engine.snapshot().clock: the native default is paused
  speedStep: number; // 0..7 (SPEED_FRAMES index), native default 3
  date: string; // game date YYYY-MM-DD from the snapshot ("" before a game)
  fleets: FleetMark[]; // from engine.snapshot().fleets
  techLocks: boolean[]; // per core science (BIOLOGY, CHEMISTRY, MATHEMATICS, PHYSICS): a locked science keeps its scientist share when the others change (native bar +0xcc), default all off
  techAllocation: number; // share of scientists on the core (fundamental) sciences 0..1, the rest on applied studies; native SABar_state/10000, default 0.5
  relics?: import("../../game/engine").Snapshot["relics"];
  scoreDeadline?: string;
  scoreTarget?: number;
  raceScores?: import("../../game/engine").Snapshot["raceScores"];
  research?: ResearchView; // player research state from engine.snapshot().research (undefined until the engine has it)
  tunnels: Tunnel[]; // hyperlinks between stars
  mapUnit: number; // map units (0..1) per scenario unit: star coordinates are normalized, this turns a scenario distance into a map one
  startStarId: number | null; // the star of the player's home planet (first by file order): where a new game and Reset view centre the camera
  playerRace: string; // race name (as in the scenario) whose home planets are marked
  systems: StarSystem[]; // from engine.snapshot(); empty until a game is loaded
  fleetUpkeep: { rate: number[]; change: number[] } | null; // snapshot.fleetUpkeep(Change): what the player's fleets cost per month of resource kinds 0..5
  revision: number | null; // engine revision (null: no game)
  scenarioName: string;
  scenarioFile: string; // e.g. TheKingOnAHill.SCN: picks the map backdrop
  diplomacyTarget?: string;
  diplomacy: DiplomacyView | null; // relations with the other empires (snapshot.diplomacy)
  battle: BattleSession | null; // an open tactical battle (engine battle session): the battle screen covers the game until the result is accepted
  battleNo: number; // counts the battles opened: the key of the battle screen, so a battle that follows another at once gets a fresh screen
  notifications: Record<number, boolean>; // snapshot.notifications: per message kind, pause the game when posted (Settings > Notifications)
  events: EventView[]; // snapshot.events: the message journal, oldest first
  pausedByEvent: number | null; // snapshot.pausedByEvent: id of the journal event that stopped the clock (its kind has the pause setting on); the journal opens on it
  hiddenStockDesigns: string[]; // snapshot.hiddenStockDesigns: stock designs ("<bodyId>/<name>") deleted in the running game
  mergedRaces: number[];
  playerDesigns: PlayerDesignView[]; // snapshot.playerDesigns: the Constructor designs stored in the running game
  journalOpen: boolean;
  techFocus?: string; // a tech id the journal sends the Tech screen to: its applied science opens with the tech selected; the screen clears it
  mapFocusN: number; // bumped when the journal sends the map to a star or fleet: the star map reads mapState.focusStar / focusFleet again, without remounting
  sharedWin?: import("../routing/win").Win;
  victorySummary?: import("../../game/engine/types").VictorySummary;
  victory?: import("../../game/engine/winConditions").Victory;
  gameOver: GameOutcome | null; // snapshot.gameOver: set once the engine ended the game (victory / failure); the game-over screen shows until the player clicks it away
  dialog: DialogView | null; // an open script conversation (snapshot.dialog): the game clock waits for the answer
  diplomacyReply: string | null; // the other side's answer to the last proposal: "Agree", or "Refuse" + the engine's reason
  lastCommand: LastCommand | null;
  engineError: string | null; // the last failed load / restore
  saveError: string | null; // the last failed save (the previous save is kept)
  slotsMode: "save" | "load" | "new" | null; // which slot action the menu is in: slots are inert until Save game / Load game / New game is pressed
  pendingNewGame: NewGameArgs | null; // New game was pressed: the game starts once the player picks the slot it occupies
  running: { scenario: string; race: string; level: string } | null; // the game in progress (scenario file, race code, level code), shown selected in the menu
}>(() => ({
  gameRules: null,
  settings: {
    fullscreen: false,
    doubleSize: false,
    language: "en",
    depthShade: 50,
    pauseOn: {},
    background: 0,
    mapContrast: 1,
    attitudeRecovery: true,
    scientificExchange: true,
    separateColonyFleets: true,
    followClock: true,
    battleSpeed: 1,
    battleStartPaused: false,
    battleShowProjectiles: true,
    battleShowOrders: true,
    starNames: true,
    battleZoom: 100,
    musicPercent: 97,
    soundPercent: 100,
  },
  settingsOpen: initialRoute.settings,
  systems: [],
  fleetUpkeep: null,
  fleets: [],
  techAllocation: 0.5,
  techLocks: [false, false, false, false],
  date: "",
  paused: true,
  speedStep: 3,
  tunnels: [],
  startStarId: null as number | null,
  mapUnit: 0,
  playerRace: "",
  revision: null,
  scenarioName: "",
  scenarioFile: "",
  diplomacy: null as DiplomacyView | null,
  diplomacyReply: null as string | null,
  battle: null as BattleSession | null,
  battleNo: 0,
  dialog: null as DialogView | null,
  notifications: {} as Record<number, boolean>,
  events: [] as EventView[],
  pausedByEvent: null as number | null,
  mergedRaces: [] as number[],
  playerDesigns: [] as PlayerDesignView[],
  hiddenStockDesigns: [] as string[],
  journalOpen: false,
  mapFocusN: 0,
  gameOver: null as GameOutcome | null,
  lastCommand: null,
  engineError: null,
  saveError: null,
  screen: initialRoute.screen,
  economyPlanetId: initialRoute.planetId ?? null,
  slotsMode: null,
  pendingNewGame: null,
  running: null,
  scenarios: [] as { file: string; en: string; uk?: string; races: string[] }[], // the game pushes the list (from its SCENARIO folder)
  slots: Array.from({ length: 8 }, (_, i) => ({ n: i + 1, date: null })), // filled from IndexedDB below
  inGame: false,
}));

// Game calls: stubs that log, replaced by the pipe later.
// A slider sends a command on every move of a drag. Per key: the first goes out at once, the rest of a burst are held and only the latest of them is sent
// on the next animation frame, so a drag costs at most one engine command per frame (measured: engine + store ~0.2 ms) and its last value is never lost.
const live = new Map<string, { pending?: Command }>();
const sendLive = (key: string, cmd: Command) => {
  const cur = live.get(key);
  if (cur) {
    cur.pending = cmd;
    return;
  }
  void host.dispatch(cmd);
  const e: { pending?: Command } = {};
  live.set(key, e);
  const frame = () => {
    const p = e.pending;
    e.pending = undefined;
    if (p) {
      void host.dispatch(p);
      requestAnimationFrame(frame);
    } else {
      live.delete(key);
    }
  };
  requestAnimationFrame(frame);
};

const LAST_WEIGHTS = "rt.techLastWeight";
let lastCache: Record<string, number> | undefined;
const lastWeights = (): Record<string, number> => {
  if (!lastCache) {
    try {
      lastCache = JSON.parse(localStorage.getItem(LAST_WEIGHTS) ?? "{}");
    } catch {
      lastCache = {};
    }
  }
  return lastCache!;
};
const rememberWeight = (id: string, w: number) => {
  lastWeights()[id] = w;
  try {
    localStorage.setItem(LAST_WEIGHTS, JSON.stringify(lastCache));
  } catch {
    /* storage unavailable: the in-memory copy still works */
  }
};
let battleDone: ((result: BattleResult) => void) | null = null; // set by openBattle, run once by endBattle
export const game = {
  // The custom-difficulty form's defaults for a scenario (the difficulty context menu).
  previewAiSetup: (a: { scenario: string; race: string; level: string }) => host.previewAiSetup(a),
  // New game in the menu first asks for the save slot the game will occupy (its autosaves go there); pressing a slot starts it.
  chooseNewGameSlot: (a: NewGameArgs) => useGame.setState({ slotsMode: "new", pendingNewGame: a }),
  // New game goes to the star map at once; the host loads the scenario bytes into the engine and the map fills when it is ready.
  newGame: (a: NewGameArgs) => {
    if (import.meta.env.DEV) {
      console.log("newGame", a);
    }
    useGame.setState({ screen: "starmap", inGame: true });
    useGame.setState({ diplomacy: null, diplomacyReply: null });
    void Promise.resolve(
      host.newGame({
        scenario: a.scenario,
        race: a.race,
        level: a.level,
        aiTuning: a.aiTuning,
        aiDesigns: a.aiDesigns,
        gameRules: a.gameRules,
        revealRelics: a.revealRelics,
        scoreTarget: a.scoreTarget,
        scoreDeadline: a.scoreDeadline,
        winConditions: a.winConditions,
        slot: a.slot,
      }),
    ).then((ok) => {
      applyPausePrefs();
      if (ok && a.slot) {
        refreshSlots();
      }
    });
  },
  surrender: () => host.surrender(),
  // Terminate game: the engine and the autosave go; the menu stays and its first button is New game again.
  terminateGame: () => {
    useGame.setState({ screen: "menu", inGame: false, gameOver: null, victory: undefined, victorySummary: undefined });
    void host.terminate();
  },
  continueGame: () => {
    if (import.meta.env.DEV) {
      console.log("continue");
    }
    if (host.hasEngine()) {
      useGame.setState({ screen: "starmap", inGame: true });
      return;
    }
    // No game in memory: the autosave, else the newest slot; the map opens only on a game that was really loaded.
    void (async () => {
      let ok = await host.restore();
      if (!ok) {
        const newest = [...useGame.getState().slots]
          .filter((s) => s.date)
          .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
        ok = newest ? await host.loadFromSlot(newest.n) : false;
      }
      if (ok) {
        useGame.setState({ screen: "starmap", inGame: true });
        applyPausePrefs();
      }
    })();
  },
  runCommand: (cmd: Command) => host.dispatch(cmd),
  talkTo: (race: number) => host.dispatch({ type: "talkTo", race })?.ok ?? false, // the race script opens its talk menu as a conversation
  answerDialog: (choice: number) => host.dispatch({ type: "answerDialog", choice }),
  boardingProblem: (fleetId: number) => host.boardingProblem(fleetId),
  fleetMenu: (fleetId: number) => host.fleetMenu(fleetId),
  routePreview: (fleetId: number, starId: number, safe?: boolean) => host.routePreview(fleetId, starId, safe),
  spaceportFleets: (planetId: number) => host.spaceportFleets(planetId),
  planetStats: (planetId: number) => host.planetStats(planetId),
  planetList: (sort: PlanetListSort) => host.planetList(sort),
  nextPlanetSort,
  fleetTableColumns: FLEET_TABLE_COLUMNS,
  projectMenu: (planetId: number) => host.projectMenu(planetId),
  projectInfo: (planetId: number, item: string) => host.projectInfo(planetId, item),
  planetBuildings: (planetId: number) => host.planetBuildings(planetId),
  planetQueue: (planetId: number) => host.planetQueue(planetId),
  cancelProject: (planetId: number, index: number) => host.dispatch({ type: "cancelProject", planetId, index }),
  saveDesign: (draft: DesignDraft, ifMissing?: boolean) => host.dispatch({ type: "saveDesign", draft, ifMissing }),
  deleteDesign: (name: string) => host.dispatch({ type: "deleteDesign", name }),
  buildingMenu: (planetId: number, kind: number) => host.buildingMenu(planetId, kind),
  buildingInfo: (kind: number) => host.buildingInfo(kind),
  buildingAction: (planetId: number, kind: number, action: "info" | "destroy" | "destroyOne" | "destroyAll") =>
    host.dispatch({ type: "buildingAction", planetId, kind, action }),
  projectChoices: (planetId: number, item: string) => host.projectChoices(planetId, item),
  chooseProject: (planetId: number, item: string, choice?: string, count?: number) =>
    host.dispatch({ type: "projectChoose", planetId, item, choice, count }),
  spaceportMenu: (planetId: number, resource?: number) => host.spaceportMenu(planetId, resource),
  fleetSlots: (fleetId: number, order: "colonize" | "landColonists" | "landTroops") => host.fleetSlots(fleetId, order),
  setNotification: (kind: number, pause: boolean) => {
    useGame.setState((g) => ({ settings: { ...g.settings, pauseOn: { ...g.settings.pauseOn, [kind]: pause } } }));
    if (useGame.getState().inGame) {
      host.dispatch({ type: "setNotification", kind, pause });
    }
  },
  openJournal: () => useGame.setState({ journalOpen: true }),
  toggleJournal: () => {
    if (useGame.getState().journalOpen) {
      game.closeJournal();
    } else {
      game.openJournal();
    }
  },
  closeJournal: () => {
    host.dispatch({ type: "markEventsRead" });
    useGame.setState({ journalOpen: false });
  },
  // A click on a journal entry (native Monitor): star -> the star map selects it, fleet -> the map centres on it with it selected; other kinds do nothing.
  openEvent: (e: EventView) => {
    if (e.kind === 0) {
      useGame.setState({ screen: "tech", techFocus: e.args[0] }); // a research entry opens the tech screen on that tech
      return;
    }
    if (e.starId === undefined && e.fleetId === undefined) {
      return;
    }
    if (e.fleetId !== undefined) {
      mapState.focusFleet = e.fleetId;
    } else if (e.starId !== undefined) {
      mapState.sel = [e.starId];
      mapState.focusStar = e.starId; // the map pans to it
    }
    useGame.setState((g) => ({
      screen: "starmap", // the journal stays open: it is only hidden off the star map
      mapFocusN: g.mapFocusN + 1,
    }));
  },
  toMenu: () => useGame.setState({ screen: "menu" }),
  // StarPanel: click on a planet -> the economy screen of that planet (the star map keeps its selection in mapState)
  openPlanet: (planetId: number) => useGame.setState({ screen: "economy", economyPlanetId: planetId }),
  openDiplomacy: (race: string) =>
    useGame.setState({ screen: "diplomacy", diplomacyTarget: race, diplomacyReply: null }),
  openScreen: (screen: Exclude<ScreenName, "menu" | "starmap">) => useGame.setState({ screen }),
  // the lock / share go to the engine (research state, saved with the game); with no research state (no economy) they stay UI-only
  setTechLock: (i: number, v: boolean) => {
    useGame.setState((g) => ({
      techLocks: g.techLocks.map((x, j) => (j === i ? v : x)),
    }));
    if (useGame.getState().research) {
      void host.dispatch({ type: "setTechLock", index: i, locked: v });
    }
  },
  resetQuotas: (scope: "core" | "applied") => {
    if (useGame.getState().research) {
      void host.dispatch({ type: "resetQuotas", scope });
    }
  },
  // an applied tech's quota (weight 0..20, the engine rejects anything else); every move of its slider goes out (throttled per frame, like the other sliders).
  // A non-zero weight is remembered so the lamp can restore it. The remembered weights live in localStorage (per browser, they survive a reload); the lamp itself is derived from the engine weight.
  setTechWeight: (techId: string, weight: number) => {
    const w = Math.min(20, Math.max(0, Math.round(weight)));
    if (w > 0) {
      rememberWeight(techId, w);
    }
    if (useGame.getState().research) {
      sendLive("w" + techId, { type: "setTechWeight", techId, weight: w });
    }
  },
  // an applied tech's quota bar (0..1): the engine keeps the open techs' bars summing to 100% and the bars show its answer; throttled like the other sliders
  setTechShare: (techId: string, share: number) => {
    const v = Math.round(Math.min(1, Math.max(0, share)) * 1000) / 1000;
    if (v > 0) {
      rememberWeight(techId, v);
    }
    if (useGame.getState().research) {
      sendLive("w" + techId, { type: "setTechShare", techId, share: v });
    }
  },
  // the lamp: on (weight > 0) sets the quota to 0 and remembers it; off restores the last non-zero quota (1 if the tech never had one)
  toggleTechQuota: (techId: string) => {
    const r = useGame.getState().research;
    const cur = r?.techs[techId]?.weight ?? 0;
    const open = Object.entries(r?.techs ?? {}).filter(
      ([id, t]) => t.open && !["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"].includes(id),
    );
    const sum = open.reduce((a, [, t]) => a + t.weight, 0);
    if (cur > 0) {
      rememberWeight(techId, Math.round((cur / sum) * 1000) / 1000);
      game.setTechShare(techId, 0);
    } else {
      game.setTechShare(
        techId,
        lastWeights()[techId] > 0 && lastWeights()[techId] <= 1 ? lastWeights()[techId] : 1 / Math.max(1, open.length),
      );
    }
  },
  setPaused: (paused: boolean) => {
    useGame.setState({ paused });
    void host.dispatch({ type: "setPaused", paused });
  },
  setSpeed: (step: number) => {
    const v = Math.min(7, Math.max(0, Math.round(step)));
    useGame.setState({ speedStep: v });
    void host.dispatch({ type: "setSpeed", step: v });
  },
  setTechAllocation: (v: number) => {
    const share = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    if (share === useGame.getState().techAllocation) {
      return;
    }
    useGame.setState({ techAllocation: share });
    if (useGame.getState().research) {
      sendLive("share", { type: "setScientistShare", share });
    }
  },
  setDisciplineShare: (index: number, share: number) => {
    if (useGame.getState().research) {
      sendLive(`disc${index}`, {
        type: "setDisciplineShare",
        index,
        share: Math.round(Math.min(1, Math.max(0, share)) * 1000) / 1000,
      });
    }
  },
  // Diplomacy: the engine owns the relations (snapshot.diplomacy); a refusal comes back as an error whose message is the reason.
  diplomacyClear: () => useGame.setState({ diplomacyReply: null }), // a new audience starts with the empire's opening line again
  diplomacyCommand: (c: Extract<Command, { type: "proposeMerger" | "proposeAlliance" | "breakAgreement" | "stopJointResearch" }>) => {
    const r = host.dispatch(c);
    if (!r) {
      return;
    }
    let diplomacyReply: string | null;
    if (!r.ok) {
      diplomacyReply = `Refuse: ${r.error.message}`;
    } else if (c.type !== "proposeAlliance") {
      diplomacyReply = null;
    } else {
      diplomacyReply = "Agree";
    }
    useGame.setState({ diplomacyReply });
  },
  toStarMap: () => useGame.setState({ screen: "starmap" }),
  // The host opens a battle with the engine session and an onDone callback; the screen's Continue hands the result to it (the host applies the losses and resumes the clock), then the star map returns.
  openBattle: (battle: BattleSession, onDone?: (result: BattleResult) => void) => {
    battleDone = onDone ?? null;
    useGame.setState((g) => ({ battle, battleNo: g.battleNo + 1 }));
  },
  endBattle: (result: BattleResult) => {
    const done = battleDone;
    battleDone = null;
    useGame.setState({ battle: null, screen: "starmap" });
    done?.(result);
  },
  loadSlot: (n: number) => {
    if (import.meta.env.DEV) {
      console.log("loadSlot", n);
    }
    useGame.setState({
      slotsMode: null,
      engineError: null,
      diplomacy: null,
      diplomacyReply: null,
    });
    void host.loadFromSlot(n).then((ok) => {
      if (ok) {
        useGame.setState({ screen: "starmap", inGame: true });
        applyPausePrefs();
      }
    }); // the map opens only on a game that was really loaded
  },
  exit: () => {
    if (import.meta.env.DEV) {
      console.log("exit");
    }
  },
  // Save game (in a game) makes all 8 slots active with their labels; pressing a slot saves into it. Load game activates the filled slots.
  saveGame: () => useGame.setState((g) => (g.inGame ? { slotsMode: g.slotsMode === "save" ? null : "save" } : {})),
  loadGame: () =>
    useGame.setState((g) => ({
      slotsMode: g.slotsMode === "load" ? null : "load",
    })),
  slotsOff: () => useGame.setState({ slotsMode: null, pendingNewGame: null }),
  // a slot was pressed: in save mode the game goes into it (empty or filled, no question), in load mode the game is loaded from it
  pressSlot: (n: number) => {
    const m = useGame.getState().slotsMode;
    if (m === "load") {
      game.loadSlot(n);
    } else if (m === "new") {
      const a = useGame.getState().pendingNewGame;
      useGame.setState({ slotsMode: null, pendingNewGame: null });
      if (a) {
        game.newGame({ ...a, slot: n });
      }
    } else if (m === "save") {
      useGame.setState({ slotsMode: null });
      void host.saveToSlot(n).then(() => refreshSlots());
    }
  },
  options: () => useGame.setState({ settingsOpen: true }),
  closeOptions: () => useGame.setState({ settingsOpen: false }),
  setSetting: <K extends keyof Settings>(k: K, v: Settings[K]) => {
    useGame.setState((g) => ({ settings: { ...g.settings, [k]: v } }));
    if (import.meta.env.DEV) {
      console.log("setSetting", k, v);
    }
    if (k === "fullscreen") {
      applyFullscreen(v as boolean);
    }
  },
};

// Which buttons are on or off is decided here from raw facts the game pushes (slots, inGame, the picked scenario); the game no longer decides.
export const canContinue = (g: { slots: Slot[] }) => g.slots.some((s) => s.date !== null); // a save exists
export const canPickSlot = (g: { slotsMode: "save" | "load" | "new" | null; slots: Slot[] }, n: number) =>
  g.slotsMode === "save" || g.slotsMode === "new" || (g.slotsMode === "load" && g.slots[n - 1].date !== null); // save / new game: every slot; load: only filled ones
export const canSave = (g: { inGame: boolean }) => g.inGame; // nothing to save at the title menu
export const canStart = (scenario: number | null) => scenario !== null; // New game needs a scenario

// The scenario list comes from the files on disk (dev server scans game/SCENARIO/*.SCN).
fetch(assetUrl("/api/scenarios"))
  .then((r) => r.json())
  .then((scenarios) => useGame.setState({ scenarios }))
  .catch((e) => console.warn("scenarios", e));

// Persistence (IndexedDB): settings are restored at startup and saved on every change; slot dates come from the DB.
let hydrated = false;
loadSettings<Settings>().then((saved) => {
  // Russian was dropped: an old saved "ru" becomes Ukrainian
  const language = (saved.language as string) === "ru" ? "uk" : saved.language;
  // keys that are no longer settings (scaling, widescreen, windowSize) are dropped
  const known = Object.fromEntries(Object.entries(saved).filter(([k]) => k in useGame.getState().settings));
  // old saves stored the native 0..128 volumes (musicVolume, soundVolume): they become percent
  const legacy = saved as { musicVolume?: number; soundVolume?: number };
  if (known.musicPercent === undefined && typeof legacy.musicVolume === "number") {
    known.musicPercent = Math.round((legacy.musicVolume / 128) * 100);
  }
  if (known.soundPercent === undefined && typeof legacy.soundVolume === "number") {
    known.soundPercent = Math.round((legacy.soundVolume / 128) * 100);
  }
  useGame.setState((g) => ({
    settings: { ...g.settings, ...known, ...(language ? { language } : {}) },
  }));
  hydrated = true;
});
useGame.subscribe((g, p) => {
  if (hydrated && g.settings !== p.settings) {
    saveSettings(g.settings);
  }
});
export const refreshSlots = () =>
  listSlots()
    .then((slots) => useGame.setState({ slots }))
    .catch((e) => console.warn("slots", e));
refreshSlots();

// "Double size" scales the whole screen 2x through the --ui-zoom custom property read by .screen.
useGame.subscribe((g, p) => {
  if (g.settings.doubleSize !== p.settings.doubleSize) {
    document.documentElement.style.setProperty("--ui-zoom", g.settings.doubleSize ? "2" : "1");
  }
});

watchFullscreen((on) =>
  useGame.setState((g) => (g.settings.fullscreen === on ? g : { settings: { ...g.settings, fullscreen: on } })),
);

// A reload does not bring the last game back by itself (replaying a long save is slow): the menu offers Continue, which restores the autosave on demand.
// A dev hot reload / full reload is not a page load by the player: the autosave is restored then, so the router keeps the current screen instead of sending the player to "/".
const HMR_FLAG = "rt-hmr-reload";
if (import.meta.hot) {
  const mark = () => sessionStorage.setItem(HMR_FLAG, "1");
  import.meta.hot.on("vite:beforeFullReload", mark);
  import.meta.hot.dispose(mark);
}
export const restored: Promise<boolean> = (async () => {
  if (!import.meta.hot || !sessionStorage.getItem(HMR_FLAG)) {
    return false;
  }
  sessionStorage.removeItem(HMR_FLAG);
  return host.restore().catch(() => false);
})();
