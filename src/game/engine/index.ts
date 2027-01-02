import { scoreReference } from "./score";
import { recordEmpires } from "./empireHistory";
import { revealGate } from "./tomorrowGate";
import { DEFAULT_WIN_CONDITIONS } from "./winConditions";
import { initMergers } from "./mergers";
export type * from "./types";
import { intersects } from "./ai/empireSet";
import { partnerBonus } from "./scientificExchange";
import { parseScenarioFull } from "../scenarios/scenarioFull";
import type { ResearchView, GameDate, PlanetView, StarView } from "./types";
import { MsvcRng } from "./rng";
import { economyBase } from "./economy/economyBase";
import { tickEconomy, type TickEconomyOpts } from "./economy/tick";
import { dumpPlanet, loadPlanet, loadPlannerData, loadTables } from "./economy/state";
import { configureAcademy } from "./economy/planner";
import { INCOME_WINDOW_MONTHS, type EconPlanet, type TickOutTables } from "./economy/tickOutput";
import { repairShips } from "./economy/repairs";
import { localFleetUpkeep } from "./economy/fleetUpkeep";
import { StepTable } from "./ai/step";
import { applyBars, barsFromScientists, DEFAULT_WEIGHT, DISCIPLINES, isApplied, stopFinishedResearch, TECH_TREE } from "./research";
import { genExtraPlanet } from "./economy/extraPlanets";
import { Diplomacy } from "./diplomacy";
import { buildScenarioEconomy, localEmpireOf } from "./economy/scenarioEconomy";
import { EMPIRE_RACES } from "./races";
import { PLANET_TYPE } from "./nativeWords";
import type { AiSkill, EconSnapshot, Command, CommandResult, Engine, EngineInit, SavedState } from "./types";
import type { EngineCtx } from "./context";
import { startAi } from "./aiSetup";
import { refreshFleetOwnership } from "./ai/fleetops";
import { placeRelics } from "./relics";
import { buildGalaxy } from "./ai/galaxy";
import type { Galaxy } from "./ai/model";
import { dispatchCommand } from "./commands";
import { announceBuilding } from "./economy/announce";
import { barsOf } from "./commands/research";
import { planetViews } from "./views/planetViews";
import { fleetMenus } from "./views/fleetMenus";
import { buildSnapshot, clockView, liveFleets } from "./views/snapshot";
import { canSnapshot, dumpState, loadState, SNAPSHOT_VERSION } from "./snapshot/state";
import { parseInstalledScript } from "./ai/vmhost";

