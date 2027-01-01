import { recordTechnology } from "./technologyHistory";
import { logMessage, MESSAGE_KIND } from "./ai/messages";
import { SCRIPT_TRUE, SCRIPT_FALSE } from "./ai/vm/interp";
import type { EngineCtx } from "./context";
import type { Galaxy } from "./ai/model";
import { fleetStrength } from "./ai/strength";
import { makeGalaxyScriptState } from "./ai/scriptbind";
import { inheritDesigns } from "./ai/playerdesign";
import { changePlanetOwner } from "./economy/colonize";
import { FIRST_RACE_SCOPE, raceOfScript } from "./views/dialogView";
import { RACES, racePersonality } from "./races";
import { trackTreaties } from "./mergerHistory";
import { DISCIPLINES } from "./research";

export type Terms = "union" | "compensation" | "autonomy";
export type MergerView = {
  missing: string[];
  factors: [string, number][];
  score: number;
  wars: string[];
  conflicts: string[];
  compensation: number;
  canPay: boolean;
};

export function initMergers(ctx: EngineCtx, originalOwners: number[]) {
  const g = ctx.galaxy;
  if (!g.planets.length || g.mergers) {
    return;
  }
  g.mergers = g.races.map((_, a) => ({
    home: originalOwners.indexOf(a),
    absorbed: a === g.player ? [...(g.mergedRaces ?? [])] : [],
    allies: new Map(),
    peace: new Map(),
    broken: new Set(),
    helped: new Set(),
  }));
  trackTreaties(g, ctx.tick);
}

// The same inputs as CalculateEconomyPower and CalculateFleetForce in rtq.rtq.
export function mergerPowers(g: Galaxy) {
  const powers = g.races.map((row, a) => ({
    economy: 0,
    fleet: 0,
    colonies: 0,
    metal: 0,
    tech: row.present
      ? g.science.techs.filter((t) =>
          a === g.player && g.playerResearch ? g.playerResearch.techs[t.id]?.open : t.open[a],
        ).length
      : 0,
  }));
  for (const p of g.planets) {
    const power = powers[p.owner];
    if (!power) {
      continue;
    }
    power.colonies++;
    power.economy += Math.trunc(p.population);
    power.metal += Math.max(0, p.stock(2));
  }
  for (const f of g.fleets) {
    if (powers[f.owner]) {
      powers[f.owner].fleet += Math.trunc(fleetStrength(f, false).attack * 100);
    }
  }
  return powers;
}

type Power = ReturnType<typeof mergerPowers>[number];
const share = (a: number, b: number) => (a + 1) / (a + b + 2);
const stronger = (a: Power, b: Power) => 3 * share(a.economy, b.economy) + share(a.fleet, b.fleet) > 2;
const tier = (a: number, b: number) => (a > 0 ? [1.5, 2, 4].filter((ratio) => a >= ratio * b).length : 0);

