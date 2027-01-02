import { relicStatus } from "../relics";
import { empireScores } from "../score";
import { mergerPowers, mergerView } from "../mergers";
import type { PlanetEconView, Snapshot, VictorySummary } from "../types";
import { planetQueue } from "../economy/projects";
import { plannedProduction } from "../economy/buildtime";
import { MESSAGE_KINDS, notificationOn } from "../ai/messages";
import { dialogView } from "./dialogView";
import { playerDesignViews } from "./designViews";
import type { EngineCtx } from "../context";
import { incomeChangePerMonth, planetRate, type EconPlanet, type TickOutTables } from "../economy/tickOutput";
import { stepsPerSecond } from "../types";
import { localFleetUpkeep } from "../economy/fleetUpkeep";
import { fleetViews } from "../fleetViews";
import { DISCIPLINES, researchEfficiency, researchTotals, spreadTechScientists } from "../research";
import { techStanding, type DiplomacyView } from "../diplomacy";
import { EMPIRE_RACES, RACES } from "../races";
import { playerKnows } from "../ai/playerorders";

/** Native g_0042fb50: resource kinds 0..5 (icons MAINMIN0..5) show on the planet when the kind caps (+0x7c + 4 * kind) are > 0; they tell which of the six building-kind buttons the planet offers, in button order. */
const RESOURCE_KINDS = [4, 0, 2, 3, 1, 7];

const econView = (p: EconPlanet, tables: TickOutTables | null): PlanetEconView => ({
  incomeChange: tables ? incomeChangePerMonth(tables, p) : [0, 0, 0, 0, 0, 0],
  income: tables ? planetRate(tables, p) : [0, 0, 0, 0, 0, 0],
  empire: p.empire,
  stock: Array.from({ length: 13 }, (_, k) => p.stock(k)),
  food: p.food,
  reserve: p.reserve,
  freeStock: p.freeStock,
  production: p.production,
  stockTotal: p.population,
  specialists: p.research,
  deficit: p.deficit,
  prodMod: p.prodMod,
  sciMod: p.sciMod,
  popMod: p.popMod,
  resources: RESOURCE_KINDS.map((k) => p.kindCap(k) > 0),
  queue: p.items.map((it) => it.type),
  plannedProduction: plannedProduction(p),
  orders: planetQueue(p).length,
});

/** The fleets to show: a read-only view of the galaxy's fleets (ship lists of group-less fleets come from the init). */
export const liveFleets = (ctx: EngineCtx): Snapshot["fleets"] => fleetViews(ctx.galaxy, ctx.init.fleets);

const eventViews = (ctx: EngineCtx): Snapshot["events"] =>
  ctx.galaxy.messages.events.map((e) => ({
    id: e.id,
    kind: e.kind,
    date: ctx.dateOf(e.tick),
    text: e.text,
    args: e.args,
    read: e.read,
    ...(e.star ? { starId: e.star.id } : {}),
    ...(e.fleet ? { fleetId: e.fleet.id } : {}),
  }));

export const clockView = (ctx: EngineCtx): Snapshot["clock"] => ({
  paused: ctx.paused,
  speed: ctx.speed,
  ticksPerSecond: stepsPerSecond(ctx.speed),
});

/** The local empire's fleet upkeep per month (kinds 0..5) and how fast it changed per month over the remembered window. */
const fleetUpkeepView = (ctx: EngineCtx): Pick<Snapshot, "fleetUpkeep" | "fleetUpkeepChange"> => {
  if (!ctx.econ) {
    return {};
  }
  const now = localFleetUpkeep(ctx.galaxy, ctx.econ.localEmpire);
  const old = ctx.fleetUpkeepHistory[0];
  return {
    fleetUpkeep: now,
    fleetUpkeepChange: old ? now.map((v, k) => (v - (old[k] ?? 0)) / ctx.fleetUpkeepHistory.length) : now.map(() => 0),
  };
};

/** The diplomacy view with each met empire's technology standing (its own scientists against the player's). */
const diplomacyView = (ctx: EngineCtx): DiplomacyView => {
  const v = ctx.diplomacy.view();
  const prov = ctx.tables?.prov;
  const g = ctx.galaxy;
  const powers = prov && mergerPowers(g);
  const mine = prov?.[ctx.diplomacy.local]?.total ?? 0;
  return {
    ...v,
    entries: v.entries.map((e) => {
      const id = EMPIRE_RACES.indexOf(e.race);
      if (g.races[id]?.present === false) {
        const merged = g.mergedRaces?.includes(id) || g.mergers?.some((h) => h.absorbed.includes(id));
        return { ...e, met: false, fate: merged ? "Merged" : "Eliminated" };
      }
      if (!e.met || !prov || !powers) {
        return e;
      }
      return {
        ...e,
        merger: mergerView(ctx, g.player, id, e.attitude, powers),
        tech: techStanding(prov[id]?.total ?? 0, mine),
      };
    }),
  };
};

/**
 * The stars the local empire knows. Not native: a race with a military agreement (partnership level 1 or more) shares its deep-space early-warning data, as the treaty
 * dialog promises, so the stars it knows show as known too. The player's route orders walk the same stars (playerKnows); the galaxy's knownBy (scouting, the AI) is the local empire's own knowledge.
 */
