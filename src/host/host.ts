// Browser host: owns the single engine instance, loads scenario bytes, feeds it commands, publishes its snapshot to the store and
// keeps the autosave. The engine core (src/game/engine) knows nothing of fetch, IndexedDB or React; everything that does lives here.
import { EMPIRE_RACES, RACES } from "../game/engine/races";
import type { Cam } from "../screens/battle/camera";
import { mapState, resetMapState } from "../screens/starmap/mapState";
import * as realEngine from "../game/engine";
import type {
  Command,
  CommandResult,
  Engine,
  EngineInit,
  FleetMenuItem,
  PlanetListRow,
  PlanetBuildings,
  QueueRow,
  PlanetListSort,
  PlanetStats,
  FleetTableRow,
  ProjectInfo,
  ProjectItem,
  BuildingMenuRow,
  BuildingInfo,
  SavedState,
  SpaceportRow,
  RoutePreview,
  Snapshot,
  EventView,
} from "../game/engine";
import * as realPersist from "../app/state/persist";
import { parseScenarioFull, type ScnFull } from "../game/scenarios/scenarioFull";
import { applyExtraPlanets } from "../game/scenarios/overlay";
import { loadScriptData } from "./scriptData";
import type { AiSkill, AiDesigns, WinCondition } from "../game/engine";
import type { AiTuning } from "../game/engine";
import { previewAiSetup, type AiSetupPreview } from "../game/engine/preview";
import { game, useGame, defaultGameRules, type GameRules, type FleetMark, type StarSystem, type Tunnel } from "../app/state/store";
import { assetUrl } from "../resources/assetUrl";
import { NEUTRAL_OWNER, STAR_COLOUR, STAR_SIZE_WORDS } from "../game/engine/nativeWords";

export type EngineFactory = {
  createEngine(i: EngineInit): Engine;
  restoreEngine(s: SavedState): Engine;
};
export type Persistence = Pick<
  typeof realPersist,
  "saveAuto" | "loadAuto" | "clearAuto" | "saveSlot" | "loadSlotRecord"
>;
export type HostDeps = {
  engine: EngineFactory;
  persist: Persistence;
  fetchScenario: (file: string) => Promise<Uint8Array>;
  seed: () => number;
};

const defaultDeps = (): HostDeps => ({
  engine: realEngine,
  persist: realPersist,
  fetchScenario: async (file) => {
    const r = await fetch(assetUrl(`/api/scenario/${encodeURIComponent(file)}`));
    if (!r.ok) {
      throw new Error(`scenario ${file}: HTTP ${r.status}`);
    }
    return new Uint8Array(await r.arrayBuffer());
  },
  seed: () => (Math.random() * 0x100000000) >>> 0,
});

// Race names as the scenarios write them (cp1251), by the menu's race ids.
export const RACE_NAME: Record<string, string> = Object.fromEntries(
  RACES.filter((r) => r.playable).map((r) => [r.code, r.name]),
);
const NEUTRAL = NEUTRAL_OWNER;
/** The menu difficulty buttons as the native menu passes them (initialize_main_menu: MEASY 0, MNORM 1, MIMPS 2), which start_new_game copies into AISkill. */
const AI_SKILL: Record<string, AiSkill> = { EASY: 0, NORM: 1, HARD: 2 };
const raceCode = (name: string) => Object.keys(RACE_NAME).find((k) => RACE_NAME[k] === name) ?? "";
// Star colour words of the scenario's `type "<colour> <size>"`, and the size words.
const BODY: Record<string, string> = {
  [STAR_COLOUR.yellow]: "#ffe36a",
  [STAR_COLOUR.blue]: "#6a8cff",
  [STAR_COLOUR.lightBlue]: "#8fd8ff",
  [STAR_COLOUR.green]: "#7dff9a",
  [STAR_COLOUR.violet]: "#b07dff",
  [STAR_COLOUR.white]: "#ffffff",
  [STAR_COLOUR.orange]: "#ffa24a",
  [STAR_COLOUR.red]: "#ff5a4a",
};
// Row order of the native star pictures (STGL, 30 per colour): yellow, orange, white, light blue, red, blue, violet, green.
const COLOURS: string[] = [
  STAR_COLOUR.yellow,
  STAR_COLOUR.orange,
  STAR_COLOUR.white,
  STAR_COLOUR.lightBlue,
  STAR_COLOUR.red,
  STAR_COLOUR.blue,
  STAR_COLOUR.violet,
  STAR_COLOUR.green,
];
const SIZE_WORDS: readonly string[] = STAR_SIZE_WORDS; // size class 0..2 of the picture
const SIZE = [0.7, 1, 1.35];

