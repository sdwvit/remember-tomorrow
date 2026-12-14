// One AI turn of one empire (native 0049f590): refresh the star values and forces, balance defenders, ask the scripts, give the idle fleets their orders,
// keep the build plans stocked, plan invasions, and arrange alliances against a common enemy.
// The driver that calls this for every empire (0049ffa0) is not here.
import { adjustDefenders } from "./adjustdefenders";
import type { AiCtx } from "./aictx";
import { cleanEmpireInvasions } from "./invasionlist";
import { mergeDepartingFleets, normalizeStarFleets } from "./fleetsort";
import {
  countOpenStars,
  nearestFreeStar,
  refreshForces,
  standardForce,
} from "./forces";
import { moveToTransit } from "./fleetops";
import { planPrimaryInvasion, processInvasionPlans } from "./invasionplans";
import {
  GroupKind,
  type Empire,
  type Fleet,
  type Galaxy,
  type PlanBucket,
} from "./model";
import { enterOrbit } from "./orbit";
import {
  attackerOrders,
  colonyShipOrders,
  giftToPlayerOrders,
  invaderOrders,
  kindOneOrders,
  stateSevenOrders,
} from "./orderhandlers";
import { processPeaceMakers } from "./peacekeepers";
import { addPlan } from "./plans";
import { buildValueList } from "./starlists";
import { refreshSlotValues } from "./starvalue";
import { skillOf } from "./tuning";
import { intersects } from "./empireSet";

/** What a fleet is for, by its head group's kind byte. Only these kinds have orders; every other kind sits idle. */
type FleetRole =
  "kindOne" | "colony" | "attacker" | "invader" | "stateSeven" | "giftToPlayer";
const ROLE_OF_KIND = new Map<number, FleetRole>([
  [1, "colony"],
  [2, "kindOne"],
  [4, "attacker"],
  [5, "attacker"],
  [6, "invader"],
  [8, "stateSeven"],
  [0x6f, "giftToPlayer"],
]);
const ORDERS: Record<FleetRole, (ctx: AiCtx, fleet: Fleet) => void> = {
  colony: colonyShipOrders,
  kindOne: kindOneOrders,
  attacker: attackerOrders,
  invader: invaderOrders,
  stateSeven: stateSevenOrders,
  giftToPlayer: giftToPlayerOrders,
};

const MAX_STATE_SEVEN_FLEETS = 0x10;
/** The AI sleeps 32..95 steps between turns. */
const MIN_SLEEP = 0x20,
  SLEEP_SPREAD = 64;

const normalizeAllStars = (ctx: AiCtx, e: Empire): void => {
  for (const star of ctx.g.stars) normalizeStarFleets(ctx, star, e);
};

const countPlans = (queue: PlanBucket[], kind: number): number =>
  queue.reduce((n, b) => n + b.nodes.filter((p) => p.kind === kind).length, 0);

/** The numbers adjustDefenders and the peace makers take, gathered over the value list. native 0049f590 */
type DefenceStats = {
  maxFar: number;
  maxNear: number;
  average: number;
  count: number;
};
const defenceStats = (g: Galaxy, e: Empire): DefenceStats => {
  let maxNear = 0,
    maxFar = 0,
    last = 0,
    count = 0;
  for (let node = g.valueList; node !== null; node = node.next) {
    const star = node.star;
    if (
      !star.presence.has(e) ||
      intersects(star.fleetOwners, g.races[e].enemies)
    )
      continue;
    // NATIVE QUIRK (kept, reported): `last` is overwritten every time, so the "average" is the last defence / count, not a mean.
    last = star.defence;
    count++;
    if (node.dist < 1) maxNear = Math.max(maxNear, last);
    else maxFar = Math.max(maxFar, last);
  }
  if (maxFar < 1) maxFar = 1;
  if (maxNear < 1) maxNear = maxFar;
  return { maxFar, maxNear, average: count > 0 ? last / count : 1, count };
};

/** Give every idle fleet of e its orders (or let it arrive where it stands when enemies are there); returns how many fleets of the quota kinds exist. native 0049f590 */
const orderIdleFleets = (
  ctx: AiCtx,
  e: Empire,
): { kindTwo: number; colony: number; stateSeven: number } => {
  const { g } = ctx;
  const counts = { kindTwo: 0, colony: 0, stateSeven: 0 };
  for (const fleet of [...g.fleets]) {
    if (fleet.owner !== e || fleet.groups.length === 0) continue;
    if (fleet.route.length === 0) {
      if (!intersects(fleet.star!.fleetOwners, g.races[e].enemies)) {
        const role = ROLE_OF_KIND.get(fleet.groups[0].kind);
        if (role !== undefined) ORDERS[role](ctx, fleet);
      } else {
        const star = fleet.star!;
        moveToTransit(fleet);
        enterOrbit(g, ctx.rng, ctx.tick, ctx.world, ctx.host, fleet, star);
      }
    }
    // The fleet may have been merged or destroyed by its orders.
    if (fleet.groups.length === 0) continue;
    const kind = fleet.groups[0].kind;
    if (kind === GroupKind.ColonyShip) counts.kindTwo++;
    else if (kind === GroupKind.Colonizer) counts.colony++;
    else if (kind === GroupKind.StateSeven)
      counts.stateSeven += fleet.groups.filter(
        (gr) => gr.kind === GroupKind.StateSeven,
      ).length;
  }
  return counts;
};