export function mergerView(
  ctx: EngineCtx,
  a: number,
  b: number,
  relations: number,
  powers = mergerPowers(ctx.galaxy),
): MergerView | undefined {
  const { galaxy: g, tick } = ctx;
  if (
    !ctx.tables ||
    !ctx.plannerData ||
    !g.mergers ||
    a === b ||
    b === g.player ||
    !g.races[a]?.present ||
    !g.races[b]?.present
  ) {
    return;
  }
  const mine = powers[a],
    theirs = powers[b];
  if (!mine.colonies || !theirs.colonies) {
    return;
  }
  const row = g.races[a],
    target = g.races[b],
    history = g.mergers[a],
    other = g.mergers[b];
  if (!row.knownBy.has(b)) {
    return;
  }
  const alliance = row.allies.has(b) && target.allies.has(a);
  const duration = alliance ? tick - (history.allies.get(b) ?? tick) : 0;
  const vm = ctx.aiWorld?.()?.vm;
  const economic =
    a === g.player && vm
      ? vm.scopes.get(FIRST_RACE_SCOPE + b)?.attrs.get("ECONOMICALTREATY")?.value === SCRIPT_TRUE
      : alliance && row.partners[b] >= 3;
  const missing: string[] = [];
  if (relations < 8) {
    missing.push("Relations of 8 or higher");
  }
  if (duration < 24) {
    missing.push("Alliance for 24 consecutive ticks");
  }
  if (!economic) {
    missing.push("Economic treaty");
  }
  if (!row.scientific.has(b)) {
    missing.push("Joint scientific research");
  }
  if (row.enemies.has(b) || tick - (history.peace.get(b) ?? -Infinity) < 100) {
    missing.push("100 ticks of peace after war");
  }
  if (stronger(theirs, mine)) {
    missing.push("Match their overall power");
  }
  if (tick - (history.last ?? -Infinity) < 50) {
    missing.push("50 ticks since the previous merger");
  }

  const factors: MergerView["factors"] = [];
  const add = (label: string, points: number) => {
    if (points) {
      factors.push([label, points]);
    }
  };
  add("Relations", Math.max(0, relations - 7) * 10);
  add("Continuous alliance", [0, 5, 10, 20][[24, 50, 100].filter((min) => duration >= min).length]);
  add("Economic strength", 10 * tier(mine.economy, theirs.economy));
  add("Fleet strength", 5 * tier(mine.fleet, theirs.fleet));
  if (theirs.colonies === 1) {
    add("Last planet", 15);
  }
  const wars = [...target.enemies].filter((e) => e !== a && g.races[e]?.present);
  if (wars.some((e) => stronger(powers[e], theirs))) {
    add("Losing a war", 20);
  }
  if (
    other.lost !== undefined &&
    tick - other.lost < 50 &&
    g.planets.some((p) => p.planetId === other.home && p.owner !== b && g.races[p.owner]?.present)
  ) {
    add("Homeworld occupied", 20);
  }
  if (history.helped.has(b)) {
    add("Wartime assistance", 15);
  }
  if (mine.tech >= 1.5 * theirs.tech && mine.tech > theirs.tech) {
    add("Technology lead", 10);
  }
  if (theirs.tech > mine.tech) {
    add("Their technology lead", -15);
  }
  if ([...target.allies].some((e) => e !== a && e !== b && powers[e]?.colonies && !stronger(theirs, powers[e]))) {
    add("Other powerful allies", -15);
  }
  if (powers.filter((p) => p.colonies && stronger(p, theirs)).length < 3) {
    add("Top three powers", -25);
  }
  const trait = racePersonality(RACES[b].code);
  factors.push([trait.name, trait.modifier]);
  if (history.broken.has(b)) {
    add("Broken treaty", -20);
  }
  add("Previous mergers", -10 * history.absorbed.length);
  // A durable alliance can overcome even the worst combination of penalties.
  add("Long-term trust", Math.max(0, Math.floor((duration - 100) / 25)) * 5);
  const score = factors.reduce((total, [, n]) => total + n, 0);
  const compensation = Math.max(0, 80 - score) * 100;
  return {
    missing,
    factors,
    score,
    compensation,
    canPay: mine.metal >= compensation,
    wars: wars.map((e) => RACES[e].name),
    conflicts: wars.filter((e) => row.allies.has(e)).map((e) => RACES[e].name),
  };
}

function inheritTechnology(g: Galaxy, a: number, b: number) {
  for (const tech of g.science.techs) {
    if (!tech.open[b]) {
      continue;
    }
    if (!(a === g.player && g.playerResearch ? g.playerResearch.techs[tech.id]?.open : tech.open[a])) {
      recordTechnology(g, a, tech.id);
    }
    tech.open[a] = true;
    tech.points[a] = Math.max(tech.points[a], tech.points[b]);
    if (a !== g.player || !g.playerResearch) {
      continue;
    }
    const research = g.playerResearch;
    const item = research.techs[tech.id];
    if (item) {
      item.open = true;
      item.points = Math.max(item.points, tech.points[b]);
    }
    for (const id of DISCIPLINES) {
      if (tech.id === id) {
        research.disciplines[id].points = Math.max(research.disciplines[id].points, tech.points[b]);
      }
    }
  }
}