// Star coordinates of a scenario are in its own units; the map wants 0..1: one uniform scale so the shape is kept (margin 5%).
// The engine snapshot gives ids, names and positions; `scn` (the same bytes read by game/scenarios/scenarioFull.ts, same file-order ids) adds type, visited, planets and owners.
const baseStars = (snap: Pick<Snapshot, "stars">, scn?: ScnFull | null) =>
  snap.stars.length
    ? snap.stars.map((s) => ({
        id: s.id,
        name: s.name,
        x: s.x,
        y: s.y,
        z: s.z,
        planetIds: s.planetIds,
      }))
    : (scn?.stars ?? []).map((s, id) => ({
        id,
        name: s.name,
        x: s.x,
        y: s.y,
        z: s.z,
        planetIds: s.planets.map((_, i) => i),
      }));
// world -> map units (0..1 with a 5% margin, uniform scale, z centred): the one frame stars and fleets share
const frame = (base: ReturnType<typeof baseStars>) => {
  const min = (f: (s: (typeof base)[0]) => number) => Math.min(...base.map(f));
  const max = (f: (s: (typeof base)[0]) => number) => Math.max(...base.map(f));
  const x0 = min((s) => s.x),
    y0 = min((s) => s.y),
    z0 = min((s) => s.z);
  const span = Math.max(max((s) => s.x) - x0, max((s) => s.y) - y0, max((s) => s.z) - z0, 1);
  return { x0, y0, k: 0.9 / span, zmid: (max((s) => s.z) + z0) / 2 };
};
const raceNames = (snap: Pick<Snapshot, "scenario">, scn?: ScnFull | null): readonly string[] => {
  const known = (l: readonly string[]) => l.length > 0 && l.every((r) => EMPIRE_RACES.includes(r));
  return [snap.scenario?.races ?? [], (scn?.races ?? []).map((r) => r.name)].find(known) ?? EMPIRE_RACES;
};
export const toFleets = (snap: Pick<Snapshot, "stars" | "scenario" | "fleets">, scn?: ScnFull | null): FleetMark[] => {
  const base = baseStars(snap, scn);
  if (!base.length || !snap.fleets?.length) {
    return [];
  }
  const { x0, y0, k, zmid } = frame(base);
  // fleet.owner indexes the race list; a native save's header lists codes ("HUMAN"), not the race names the star map colours by, so those fall back to the scenario's names, then the native slot order
  const races = raceNames(snap, scn);
  return snap.fleets.map((f) => ({
    id: f.id,
    owner: races[f.owner] ?? "",
    icon: f.icon,
    starId: f.starId,
    destStarId: f.destStarId,
    name: f.name,
    shipCount: f.shipCount,
    ships: f.ships,
    moving: f.moving,
    routeStarIds: f.routeStarIds,
    etaSteps: f.etaSteps,
    etaStepsTotal: f.etaStepsTotal,
    speed: f.speed,
    range: f.range,
    hullClass: f.hullClass,
    model: f.model,
    designSpeed: f.designSpeed,
    fuelTank: f.fuelTank,
    fuelReserve: f.fuelReserve,
    colony: f.colony,
    hulls: f.hulls,
    topDesign: f.topDesign,
    colonyShips: f.colonyShips,
    troopShips: f.troopShips,
    satellites: f.satellites,
    troops: f.troops,
    cards: f.cards,
    auto: f.auto,
    idleReason: f.idleReason,
    idleStar: f.idleStar,
    x: 0.05 + (f.x - x0) * k,
    y: 0.05 + (f.y - y0) * k,
    z: (f.z - zmid) * k,
  }));
};

// map units per scenario unit (0: no stars)
export const mapUnitOf = (snap: Snapshot, scn?: ScnFull | null): number => {
  const base = baseStars(snap, scn);
  return base.length ? frame(base).k : 0;
};