const b64 = {
  enc: (b: Uint8Array) => {
    let s = "";
    for (let i = 0; i < b.length; i += 0x8000) {
      s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    }
    return btoa(s);
  },
  dec: (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
};

/** The research state of a bundled snapshot: bars from the scientists, total scientists from core / share. */
function initResearch(r: ResearchView): ResearchView {
  const out: ResearchView = {
    ...structuredClone(r),
    locks: r.locks ?? [false, false, false, false],
  } as ResearchView;
  const s = DISCIPLINES.map((d) => out.disciplines[d].scientists);
  const core = s.reduce((a, b) => a + b, 0);
  out.disciplineShares = DISCIPLINES.map(() => 0.25); // a new game starts with equal core bars
  out.startDisciplineShares = [...out.disciplineShares];
  for (const [id, t] of Object.entries(out.techs)) {
    if (!(DISCIPLINES as readonly string[]).includes(id)) {
      t.weight = t.open && isApplied(id) ? DEFAULT_WEIGHT : 0; // and equal quotas for the open applied techs (a tech opened later gets the average, see unlockTechs)
    }
  }
  out.scientistsTotal ??= out.share > 0 ? Math.round(core / out.share) : core;
  stopFinishedResearch(out, TECH_TREE);
  const openApplied = Object.entries(out.techs).filter(([id, t]) => t.open && t.weight > 0 && isApplied(id)).length;
  out.startShare = openApplied > 0 ? 1 / openApplied : 0;
  applyBars(
    out,
    out.disciplineShares.map((x) => Math.round(x * 10000)),
    out.scientistsTotal,
  ); // start state: scientists = core exactly
  return out;
}

/** Gives every star of the galaxy its planets (ids = file order), then the web-only extra planets appended so no file planet id moves. Returns the extras' types by planet id. */
function registerPlanets(galaxy: Galaxy, scn: ReturnType<typeof parseScenarioFull>, init: EngineInit) {
  let next = 0;
  scn.stars.forEach((st, id) => {
    galaxy.stars[id].planets = st.planets.map((p) => ({
      id: next++,
      type: p.type,
    }));
  });
  const baseCount = next;
  const extraOf = new Map<number, { type: string }>();
  for (const x of init.extraPlanets ?? []) {
    const star = galaxy.stars.find((q) => q.name === x.star);
    if (!star) {
      continue;
    }
    const type = x.type ?? PLANET_TYPE.normal;
    star.planets.push({ id: next, type });
    extraOf.set(next++, { type });
  }
  return { baseCount, extraOf };
}

/** The UI lists are read-only views of the galaxy records (RT-188): star and planet identity come from Star.planets. */
const starViewsOf = (galaxy: Galaxy): StarView[] =>
  galaxy.stars.map((s) => ({
    id: s.id,
    name: s.name,
    x: s.x,
    y: s.y,
    z: s.z,
    planetIds: s.planets.map((p) => p.id),
  }));
const planetViewsOf = (galaxy: Galaxy): PlanetView[] =>
  galaxy.stars
    .flatMap((s) => s.planets.map((p) => ({ id: p.id, starId: s.id, name: p.type })))
    .sort((a, b) => a.id - b.id);

// Stage 0 step 2: stars and planets come from the full scenario reader (ids = file order). The start economy is passed in (init.economy)
// or constructed from the file (buildScenarioEconomy). Commands are rejected with
// "no-economy" only when the caller passes economy:false or the derived economy comes out empty (no planets).
export function createEngine(init: EngineInit): Engine {
  const scn = parseScenarioFull(init.scenario);
  const header = scn.header;
  const R = init.restore;
  const committed: Command[] = R ? [...R.commands] : [];
  // economy state: planets by file planet id (matched to the snapshot by star index + slot), tables, prov totals
  // the caller's economy (a save's) is used as given; without one the start economy is constructed from the file
  // (economy/scenarioEconomy.ts). The constructed one is not stored in a save: a restore rebuilds it from seed + playerRace
  const generated =
    init.economy === undefined ? buildScenarioEconomy(scn, economyBase, init.playerRace, init.seed) : undefined;
  const econ: EconSnapshot | undefined = init.economy === false ? undefined : (init.economy ?? generated);
  // research settings are state the commands change: a private deep copy of the bundled initial state
  const savedEconomy = () => {
    if (generated) {
      return { playerRace: init.playerRace };
    }
    if (econ) {
      return { economy: econ };
    }
    return init.economy === false ? { economy: false as const } : {};
  };
  const fresh = (): { research: ResearchView | undefined; tables: TickOutTables | null } => ({
    research: econ?.research ? initResearch(econ.research) : undefined,
    tables: econ ? loadTables(econ) : null,
  });
  const { research, tables } = R ? { research: R.research, tables: R.tables } : fresh();
  const plannerData = econ ? loadPlannerData(econ) : undefined;
  const extraRng = new MsvcRng((init.seed ^ 0x5017) >>> 0); // private stream: the main rng is untouched
  const localEmpire = econ?.localEmpire ?? localEmpireOf(scn, init.playerRace, 6);
  // The one native-layout galaxy of this engine: stars, links, fleets and (below) the planet array exist whether or not the AI runs (RT-188).
  const galaxy = R ? R.galaxy : buildGalaxy(scn, init.fleets ?? [], localEmpire);
  if (R) {
    // Older saves kept the previous empire in the owner set after a scripted transfer.
    for (const fleet of galaxy.fleets) {
      if (fleet.groups.length && (!(fleet.owners instanceof Set) || !fleet.owners.has(fleet.owner))) {
        refreshFleetOwnership(fleet);
      }
    }
  }
  const diplomacy = new Diplomacy(scn.races, localEmpire, galaxy.races); // a view of the galaxy's race table (DAT_00608c80): one set of rows
  diplomacy.now = () => galaxy.messages.tick; // a joint-research agreement is stamped with the tick it is signed
  const { baseCount, extraOf } = R
    ? { baseCount: 0, extraOf: new Map<number, { type: string }>() }
    : registerPlanets(galaxy, scn, init);
  const stars = starViewsOf(galaxy);
  const planets = planetViewsOf(galaxy);
  const econPlanets: (EconPlanet | undefined)[] = R
    ? R.econPlanets
    : planets.map((p) => {
        if (!econ || !tables) {
          return undefined;
        }
        if (p.id >= baseCount) {
          return genExtraPlanet(econ, tables, extraRng, extraOf.get(p.id)!.type);
        }
        const slot = stars[p.starId].planetIds.indexOf(p.id);
        const j = econ.planets.find((q) => q.star === p.starId && q.slot === slot);
        return j ? loadPlanet(j) : undefined;
      });
  // native order of the planet array: the dump's `index` (reverse star order), the balance phase scans planets in this order
  for (const p of R ? [] : planets) {
    const e = econPlanets[p.id];
    if (!e) {
      continue;
    }
    const slot = stars[p.starId].planetIds.indexOf(p.id);
    e.planetId = p.id;
    e.nativeIndex = econ?.planets.find((q) => q.star === p.starId && q.slot === slot)?.index ?? p.id;
  }
  let nativePlanets: EconPlanet[] = [];
  if (R) {
    nativePlanets = galaxy.planets;
  } else if (econ) {
    nativePlanets = econPlanets
      .filter((e): e is EconPlanet => e !== undefined)
      .sort((a, b) => a.nativeIndex - b.nativeIndex);
  }
  if (plannerData && tables) {
    configureAcademy(plannerData.tables, tables, nativePlanets);
  }
  // game clock: header Time = tick, year offset, ... (see GameDate); the economy tick runs at ticks that are multiples of 10
  const t0 = header.time?.[0] ?? 0;
  if (init.winConditions?.includes("scoreTarget") && (!Number.isSafeInteger(init.scoreTarget) || !(init.scoreTarget! > 0))) {
    throw new Error("Expected a positive integer score target");
  }
  if (init.winConditions?.includes("scoreDeadline") && (!Number.isSafeInteger(init.scoreDeadline) || !(init.scoreDeadline! > t0))) {
    throw new Error("Expected a score deadline after the scenario start");
  }
  const y0 = header.time?.[1] ?? 0;
  const rng = new MsvcRng(init.seed);
  if (R) {
    rng.load(R.rng);
  } else if (econ) {
    rng.skip(econ.rngDraws ?? 0);
  }

  for (const p of R ? [] : planets) {
    const e = econPlanets[p.id];
    if (e) {
      e.star = galaxy.stars[p.starId];
    }
  }
  galaxy.planets = nativePlanets;
  if (!R && (init.winConditions ?? DEFAULT_WIN_CONDITIONS).includes("relics")) {
    placeRelics(galaxy, init.seed, init.revealRelics);
  }
  if (R) {
    diplomacy.load(R.diplomacy);
  }
  const ctx: EngineCtx = {
    init,
    header,
    galaxy,
    stars,
    planets,
    econ,
    tables,
    plannerData,
    research,
    econPlanets,
    nativePlanets,
    diplomacy,
    rng,
    committed,
    steps: new StepTable(),
    commit: (cmd) => {
      ctx.run = null;
      committed.push(cmd);
    },
    refreshTotal: () => {
      if (!research) {
        return;
      }
      const t = nativeScientists();
      if (t === research.scientistsTotal) {
        return;
      }
      research.scientistsTotal = t;
      applyBars(research, barsOf(research), t);
    },
    meetNeighbours: () => {
      // First contact: the original sets knownby (+0xc) from script commands (fn_0044d3a0 cases 0x1c/0x1f/0x20), the trigger is script data,
      // so the engine rule is: an empire that has a planet or a fleet in a star where the local empire has one too has met the local empire.
      ctx.contactChecks++;
      const local = diplomacy.local;
      const present = new Map<number, Set<number>>(); // star -> empires with a planet or a stationary fleet there
      const add = (star: number | null, empire: number): void => {
        if (star != null && empire >= 0 && empire < EMPIRE_RACES.length) {
          present.set(star, (present.get(star) ?? new Set<number>()).add(empire));
        }
      };
      for (const p of planets) {
        const e = econPlanets[p.id];
        add(
          p.starId,
          e
            ? e.empire
            : EMPIRE_RACES.indexOf(scn.stars[p.starId].planets[stars[p.starId].planetIds.indexOf(p.id)]?.owner ?? ""),
        );
      }
      for (const f of liveFleets(ctx)) {
        add(f.starId, f.owner);
      }
      for (const set of present.values()) {
        if (set.has(local)) {
          for (const e of set) {
            if (e !== local) {
              diplomacy.meet(e);
            }
          }
        }
      }
    },
    dateOf: (t): GameDate => ({
      tick: t,
      year: 2030 + y0 + Math.floor(t / 120) - Math.floor(t0 / 120),
      month: (Math.floor(t / 10) % 12) + 1,
      day: (t % 10) * 3 + 1,
    }),
    // The economy screen's planet list and spaceport: the local empire's planets in native array order.
    ownedPlanets: () => (econ ? nativePlanets.filter((p) => p.owner === econ.localEmpire) : []),
    planetLabel: (p) => {
      const st = stars[planets[p.planetId].starId];
      return `${st.name}-${st.planetIds.indexOf(p.planetId) + 1}`;
    },
    aiGalaxy: undefined,
    aiScript: undefined,
    aiWorld: undefined,
    aiContext: undefined,
    battle: { pending: null, queue: [] },
    gameOver: R ? R.scalars.gameOver : null,
    tick: R ? R.scalars.tick : t0,
    revision: R ? R.scalars.revision : (init.revision0 ?? 0), // restore: revision0 keeps the revision of the saved game although the replayed log is shorter
    paused: R ? R.scalars.paused : true,
    speed: R ? R.scalars.speed : 3,
    bonusPlanet: R ? R.scalars.bonusPlanet : undefined,
    fleetUpkeepHistory: [],
    run: null,
    contactChecks: R ? R.scalars.contactChecks : 0,
  };
  // Total scientists, native rule (all names below are ours; the original addresses are in the comments):
  //  - a Laboratory (building type 6; name table at VA 0x4e1b68 runs backwards, 0 Riidium .. 6 Laboratory .. 10 Academy, 11 Colony Complex)
  //    gets a specialist cost node of kind -1 when it is created (FUN_00424db0 case 6, amount DAT_0050aa88[type + empire * 12]).
  //    The Academy reserves workers with a zero-output node; only Laboratories make scientists.
  //  - monthly tick (00425730, tickOutput.ts): planet +0x60 (specialists) = sum of the kind -1 nodes of its paid items, then
  //    ftol(+0xb0 (science modifier) * +0x60) is added to provision total DAT_005e1340[empire * 2] (zeroed each tick) = prov[empire].total.
  //  - FUN_0048dcf0 (scientistsOf): total = own provision total + (largest provision total of an empire that shares research with it (its scientific mask holds this empire, as in ai/science.ts effectiveScientists)) >> 2; with the "Scientific exchange" rule on: the exchange of scientificExchange.ts instead.
  //  - FUN_0048f9f0: core = round(total * share), shown "total - core" is the rest; see research.ts for the bars.
  // With no Laboratory (KING, SAVE1 start) the total is 0: bars keep their stored values, every scientist count is 0, nothing is lost.
  function nativeScientists(): number {
    if (!tables || !econ) {
      return 0;
    }
    const totals = tables.prov.map((p) => p.total);
    return totals[econ.localEmpire] + partnerBonus(galaxy.races, totals, econ.localEmpire, !!galaxy.scientificExchange);
  }

  let finishShip: TickEconomyOpts["finishShip"];
  const runTick = (): number | undefined => {
    if (!tables || !econ) {
      return undefined;
    }
    // DAT_004dd17f is the AI skill of the loaded game (aistate.dat); the planner, the AI's free payment and the stock-pay multiplier all read it.
    const difficulty = ctx.aiGalaxy?.aiSkill ?? plannerData?.difficulty ?? 0;
    if (plannerData) {
      plannerData.difficulty = difficulty;
    }
    ctx.fleetUpkeepHistory.push(localFleetUpkeep(galaxy, econ.localEmpire));
    if (ctx.fleetUpkeepHistory.length > INCOME_WINDOW_MONTHS) {
      ctx.fleetUpkeepHistory.shift();
    }
    tickEconomy(tables, nativePlanets, {
      localEmpire: econ.localEmpire,
      planner: plannerData,
      finishShip,
      enemyAtStar: (p) => {
        const enemies = galaxy.races[p.owner]?.enemies;
        return !!p.star && enemies !== undefined && intersects(p.star.fleetOwners, enemies);
      },
      difficulty,
      fleetUpkeep: { galaxy, localEmpire: econ.localEmpire, difficulty },
      onBuildingBuilt: (p, b) => announceBuilding(galaxy, p, b),
    });
    return undefined;
  };
  // The step table (ai/step.ts): one handler per native call of g_004a0e50. Handlers of ported clusters replace the transitional ones.
  const { steps } = ctx;
  steps.register("0042ccf0", (c) => {
    // g_0042ccf0(phase): only phase 0 does work: one rand() for the random bonus (== 11 mod 100), then a second to pick the planet
    if (c.phase !== 0) {
      return;
    }
    if (c.rng.rand() % 100 === 11) {
      const p = nativePlanets[c.rng.rand() % nativePlanets.length];
      if (p.empire !== 9) {
        p.freeStock = p.freeStock + 111;
        p.population = p.population + 111;
        ctx.bonusPlanet = p.planetId;
      }
    }
    runTick();
    repairShips(galaxy);
  });
  // Oracle replay for engines without the AI (KING economy tests): the rand() draws of 0048bb80 (the AI empires' science model, 0048b310) and the AI driver
  // 0049ffa0 are replayed by count from the native dump: 48 per step (measured on KING), plus the month's residual of EconSnapshot.rngPlan (AI plans)
  // placed before / after the month's bonus draw. The product (init.ai) overrides this handler in wireAi.
  steps.register("0048bb80", (c) => {
    const [pre, post] = econ?.rngPlan?.[Math.ceil(c.tick / 10) - 1] ?? [432, 48];
    let skip = 48;
    if (c.phase === 0) {
      skip = post;
    } else if (c.phase === 1) {
      skip = 48 + (pre - 432);
    }
    c.rng.skip(skip);
  });
  if (init.ai && econ) {
    finishShip = startAi(ctx, galaxy, R && { vm: R.vm, battle: R.battle, battleQueue: R.battleQueue });
  }
  galaxy.scoreReference ??= scoreReference(ctx);
  revealGate(ctx);
  if (!galaxy.mergers && galaxy.planets.length) {
    const originalOwners = planets.map(p => EMPIRE_RACES.indexOf(scn.stars[p.starId].planets[stars[p.starId].planetIds.indexOf(p.id)]?.owner ?? ""));
    initMergers(ctx, originalOwners);
  }
  // (later steps move fleets, races and diplomacy onto ctx.galaxy; ctx.aiGalaxy is the same object once the AI runs)
  if (!R) {
    if (init.newGameTick) {
      runTick();
    }
    if (research) {
      ctx.refreshTotal();
    }
    ctx.meetNeighbours();
  }
  if (ctx.aiGalaxy && !galaxy.empireHistory) {
    recordEmpires(ctx);
  }
  return {
    ...planetViews(ctx),
    ...fleetMenus(ctx),
    dispatch: (cmd: Command): CommandResult => dispatchCommand(ctx, cmd),
    snapshot: (options) => Object.freeze(buildSnapshot(ctx, options?.includeSummary)),
    /** Cheap reads for the host's timer loop, which asks every step and must not build the whole snapshot. */
    clock: () => clockView(ctx),
    dialogOpen: () => !!ctx.aiScript?.pendingDialog?.(),
    /** The committed commands so far (coalesced); a save carries them only when it has no state snapshot. */
    commandLog: () => [...committed],
    fleetMap: () => ({ stars: ctx.stars, scenario: ctx.header, fleets: liveFleets(ctx) }),
    fleetInFlight: () => ctx.galaxy.fleets.some((f) => f.route.length > 0),
    rules: () => ({
      scientificExchange: !!ctx.galaxy.scientificExchange,
      separateColonyFleets: !!ctx.galaxy.separateColonyFleets,
    }),
    /** The fight the player has to play now (answer it with the battleResult command), null when none waits. */
    pendingBattle: () => ctx.battle.pending?.session ?? null,
    gameOver: () => ctx.gameOver,
    debugGalaxy: () => ctx.aiGalaxy,
    debugDump: () => ({
      contactChecks: ctx.contactChecks,
      rngDraws: rng.draws,
      planets: nativePlanets.map((p) => ({
        index: p.nativeIndex,
        rec: dumpPlanet(p),
        queue: p.items.map((i) => i.type),
      })),
    }),
    save: (): SavedState => ({
      version: 1,
      seed: init.seed >>> 0,
      revision: ctx.revision,
      scenario: b64.enc(init.scenario),
      ...(canSnapshot(ctx) ? { state: dumpState(ctx) } : { commands: [...committed] }), // the log only when there is no state to restore from
      ...savedEconomy(),
      ...(init.fleets ? { fleets: init.fleets } : {}),
      ...(init.newGameTick ? { newGameTick: true } : {}),
      ai: !!init.ai,
      ...(init.ai ? { aiSkill: ctx.aiGalaxy?.aiSkill as AiSkill | undefined } : {}),
      extraPlanets: init.extraPlanets ?? [],
      ...(init.aiTuning ? { aiTuning: init.aiTuning } : {}),
      ...(init.aiDesigns ? { aiDesigns: init.aiDesigns } : {}),
      ...(init.winConditions?.includes("scoreTarget") ? { scoreTarget: init.scoreTarget } : {}),
      ...(init.winConditions?.includes("scoreDeadline") ? { scoreDeadline: init.scoreDeadline } : {}),
      winConditions: [...(init.winConditions ?? DEFAULT_WIN_CONDITIONS)],
    }),
  };
}

const initOf = (saved: SavedState): EngineInit => ({
  scenario: b64.dec(saved.scenario),
  seed: saved.seed,
  economy: saved.economy,
  playerRace: saved.playerRace,
  fleets: saved.fleets,
  newGameTick: saved.newGameTick,
  ai: saved.ai ?? true,
  aiSkill: saved.aiSkill,
  aiTuning: saved.aiTuning,
  aiDesigns: saved.aiDesigns,
  // Saves predating explicit defaults used conquest alone.
  scoreTarget: saved.scoreTarget,
  scoreDeadline: saved.scoreDeadline,
  winConditions: saved.winConditions ?? ["conquest"],
  extraPlanets: saved.extraPlanets,
});

export function restoreEngine(saved: SavedState): Engine {
  if (saved.version !== 1) {
    throw new Error(`unsupported save version ${String(saved.version)}`);
  }
  // A save is restored from its state snapshot. A save without a usable one (made mid-conversation, of another snapshot version, or a script world whose
  // script is not installed) is loaded as a best-effort approximation: its command log is replayed, a command the replay refuses is skipped.
  const commands = saved.commands ?? [];
  if (saved.state && saved.state.version === SNAPSHOT_VERSION) {
    const gen = parseInstalledScript();
    if (!saved.state.hasVm || gen) {
      return createEngine({ ...initOf(saved), restore: { ...loadState(saved.state, gen), commands } });
    }
  }
  const e = createEngine({
    ...initOf(saved),
    revision0: Math.max(0, (saved.revision ?? commands.length) - commands.length),
  });
  for (const c of commands) {
    if ((c as { type: string }).type !== "setContactCheckEvery") {
      e.dispatch(c);
    } // retired command: the contact cadence is a UI setting now
  }
  return e;
}