export function merge(ctx: EngineCtx, a: number, b: number, terms: Terms, view: MergerView | undefined): boolean {
  const { galaxy: g, tick, tables, plannerData, rng } = ctx;
  const dialog = ctx.aiScript?.pendingDialog?.();
  const politics =
    dialog &&
    a === g.player &&
    raceOfScript(dialog.speaker) === b &&
    dialog.options.some((option) => option.label === "in_the_favorable");
  if (
    !view ||
    view.missing.length ||
    !g.mergers ||
    !tables ||
    !plannerData ||
    ctx.gameOver ||
    ctx.battle.pending ||
    (dialog && !politics)
  ) {
    return false;
  }
  if (
    view.score < 60 ||
    (view.score >= 80 ? terms !== "union" : terms !== "autonomy" && !(terms === "compensation" && view.canPay))
  ) {
    return false;
  }
  // Leave Politics and its parent audience before unregistering the speaker.
  if (politics) {
    ctx.aiScript!.answerDialog!(-11103);
    ctx.aiScript!.answerDialog!(-11103);
  }
  const history = g.mergers[a];
  const state = makeGalaxyScriptState(g, {
    random: () => rng.rand() / 32768,
    colonize: (galaxy, slot, star, owner, invaded) =>
      changePlanetOwner({ g: galaxy, tables, planner: plannerData, rng }, slot, star, owner, invaded),
  });
  let cost = terms === "compensation" ? view.compensation : 0;
  for (const p of g.planets) {
    if (cost > 0 && p.owner === a) {
      const paid = Math.min(cost, Math.max(0, p.stock(2)));
      p.setStock(2, p.stock(2) - paid);
      cost -= paid;
    }
  }
  inheritTechnology(g, a, b);
  tables.prov[a].total += tables.prov[b].total;
  tables.prov[b].total = 0;
  const inherited = g.mergers[b].absorbed;
  if (a === g.player) {
    for (const race of inherited) {
      inheritDesigns(g, race);
    }
  }
  const enemies = [...g.races[b].enemies];
  const acquired = g.planets.filter((p) => p.owner === b);
  state.reassignRace(b, a);
  for (const p of acquired) {
    p.integration = { owner: a, until: tick + (terms === "autonomy" ? 48 : 24), autonomy: terms === "autonomy" };
  }
  for (const e of enemies) {
    if (e === a || !g.races[e]?.present || g.races[a].enemies.has(e)) {
      continue;
    }
    state.declareWar(a, e);
    if (a === g.player || e === g.player) {
      const opponent = a === g.player ? e : a;
      const attrs = ctx.aiWorld?.()?.vm.scopes.get(FIRST_RACE_SCOPE + opponent)?.attrs;
      const treaty = attrs?.get("ECONOMICALTREATY");
      if (treaty) {
        treaty.value = SCRIPT_FALSE;
      }
      const attitude = attrs?.get("RELATIONS");
      if (attitude) {
        attitude.value = 1;
      }
      g.rel.stamp[opponent] = -1;
      ctx.diplomacy.inheritWar(opponent);
      logMessage(g, MESSAGE_KIND.war, null, RACES[a].name + " and " + RACES[e].name + " went to war!", [
        RACES[a].name,
        RACES[e].name,
      ]);
    }
  }
  if (a === g.player || (g.races[g.player].knownBy.has(a) && g.races[g.player].knownBy.has(b))) {
    logMessage(g, MESSAGE_KIND.alliance, null, RACES[b].name + " joined " + RACES[a].name, [
      RACES[b].name,
      RACES[a].name,
      "merger",
    ]);
  }
  history.absorbed.push(b, ...inherited);
  history.last = tick;
  ctx.aiScript?.ask(`KILLED RACE ${b}`, [{ kind: 0, value: b }]);
  state.setRaceActive(b, false);
  state.clearRaceFromAllTables(b);
  trackTreaties(g, tick);
  ctx.refreshTotal();
  return true;
}

export function aiMergers(ctx: EngineCtx) {
  const { galaxy: g } = ctx;
  if (
    !ctx.init.ai ||
    !g.mergers ||
    ctx.tick % 10 ||
    ctx.gameOver ||
    ctx.battle.pending ||
    ctx.aiScript?.pendingDialog?.()
  ) {
    return;
  }
  let powers: ReturnType<typeof mergerPowers> | undefined;
  for (const [a, h] of g.mergers.entries()) {
    if (a === g.player) {
      continue;
    }
    for (const [b, since] of h.allies) {
      if (b === g.player || ctx.tick - since < 24) {
        continue;
      }
      powers ??= mergerPowers(g);
      const view = mergerView(ctx, a, b, 9, powers);
      if (!view || view.missing.length || view.score < 60) {
        continue;
      }
      const concession = view.canPay ? "compensation" : "autonomy";
      if (merge(ctx, a, b, view.score >= 80 ? "union" : concession, view)) {
        return;
      }
    }
  }
}