export const toSystems = (snap: Snapshot, scn?: ScnFull | null, race?: string): StarSystem[] => {
  const base = baseStars(snap, scn);
  if (!base.length) {
    return [];
  }
  const { x0, y0, k, zmid } = frame(base);
  const mine = race ?? scn?.playerRace ?? "";
  const races = raceNames(snap, scn);
  const known = new Set(snap.knownStars ?? []);
  const econBy = new Map(
    (snap.planets ?? []).filter((p) => p.econ).map((p) => [p.id, { id: p.id, name: p.name, econ: p.econ! }]),
  );
  return base.map((s) => {
    const sc = scn && scn.stars.length === base.length ? scn.stars[s.id] : undefined;
    const [colour = "", sizeWord = ""] = (sc?.type ?? "").split(/\s+/);
    // the scenario file only knows the start owners: a planet taken since (colonized, invaded) shows the owner the economy holds now
    const planetList = sc?.planets.map((p, i) => {
      const live = econBy.get(s.planetIds[i])?.econ.empire;
      let owner = p.owner;
      if (live !== undefined) {
        owner = live === 9 ? NEUTRAL : (races[live] ?? p.owner);
      }
      return { id: s.planetIds[i], type: p.type, n: p.n, owner, home: owner === mine && mine !== "" };
    });
    const owner = planetList?.find((p) => p.owner !== NEUTRAL)?.owner ?? "";
    return {
      id: s.id,
      name: s.name,
      x: 0.05 + (s.x - x0) * k,
      y: 0.05 + (s.y - y0) * k,
      z: (s.z - zmid) * k,
      owner: owner || "Free",
      planets: s.planetIds.length,
      pop: "0",
      note: "",
      planetIds: s.planetIds,
      planetEcon: s.planetIds.flatMap((id) => econBy.get(id) ?? []),
      ...(sc && {
        kind: Math.max(0, COLOURS.indexOf(colour)),
        sizeClass: Math.max(0, SIZE_WORDS.indexOf(sizeWord)),
        starType: sc.type,
        body: BODY[colour] ?? "#ffffff",
        size: SIZE[Math.max(0, SIZE_WORDS.indexOf(sizeWord))],
        explored: mine !== "" && (sc.visited.includes(mine) || known.has(s.id) || !!planetList?.some((p) => p.home)), // explored = the player's faction is in the star's `visited` list (race names as in the scenario), or he owns a planet here (PEPTIDE lists nobody as visited: without this his own home star would show as unexplored, owner and home mark hidden, 0 own planets)
        visitedBy: sc.visited,
        planetList,
        home: !!planetList?.some((p) => p.home),
      }),
    };
  });
};

const b64decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const applyExtraPlanets0 = (s: ScnFull | null, extra: SavedState["extraPlanets"]) =>
  s ? applyExtraPlanets(s, extra) : s;
const readScene = (bytes: Uint8Array): ScnFull | null => {
  try {
    return parseScenarioFull(bytes);
  } catch {
    return null;
  }
};