export const knownStarsOf = (g: EngineCtx["galaxy"]): number[] => g.stars.filter(playerKnows(g)).map((s) => s.id);

function victorySummary(ctx: EngineCtx, fleets: Snapshot["fleets"], diplomacy: DiplomacyView): VictorySummary {
  const g = ctx.galaxy;
  const colonies = ctx.econPlanets.filter((p): p is EconPlanet => p?.empire === g.player);
  const technologies = Object.entries(ctx.research?.techs ?? {}).filter(
    ([id]) => !(DISCIPLINES as readonly string[]).includes(id),
  );
  const summary: VictorySummary = {
    startTurn: ctx.header.time?.[0] ?? 0,
    elapsedTurns: ctx.tick - (ctx.header.time?.[0] ?? 0),
    history: structuredClone(g.empireHistory ?? []),
    colonies: colonies.length,
    population: colonies.reduce((total, p) => total + Math.trunc(p.population), 0),
    ships: fleets.reduce((total, f) => total + (f.owner === g.player ? f.shipCount : 0), 0),
    technologies: technologies.filter(([, tech]) => tech.open).length,
    totalTechnologies: technologies.length,
    merged: [],
    eliminated: [],
    survivors: [],
  };
  for (const entry of diplomacy.entries) {
    const race = EMPIRE_RACES.indexOf(entry.race);
    // Absorbed lists are inherited. The smallest containing list is the immediate recipient.
    const recipient = g.mergers
      ?.map((h, into) => ({ into, absorbed: h.absorbed }))
      .filter((h) => h.absorbed.includes(race))
      .sort((a, b) => a.absorbed.length - b.absorbed.length)[0];
    if (recipient || g.mergedRaces?.includes(race)) {
      summary.merged.push({ race, into: recipient?.into ?? g.player });
    } else if (!g.races[race].present || !g.stars.some((star) => star.presence.has(race))) {
      summary.eliminated.push(race);
    } else {
      summary.survivors.push({ race, band: ctx.diplomacy.towardPlayer(race) });
    }
  }
  return summary;
}

/** The whole visible state (before it is frozen). */
export function buildSnapshot(ctx: EngineCtx, includeSummary = false): Snapshot {
  const scores = empireScores(ctx.galaxy);
  ctx.refreshTotal();
  if (ctx.research) {
    spreadTechScientists(ctx.research);
  }
  const { research } = ctx;
  const diplomacy = diplomacyView(ctx);
  const fleets = liveFleets(ctx);
  return {
    date: ctx.dateOf(ctx.tick),
    clock: clockView(ctx),
    revision: ctx.revision,
    seed: ctx.init.seed >>> 0,
    scenario: {
      en: ctx.header.en,
      races: ctx.header.races,
      technologyScale: ctx.header.technologyScale,
    },
    scoreTarget: ctx.init.winConditions?.includes("scoreTarget") ? ctx.init.scoreTarget : undefined,
    relics: relicStatus(ctx.galaxy),
    scoreDeadline: ctx.init.winConditions?.includes("scoreDeadline") ? ctx.dateOf(ctx.init.scoreDeadline!) : undefined,
    raceScores: RACES.filter(({ slot }) => ctx.galaxy.races[slot].present).map(({ slot, name }) => {
      const field = ctx.galaxy.temporal?.[slot];
      const active = field && (field.points || field.scientists || field.weight);
      return { race: name, score: scores[slot], temporalPoints: active ? field.points : undefined };
    }).sort((a, b) => b.score.total - a.score.total),
    stars: ctx.stars,
    knownStars: knownStarsOf(ctx.galaxy),
    diplomacy,
    scientificExchange: !!ctx.galaxy.scientificExchange,
    separateColonyFleets: !!ctx.galaxy.separateColonyFleets,
    ...(research
      ? {
          research: {
            ...structuredClone(research),
            totals: researchTotals(research),
            efficiency: researchEfficiency(research.scientistsTotal ?? 0),
          },
        }
      : {}),
    ...fleetUpkeepView(ctx),
    planets: ctx.planets.map((p) => {
      const e = ctx.econPlanets[p.id];
      return e ? { ...p, econ: econView(e, ctx.tables) } : p;
    }),
    fleets,
    ...(includeSummary || ctx.gameOver === "victory" ? { victorySummary: victorySummary(ctx, fleets, diplomacy) } : {}),
    ...(ctx.galaxy.victory ? { victory: { ...ctx.galaxy.victory } } : {}),
    ...(ctx.gameOver ? { gameOver: ctx.gameOver } : {}),
    mergedRaces: [...(ctx.aiGalaxy?.mergedRaces ?? [])],
    playerDesigns: playerDesignViews(ctx),
    hiddenStockDesigns: [...(ctx.aiGalaxy?.hiddenStockDesigns ?? [])],
    events: eventViews(ctx),
    notifications: Object.fromEntries(MESSAGE_KINDS.map((k) => [k, notificationOn(ctx.galaxy, k)])),
    pausedByEvent: ctx.galaxy.messages.pausedBy,
    dialog: dialogView(ctx.aiScript?.pendingDialog?.()),
  };
}