/** Order missing ships when fewer than the quota exist or are planned. native 0049f590 */
const stockPlans = (
  ctx: AiCtx,
  e: Empire,
  have: { kindTwo: number; colony: number; stateSeven: number },
  openStars: number,
  statsCount: number,
): void => {
  const { g } = ctx;
  const queued = g.ai[e].plans;
  const kindTwo = have.kindTwo + countPlans(queued.q3, GroupKind.ColonyShip);
  const colony = have.colony + countPlans(queued.q3, GroupKind.Colonizer);
  const stateSeven =
    have.stateSeven + countPlans(queued.q2, GroupKind.StateSeven);
  if (kindTwo === 0) addPlan(g, e, GroupKind.ColonyShip, 0, 0, null);
  if (colony * 10 <= openStars && colony < 2)
    addPlan(g, e, GroupKind.Colonizer, 0, 0, null);
  if (
    skillOf(g, e) !== 0 &&
    stateSeven < statsCount &&
    stateSeven < MAX_STATE_SEVEN_FLEETS
  )
    addPlan(g, e, GroupKind.StateSeven, 2, 0, null);
};

/** Two empires with a common enemy ally themselves; the player's allies who fight the player's allies are asked to break the alliance. native 0049f590 (tail) */
const arrangeAlliances = (ctx: AiCtx): void => {
  const { g } = ctx;
  const present = (skip: number[], includePlayer = false) =>
    g.races
      .map((_, i) => i)
      .filter(
        (i) =>
          !skip.includes(i) &&
          (includePlayer || i !== g.player) &&
          g.races[i].present,
      );
  for (const i of present([])) {
    for (const j of present([i])) {
      for (const k of present([i, j], true)) {
        if (
          g.races[i].enemies.has(k) &&
          g.races[j].enemies.has(k) &&
          !g.races[i].enemies.has(j)
        )
          ctx.host.createAlliance(g, j, i);
      }
    }
  }
  for (const i of present([])) {
    const player = g.races[g.player];
    if (player.allies.has(i) && intersects(g.races[i].enemies, player.allies))
      ctx.host.scriptEvent(g, `BREAK ALLIANCE REQUESTED ${i}`, []);
  }
};

/** One turn of AI empire e (native 0049f590). Does nothing while the empire is asleep. */
export const aiTurn = (ctx: AiCtx, e: Empire): void => {
  const { g, rng } = ctx;
  const ai = g.ai[e];
  if (ai.cooldown < 1) ai.due = true;
  else ai.cooldown--;
  if (!ai.due) return;
  ai.cooldown =
    (rng.rand() % (g.tuning?.[e]?.turnDelaySpread ?? SLEEP_SPREAD)) +
    (g.tuning?.[e]?.turnDelayMin ?? MIN_SLEEP); // custom difficulty may change both

  g.starList = null;
  g.valueList = null;
  refreshSlotValues(g, ctx.tick);
  buildValueList(g, ctx.script, ctx.tick, e);
  normalizeAllStars(ctx, e);
  refreshForces(ctx, e);

  const stats = defenceStats(g, e);
  const force = standardForce(ctx, e);
  adjustDefenders(
    g,
    rng,
    { planets: g.planets, world: ctx.world },
    e,
    stats.maxFar,
    stats.maxNear,
    stats.average,
    Math.trunc(force.attack),
    Math.trunc(force.defence),
  );
  if (skillOf(g, e) !== 0)
    processPeaceMakers(
      g,
      e,
      stats.maxFar,
      stats.maxNear,
      stats.average,
      force.attack,
      force.defence,
    );
  normalizeAllStars(ctx, e);

  const found = nearestFreeStar(ctx, e, null);
  const openStars = countOpenStars(ctx, e);
  ctx.script.ask(`RACE ${e} UPDATE AI INFO`, [
    { kind: 1, value: openStars },
    { kind: 0, value: found.star !== null ? 1 : 0 },
  ]);
  // Unanswered counts as "may attack".
  const mayAttack = (ctx.script.ask(`GET MAY ATTACK ${e}`) ?? 1) !== 0;

  const have = orderIdleFleets(ctx, e);
  stockPlans(ctx, e, have, openStars, stats.count);

  cleanEmpireInvasions(g, rng, ctx.tick, e);
  if (mayAttack || g.races[e].enemies.size > 0)
    planPrimaryInvasion(ctx, e, !mayAttack);
  normalizeAllStars(ctx, e);
  mergeDepartingFleets(ctx, e);
  processInvasionPlans(ctx, e, !mayAttack);
  ai.due = false;

  arrangeAlliances(ctx);
  g.starList = null;
  g.valueList = null;
  g.distCache = [];
};
