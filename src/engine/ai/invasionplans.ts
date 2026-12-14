// The invasion-plan part of the AI turn (c16_ai_orders): 0049acd0 (new primary plan), 0049f330 (replace it by a better one), 0049f3a0 (walk the plans), 0049a700 (is the start force ready), 0049a900 (war blocked).
// Debug logs (00485670) are dropped.
import type { AiCtx } from "./aictx";
import { declareWarOnSlotOwners } from "./arrival";
import { bestInvasionTarget } from "./bsq";
import { normalizeStarFleets } from "./fleetsort";
import { prepareInvasion, lazyDesign } from "./invasion";
import {
  addInvasion,
  deleteInvasionByTarget,
  deleteInvasionByTargetStart,
} from "./invasionlist";
import {
  type Empire,
  type InvasionRecord,
  type Star,
  NO_EMPIRE,
} from "./model";
import { declareWarOn, enemyHeadingTo } from "./orderhandlers";
import { enemyPower, groupStrength, winProbability } from "./strength";
import { refreshSlotValues } from "./starvalue";
import { GroupKind as K, GroupState as S } from "./model";
import { intersects, othersOf } from "./empireSet";

const f32 = Math.fround;

/** 0049a900 (e, target): the script (IS WAR BLOCKED e, once per slot owner of the target other than e and free) says a war on one of the target's owners is blocked. */
export const warBlocked = (
  ctx: AiCtx,
  e: Empire,
  target: Star | null,
): boolean => {
  if (target === null) return false;
  for (const slot of target.slots) {
    if (slot.owner === e || slot.owner === NO_EMPIRE) continue;
    const answer = ctx.script.ask(`IS WAR BLOCKED ${e}`, [
      { kind: 0, value: slot.owner },
    ]);
    if (answer !== undefined && answer !== 0) return true;
  }
  return false;
};

/** 0049a700 (start, e, target): the groups of e's attackers (kinds 4 / 5, state 10 or 4) standing at `start` with this target, summed one by one, already beat the enemy at the target
 *  with a win chance above the script's allowed probability (GET ALLOW INVASION PROB, 700 when unanswered). */
export const startForceReady = (
  ctx: AiCtx,
  start: Star,
  e: Empire,
  target: Star,
): boolean => {
  const { g } = ctx;
  const enemy = enemyPower(target, e);
  lazyDesign(g, e, 0, 0); // native: 00494df0(e, 0, 0) when the race has no design 0/0 yet
  const allowed = ctx.script.ask(`GET ALLOW INVASION PROB ${e}`) ?? 700;
  let attack = 0;
  let defence = 0;
  let chance = 0;
  for (const fleet of start.fleets) {
    if (fleet.owner !== e) continue;
    for (const group of fleet.groups) {
      if (
        (group.kind === K.Attacker || group.kind === K.BigAttacker) &&
        (group.state === S.AwaitInvasion || group.state === S.Attack) &&
        group.target === target
      ) {
        const s = groupStrength(group);
        attack = f32(s.attack + attack);
        defence = f32(s.defence + defence);
        chance = winProbability(attack, defence, enemy.attack, enemy.defence);
        if (allowed < chance) return true;
      }
    }
    if (allowed < chance) return true;
  }
  return false;
};

/** 0049acd0 (e, anyOwner): without a primary plan, pick the best invasion target (00496fd0) and queue a primary record on it; without a start star the empire at least declares war on the owners
 *  present there. */
export const planPrimaryInvasion = (
  ctx: AiCtx,
  e: Empire,
  anyOwner: boolean,
): void => {
  const { g } = ctx;
  const list = g.ai[e].invasions;
  if (list.length !== 0 && list[0].primary) return;
  refreshSlotValues(g, ctx.tick);
  const best = bestInvasionTarget(
    g,
    ctx.rng,
    ctx.script,
    ctx.world,
    ctx.tick,
    e,
    anyOwner,
  );
  if (best.star === null) return;
  const target = best.star;
  const record: InvasionRecord = {
    target,
    start: null,
    value: best.value,
    primary: true,
    plannedEnemies: othersOf(target.presence, e),
    executing: false,
  };
  const start = { star: null as Star | null };
  prepareInvasion(g, ctx.rng, ctx.script, ctx.world, target, start, e);
  record.start = start.star;
  if (record.start !== null) {
    deleteInvasionByTargetStart(g, e, record.target, record.start);
    addInvasion(g, e, record);
  } else if (target.presence.has(e)) declareWarOn(ctx, e, target.presence);
};

/** 0049f330 (e, anyOwner): a primary plan that is not executing yet is replaced when the best target is another star worth more than 0x32 above the plan's value. */
export const replacePrimaryInvasion = (
  ctx: AiCtx,
  e: Empire,
  anyOwner: boolean,
): void => {
  const { g } = ctx;
  const head = g.ai[e].invasions[0];
  if (head === undefined || !head.primary || head.executing) return;
  const best = bestInvasionTarget(
    g,
    ctx.rng,
    ctx.script,
    ctx.world,
    ctx.tick,
    e,
    anyOwner,
  );
  if (
    best.star !== head.target &&
    best.star !== null &&
    head.value + 0x32 < best.value
  ) {
    deleteInvasionByTarget(g, e, head.target);
    planPrimaryInvasion(ctx, e, anyOwner);
  }
};

/** 0049f3a0 (e, anyOwner): walk e's invasion records. A record not executing yet is re-prepared (00499750) until its start force is ready; then, if it is the first record from that start, its target is
 *  not threatened by an enemy fleet and no war with its owners is blocked, the attackers waiting at the start (state 10) are sent (state 4), the star's fleets are normalised and the record is marked executing.
 *  An executing record only keeps declaring war on the owners of its target once an own fleet stands there. */
export const processInvasionPlans = (
  ctx: AiCtx,
  e: Empire,
  anyOwner: boolean,
): void => {
  const { g } = ctx;
  replacePrimaryInvasion(ctx, e, anyOwner);
  for (const record of g.ai[e].invasions.slice()) {
    const target = record.target;
    if (!record.executing) {
      const start = record.start;
      if (start === null) continue;
      if (!startForceReady(ctx, start, e, target)) {
        prepareInvasion(
          g,
          ctx.rng,
          ctx.script,
          ctx.world,
          target,
          { star: start },
          e,
        );
        continue;
      }
      const first = g.ai[e].invasions.find((r) => r.start === start);
      if (
        first !== undefined &&
        first.target === target &&
        !enemyHeadingTo(ctx, target, e) &&
        !warBlocked(ctx, e, target)
      ) {
        const row = g.races[e];
        if (
          intersects(row.allies, target.presence) &&
          !intersects(row.enemies, target.presence)
        )
          declareWarOnSlotOwners(g, ctx.host, e, target);
        for (const fleet of start.fleets) {
          const head = fleet.groups[0];
          if (
            (head.kind === K.Attacker || head.kind === K.BigAttacker) &&
            head.state === S.AwaitInvasion &&
            head.target === target
          ) {
            for (const group of fleet.groups) group.state = S.Attack;
            for (const group of fleet.groups) group.target = target;
          }
        }
        normalizeStarFleets(ctx, start, e);
        record.executing = true;
      }
    } else if (target.fleetOwners.has(e))
      declareWarOnSlotOwners(g, ctx.host, e, target);
  }
};