// YYYY-MM-DD of the snapshot's game date ("" when the engine has none)
export const fmtDate = (d?: { year: number; month: number; day: number }) =>
  d ? `${String(d.year).padStart(4, "0")}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : "";

/** The journal entries did not change since the last publish (an entry's id fixes its text; its read flag and click targets can change): the store keeps the old array, so the journal does not render again. */
const sameEvents = (a: readonly EventView[], b: readonly EventView[]): boolean =>
  a.length === b.length &&
  a.every((x, i) => x.id === b[i].id && x.read === b[i].read && x.starId === b[i].starId && x.fleetId === b[i].fleetId);

export const NO_ECONOMY = "Economy is not implemented for this scenario yet"; // i18n key

const describeEffect = (e: Extract<CommandResult, { ok: true }>["effects"][number]): string => {
  if (e.type === "planetOutput") {
    return JSON.stringify(e.values);
  }
  if (e.type === "economyTick") {
    return `tick: ${e.planetIds.length} planets`;
  }
  if (e.type === "techAvailable") {
    return `tech available: ${e.techId}`;
  }
  return e.text;
};

export const describeResult = (r: CommandResult): string => {
  if (r.ok) {
    return r.effects.map(describeEffect).join("; ") || "ok";
  }
  if (r.error.code === "no-economy") {
    return NO_ECONOMY;
  }
  return `${r.error.code}: ${r.error.message}`;
};

export function createHost(over: Partial<HostDeps> = {}) {
  const d: HostDeps = { ...defaultDeps(), ...over };
  // Console debugging: `rt.state` is the store, `rt.engine` the engine, `rt.snapshot()` its snapshot, `rt.galaxy()` the AI galaxy, `rt.talk(race)` sends talkTo.
  const exposeDebug = (e: Engine): void => {
    Object.assign(globalThis, {
      rt: {
        get state() {
          return useGame.getState();
        },
        engine: e,
        snapshot: () => e.snapshot(),
        galaxy: () => e.debugGalaxy?.(),
        talk: (race: number) => {
          const r = e.dispatch({ type: "talkTo", race });
          publish(); // the same path as the Start conversation button: the store gets the dialog
          return r;
        },
      },
    });
  };
  let engine: Engine | null = null;
  let scenarioFile = "";
  let scene: ScnFull | null = null;
  let raceName = "";
  let levelCode = "NORM";
  let startStar: number | null = null; // the star the game began on: fixed once, so that owning a planet elsewhere (or losing one) does not move the map's home and reset the camera
  let saving: Promise<void> = Promise.resolve();
  let homeSlot: number | null = null; // the save slot this game occupies (picked at New game, or the slot it was last saved to / loaded from): every autosave writes into it too
  const set = (p: Partial<ReturnType<typeof useGame.getState>>) => useGame.setState(p); // lazy: store.ts and this file import each other

  const publish = () => {
    if (!engine) {
      return;
    }
    const snap = engine.snapshot();
    const tunnels: Tunnel[] = scene?.tunnels ?? [];
    const systems = toSystems(snap, scene, raceName);
    startStar ??= systems.find((s) => s.home)?.id ?? null;
    set({
      systems,
      fleetUpkeep: snap.fleetUpkeep ? { rate: snap.fleetUpkeep, change: snap.fleetUpkeepChange ?? [] } : null,
      startStarId: startStar,
      mapUnit: mapUnitOf(snap, scene),
      fleets: toFleets(snap, scene),
      relics: snap.relics,
      scoreDeadline: fmtDate(snap.scoreDeadline),
      scoreTarget: snap.scoreTarget,
      raceScores: snap.raceScores,
      research: snap.research,
      ...(snap.research
        ? {
            techLocks: [...snap.research.locks],
            techAllocation: snap.research.share,
          }
        : {}),
      ...(snap.clock ? { paused: snap.clock.paused, speedStep: snap.clock.speed } : {}),
      tunnels,
      diplomacy: snap.diplomacy ?? null,
      dialog: snap.dialog ?? null,
      victory: snap.victory,
      victorySummary: snap.victorySummary,
      gameOver: snap.gameOver ?? null,
      notifications: snap.notifications ?? {},
      events: sameEvents(useGame.getState().events, snap.events ?? [])
        ? useGame.getState().events
        : (snap.events ?? []),
      mergedRaces: snap.mergedRaces ?? [],
      playerDesigns: snap.playerDesigns ?? [],
      hiddenStockDesigns: snap.hiddenStockDesigns ?? [],
      pausedByEvent: snap.pausedByEvent ?? null,
      playerRace: raceName || scene?.playerRace || "",
      revision: snap.revision,
      date: fmtDate(snap.date),
      scenarioName: snap.scenario.en || scenarioFile,
      scenarioFile,
    });
    openPendingBattle();
  };
  // A battle the turn parked (Engine.pendingBattle) opens the battle screen; its Continue sends the result back as the battleResult command (the engine applies the losses and the clock may run again).
  const openPendingBattle = () => {
    const session = engine?.pendingBattle?.() ?? null;
    if (!session || useGame.getState().battle === session) {
      return;
    }
    void autosave(true); // the autosave is made just before the fight (it keeps the fight's setup: a load starts it again) and not during it
    game.openBattle(session, (result) => {
      if (!engine) {
        return;
      }
      const r = engine.dispatch({ type: "battleResult", result });
      set({
        lastCommand: {
          type: "battleResult",
          ok: r.ok,
          text: describeResult(r),
          revision: r.revision,
        },
      });
      publish();
      if (r.ok) {
        void autosave();
      }
    });
  };
  // Research sliders send a command on every move of a drag: only the research part of the store is refreshed (not systems / fleets).
  const LIVE = new Set<string>(["setScientistShare", "setDisciplineShare", "setTechWeight", "setTechShare"]);
  const publishResearch = () => {
    if (!engine) {
      return;
    }
    const snap = engine.snapshot();
    set({
      relics: snap.relics,
      scoreDeadline: fmtDate(snap.scoreDeadline),
      scoreTarget: snap.scoreTarget,
      raceScores: snap.raceScores,
      research: snap.research,
      ...(snap.research
        ? {
            techLocks: [...snap.research.locks],
            techAllocation: snap.research.share,
          }
        : {}),
      revision: snap.revision,
    });
  };
  // A slot just written: its date shows in the menu at once.
  const showSlot = (info?: { n: number; date: string | null }) =>
    info && useGame.setState((g) => ({ slots: g.slots.map((x) => (x.n === info.n ? info : x)) }));
  // Autosave after a committed command; writes queue one after the other, a failed write is reported and leaves the previous save in place.
  // While a battle is waiting or being fought there is no autosave (the one made as it opened stays), unless `atBattle`: that one, as the battle opens.
  // While a conversation is open there is none either: the script VM is mid-run, so the save would carry no state snapshot, only the command log, whose
  // replay is refused at the open conversation ("replay failed"). The save made before it stays; answering it saves again.
  let unsaved = false; // a committed command since the last autosave
  const savePayload = (state: SavedState) => ({
    engine: state, scenarioFile, race: raceName, level: levelCode, view: mapState.view,
    gameRules: useGame.getState().gameRules,
  });
  const autosave = (atBattle = false) => {
    if (!engine || engine.dialogOpen?.() || (!atBattle && engine.pendingBattle?.())) {
      return saving;
    }
    const state = engine.save();
    unsaved = false;
    const slot = homeSlot;
    const meta = { scenario: scenarioFile, revision: state.revision, ...(slot ? { slot } : {}) };
    const payload = savePayload(state);
    saving = saving.then(() =>
      d.persist
        .saveAuto(payload, meta)
        .then(() => (slot ? d.persist.saveSlot(slot, payload, undefined, meta).then(showSlot) : undefined))
        .then(
          () => void set({ saveError: null }),
          (e) => void set({ saveError: String(e?.message ?? e) }),
        ),
    );
    return saving;
  };
  // The game clock: while the engine is not paused, run advanceTick at clock.ticksPerSecond / 10 (a month per command). The timer wakes every 50 ms; a long gap
  // (background tab, suspended laptop) is cut to MAX_CATCHUP ticks so the game does not burst. One publish per wake, autosave at most once every AUTOSAVE_MS (the encode of a big world is the costliest thing the clock does); a hidden tab or a closing page saves at once.
  // How often the screen follows the clock, in steps: every step on the 4 slowest settings (3 days), twice a month on the 5th, once a month from the 6th on.
  const publishEvery = (speed: number) => {
    if (speed <= 3) {
      return 1;
    }
    if (speed === 4) {
      return 5;
    }
    return 10;
  };
  const AUTOSAVE_MS = 60_000;
  // pagehide and visibilitychange can arrive in either order during navigation.
  let savedOnLeave = false;
  const saveOnLeave = () => {
    if (engine && (!savedOnLeave || unsaved)) {
      void autosave();
      savedOnLeave = true;
    }
  };
  const flushOnLeave = () => {
    if (document.visibilityState === "visible") {
      savedOnLeave = false;
    } else {
      saveOnLeave();
    }
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", flushOnLeave);
    addEventListener("pagehide", saveOnLeave);
    addEventListener("pageshow", () => {
      savedOnLeave = false;
    });
  }
  const TICK_MS = 50,
    MAX_CATCHUP = 80,
    TICKS_PER_MONTH = 10; // ticksPerSecond counts native steps (3 game days each); the clock dispatches one advanceStep per step so the date moves every 3 days (a whole month = 10 steps)
  let timer: ReturnType<typeof setInterval> | null = null;
  let last = 0,
    owed = 0,
    lastSave = 0;
  const stopClock = () => {
    if (timer != null) {
      clearInterval(timer);
    }
    timer = null;
  };
  const startClock = () => {
    stopClock();
    last = Date.now();
    owed = 0;
    timer = setInterval(() => {
      const now = Date.now(),
        dt = now - last;
      last = now;
      const clock = engine ? (engine.clock?.() ?? engine.snapshot().clock) : undefined;
      const dialogOpen = () => engine?.dialogOpen?.() ?? !!engine?.snapshot().dialog;
      if (!engine || !clock || clock.paused || dialogOpen() || engine.pendingBattle?.()) {
        owed = 0;
        if (unsaved && now - lastSave >= AUTOSAVE_MS) {
          lastSave = now;
          void autosave(); // orders given while paused (autosave itself skips an open conversation or battle)
        }
        return;
      }
      owed = Math.min(MAX_CATCHUP, owed + (dt / 1000) * clock.ticksPerSecond);
      const n = Math.floor(owed);
      if (n < 1) {
        return;
      }
      owed -= n;
      let ok = 0,
        due = false;
      const every = publishEvery(clock.speed);
      let opened = false;
      for (let i = 0; i < n; i++) {
        if (!engine.dispatch({ type: "advanceStep" }).ok) {
          continue;
        }
        savedOnLeave = false;
        ok++;
        if (++stepsSinceMonth % every === 0) {
          due = true;
        }
        if (dialogOpen() || engine.pendingBattle?.()) {
          opened = true;
          break;
        } // a script opened a conversation: the clock stops here until the player answers (native 0044ef60 blocks the game)
        if (stepsSinceMonth < TICKS_PER_MONTH) {
          continue;
        }
        stepsSinceMonth = 0;
        if (useGame.getState().gameRules?.attitudeRecovery) {
          engine.dispatch({ type: "recoverAttitudes" });
        }
        syncRules();
        // first-contact check every CONTACT_CHECK_MONTHS advanced months
        if (++sinceContactCheck >= CONTACT_CHECK_MONTHS) {
          sinceContactCheck = 0;
          engine.dispatch({ type: "checkContacts" });
        }
      }
      if (opened) {
        owed = 0;
        publish();
        return;
      }
      // a fleet in flight makes the screen follow at every wake (20 a second), so its icon moves smoothly even at the fast speeds
      const flying =
        !due &&
        ok > 0 &&
        (engine.fleetInFlight?.() ?? engine.snapshot().fleets.some((f) => f.destStarId != null && f.starId == null));
      if (!ok || (!due && !flying)) {
        return;
      } // the game runs every step, the screen follows at publishEvery(speed) steps
      const { screen, settings } = useGame.getState();
      // "Follow clock in planet/tech screens" off: those two screens keep the numbers they opened with while the clock runs
      if (settings.followClock || (screen !== "economy" && screen !== "tech")) {
        publish();
      }
      if (now - lastSave >= AUTOSAVE_MS) {
        lastSave = now;
        void autosave();
      }
    }, TICK_MS);
  };
  const CONTACT_CHECK_MONTHS = 4;
  /** The "Scientific exchange" and "Separate Colonist ships on creation" settings go to the engine as commands (so a replay of the save repeats them); only when the engine's rule differs from the setting. */
  const syncRules = () => {
    if (!engine) {
      return;
    }
    const { gameRules, settings } = useGame.getState();
    const { scientificExchange } = gameRules ?? settings;
    const { separateColonyFleets } = settings;
    const snap = engine.rules?.() ?? engine.snapshot();
    if (!!snap.scientificExchange !== scientificExchange) {
      engine.dispatch({ type: "setScientificExchange", on: scientificExchange });
    }
    if (!!snap.separateColonyFleets !== separateColonyFleets) {
      engine.dispatch({ type: "setSeparateColonyFleets", on: separateColonyFleets });
    }
  };
  let sinceContactCheck = 0; // advanced months since the last checkContacts
  let stepsSinceMonth = 0; // advanced steps since the last full month of the clock
  const adopt = (
    e: Engine,
    file: string,
    bytes: Uint8Array | null,
    race: string,
    level = "NORM",
    gameRules: GameRules = defaultGameRules(),
    extra?: SavedState["extraPlanets"],
    view?: Cam,
  ) => {
    savedOnLeave = false;
    engine = e;
    if (import.meta.env.DEV) {
      exposeDebug(e);
    }
    sinceContactCheck = 0;
    set({ gameRules });
    syncRules();
    resetMapState(); // a new / loaded game starts with a fresh map view
    startStar = null;
    startClock();
    scenarioFile = file;
    scene = bytes ? applyExtraPlanets0(readScene(bytes), extra) : null;
    raceName = race;
    levelCode = level;
    set({
      running: { scenario: file, race: raceCode(race), level },
      inGame: true,
      engineError: null,
      lastCommand: null,
    });
    publish();
    if (view) {
      // the saved map camera: the map takes it as kept, because it was centred on this game's starting star
      mapState.view = view;
      mapState.star = toSystems(e.snapshot(), scene, raceName).find((x) => x.home)?.id ?? null;
    }
  };

  return {
    /** New game: fetch the scenario's bytes, start an engine on them. Resolves true on success. */
    /** The custom-difficulty form's starting values for a scenario: per-race AI defaults and the designs the races would start with. */
    async previewAiSetup(a: { scenario: string; race?: string; level?: string }): Promise<AiSetupPreview> {
      const bytes = await d.fetchScenario(a.scenario);
      await loadScriptData().catch(() => {});
      return previewAiSetup(bytes, {
        playerRace: (a.race && RACE_NAME[a.race]) || undefined,
        aiSkill: AI_SKILL[a.level ?? "NORM"] ?? 1,
      });
    },
    async newGame(a: {
      scenario: string;
      race?: string;
      level?: string;
      seed?: number;
      aiTuning?: AiTuning;
      aiDesigns?: AiDesigns;
      gameRules?: GameRules;
      revealRelics?: boolean;
      scoreTarget?: number;
      scoreDeadline?: number; // absolute game tick
      winConditions?: WinCondition[];
      slot?: number; // the save slot the new game occupies
    }) {
      homeSlot = a.slot ?? null;
      set({
        engineError: null,
        systems: [],
        revision: null,
        lastCommand: null,
      });
      try {
        const bytes = await d.fetchScenario(a.scenario);
        await loadScriptData().catch(() => {}); // the scripts are optional: without them the AI uses its native defaults
        adopt(
          d.engine.createEngine({
            scenario: bytes,
            seed: a.seed ?? d.seed(),
            newGameTick: true,
            ai: true,
            aiSkill: AI_SKILL[a.level ?? "NORM"] ?? 1,
            aiTuning: a.aiTuning,
            aiDesigns: a.aiDesigns,
            revealRelics: a.revealRelics,
            scoreTarget: a.scoreTarget,
            scoreDeadline: a.scoreDeadline,
            winConditions: a.winConditions,
            playerRace: (a.race && RACE_NAME[a.race]) || undefined,
          }),
          a.scenario,
          bytes,
          (a.race && RACE_NAME[a.race]) || "",
          a.level || "NORM",
          a.gameRules,
        );
        await autosave();
        return true;
      } catch (e) {
        set({ engineError: String((e as Error)?.message ?? e) });
        return false;
      }
    },
    boardingProblem(fleetId: number) {
      return engine?.boardingProblem?.(fleetId) ?? null;
    },
    /** The context-menu entries of a player fleet (engine.fleetMenu); empty without an engine. */
    fleetMenu(fleetId: number): FleetMenuItem[] {
      return engine?.fleetMenu?.(fleetId) ?? [];
    },
    /** The route a route order to the star would give the fleet (engine.routePreview); null when unreachable. */
    routePreview(fleetId: number, starId: number, safe?: boolean): RoutePreview | null {
      return engine?.routePreview?.(fleetId, starId, safe) ?? null;
    },
    /** All the player's fleets, docked or flying (engine.spaceportFleets). */
    spaceportFleets(planetId: number): FleetTableRow[] {
      return engine?.spaceportFleets?.(planetId) ?? [];
    },
    /** The four economy-screen numbers of a planet with their yearly growth (engine.planetStats). */
    planetStats(planetId: number): PlanetStats | undefined {
      return engine?.planetStats?.(planetId);
    },
    /** The local empire's planets as planet-list rows (engine.planetList); empty without an engine. */
    planetList(sort: PlanetListSort): PlanetListRow[] {
      return engine?.planetList?.(sort) ?? [];
    },
    /** "Project choice" rows of a planet, and the second window of a row (engine.projectMenu / projectChoices). */
    projectMenu(planetId: number): ProjectItem[] {
      return engine?.projectMenu?.(planetId) ?? [];
    },
    projectInfo(planetId: number, item: string): ProjectInfo | null {
      return engine?.projectInfo?.(planetId, item) ?? null;
    },
    /** The floating window of a building kind (native 0042c760) and the text of its "Information" row. */
    buildingMenu(planetId: number, kind: number): BuildingMenuRow[] {
      return engine?.buildingMenu?.(planetId, kind) ?? [];
    },
    buildingInfo(kind: number): BuildingInfo | null {
      return engine?.buildingInfo?.(kind) ?? null;
    },
    planetBuildings(planetId: number): PlanetBuildings | null {
      return engine?.planetBuildings?.(planetId) ?? null;
    },
    planetQueue(planetId: number): QueueRow[] {
      return engine?.planetQueue?.(planetId) ?? [];
    },
    projectChoices(planetId: number, item: string): ProjectItem[] {
      return engine?.projectChoices?.(planetId, item) ?? [];
    },
    /** The spaceport pickers of a planet: its resources, or with `resource` the destination planets (engine.spaceportMenu). */
    spaceportMenu(planetId: number, resource?: number): SpaceportRow[] {
      return engine?.spaceportMenu?.(planetId, resource) ?? [];
    },
    /** The planets of the fleet's star the planet dialog offers for a colonize / land order (engine.fleetSlots). */
    fleetSlots(fleetId: number, order: "colonize" | "landColonists" | "landTroops"): number[] {
      return engine?.fleetSlots?.(fleetId, order) ?? [];
    },
    /** Run a command on the engine; the result and the new snapshot reach the store. A committed one is not saved at once (encoding a big world takes
     *  a noticeable moment, and pause / speed / order clicks come often): it marks the game unsaved for the clock's next autosave. */
    dispatch(cmd: Command): CommandResult | null {
      if (!engine) {
        return null;
      }
      const r = engine.dispatch(cmd);
      set({
        lastCommand: {
          type: cmd.type,
          ok: r.ok,
          text: describeResult(r),
          revision: r.revision,
        },
      });
      if (r.ok) {
        if (LIVE.has(cmd.type)) {
          publishResearch();
        } else if (
          cmd.type === "fleetOrder" &&
          (cmd.order === "route" || cmd.order === "cancelRoute") &&
          engine.fleetMap &&
          useGame.getState().revision === r.revision - 1
        ) {
          // A skipped clock update leaves a revision gap and needs a full publish.
          set({ fleets: toFleets(engine.fleetMap(), scene), revision: r.revision });
        } else {
          publish();
        }
        unsaved = true; // saved by the clock at most once every AUTOSAVE_MS (also while paused), when the tab is hidden or the page closes, not on every click
      }
      return r;
    },
    /** Restore the autosave (after a reload, or Continue). False when there is none or it cannot be read. */
    async restore() {
      try {
        const rec = await d.persist.loadAuto();
        if (!rec) {
          return false;
        } // a record of another version is still tried: the engine loads what it can (restoreEngine)
        const p = rec.payload as {
          engine: SavedState;
          scenarioFile: string;
          race?: string;
          level?: string;
          view?: Cam;
          gameRules?: GameRules;
        };
        await loadScriptData().catch(() => {}); // the replay must run with the same AI scripts as the saved game: without them it diverges and the races do not talk
        const e = d.engine.restoreEngine(p.engine);
        adopt(e, p.scenarioFile, b64decode(p.engine.scenario), p.race ?? "", p.level, p.gameRules, e.save().extraPlanets, p.view);
        homeSlot = rec.meta?.slot ?? null;
        return true;
      } catch (e) {
        set({ engineError: String((e as Error)?.message ?? e) });
        return false;
      }
    },
    /** Slot save / load (the same record format as the autosave). */
    async saveToSlot(n: number) {
      if (!engine) {
        return false;
      }
      if (engine.dialogOpen?.()) {
        set({ saveError: "A conversation is open: answer it first, then save" }); // such a save could not be loaded (see autosave)
        return false;
      }
      const state = engine.save();
      try {
        homeSlot = n; // the game now lives in this slot: later autosaves go there
        await d.persist.saveSlot(
          n,
          savePayload(state),
          undefined,
          {
            scenario: scenarioFile,
            revision: state.revision,
            slot: n,
          },
        );
        set({ saveError: null });
        return true;
      } catch (e) {
        set({ saveError: String((e as Error)?.message ?? e) });
        return false;
      }
    },
    activeSlot: () => homeSlot,
    async loadFromSlot(n: number) {
      try {
        const rec = await d.persist.loadSlotRecord(n);
        if (!rec) {
          throw new Error("This slot is empty");
        }
        const p = rec.payload as {
          engine?: SavedState;
          scenarioFile: string;
          race?: string;
          level?: string;
          view?: Cam;
          gameRules?: GameRules;
        };
        if (!p.engine) {
          throw new Error("This save cannot be read");
        }
        await loadScriptData().catch(() => {}); // the replay must run with the same AI scripts as the saved game: without them it diverges and the races do not talk
        const e = d.engine.restoreEngine(p.engine);
        adopt(e, p.scenarioFile, b64decode(p.engine.scenario), p.race ?? "", p.level, p.gameRules, e.save().extraPlanets, p.view);
        homeSlot = n; // a loaded game goes on in its slot
        await autosave();
        return true;
      } catch (e) {
        set({ engineError: String((e as Error)?.message ?? e) }); // the game in progress (if any) stays as it was
        return false;
      }
    },
    surrender() {
      if (!engine) return;
      const { victorySummary } = engine.snapshot({ includeSummary: true });
      stopClock();
      set({ gameOver: "failure", victory: undefined, victorySummary });
    },
    /** Terminate Game: drop the engine and the autosave (after queued writes, so none can bring the game back); the store goes back to the title state. */
    async terminate() {
      stopClock();
      homeSlot = null;
      resetMapState();
      startStar = null;
      engine = null;
      scene = null;
      scenarioFile = "";
      raceName = "";
      levelCode = "NORM";
      set({
        running: null,
        gameRules: null,
        slotsMode: null,
        inGame: false,
        systems: [],
        fleetUpkeep: null,
        fleets: [],
        research: undefined,
        tunnels: [],
        revision: null,
        date: "",
        lastCommand: null,
        engineError: null,
        scenarioName: "",
        scenarioFile: "",
        startStarId: null,
        mapUnit: 0,
        mergedRaces: [],
        playerDesigns: [],
        hiddenStockDesigns: [],
        playerRace: "",
        paused: true,
        speedStep: 3,
      });
      await saving;
      await d.persist.clearAuto();
    },
    /** For tests: wait until queued autosaves have finished. */
    flush: () => (unsaved ? autosave() : saving),
    hasEngine: () => engine !== null,
  };
}

export const host = createHost();
