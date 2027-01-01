// c15_ai_invasion helpers of 00499750 (prepare invasion): 004b0610, 00498fc0, 004995c0, 004af6b0, and the planner itself.
import type { MsvcRng } from "../rng";
import { randomBodyOf3, type DesignWorld } from "./bodies";
import { designTraits } from "./designFlags";
import { createDesignDirect, designFor } from "./designs";
import { buildDistList, nearestOwnStar, UNREACHED } from "./starlists";
import {
  hangarDivisor,
  isSatellite,
  type Empire,
  type Galaxy,
  type PlanBucket,
  type ShipDesign,
  type ShipGroup,
  type Star,
  NO_EMPIRE,
} from "./model";
import { addPlan } from "./plans";
import type { ScriptHost } from "./script";
import { enemyPower, fleetStrength, groupStrength, shipStrength, winProbability } from "./strength";
import { GroupKind as K, GroupState as S } from "./model";

const f32 = Math.fround;

/** The design at (type, sub) of race e; a missing entry of a non-player race is made by 00494df0 (designFor), the player's stays null. */
export const lazyDesign = (g: Galaxy, e: Empire, type: number, sub: number): ShipDesign | null =>
  g.designs[e * 0x2a + type * 6 + sub] ?? (e !== g.player ? designFor(g, e, sub, type) : null);

/** The (type 0, sub 0) design of race e, made directly by 00406240(code 10, body = 00494b00 random of 3, race, min+max link) when missing for a non-player race (004b0610, 00499750). */
export const baseDesign = (g: Galaxy, rng: MsvcRng, world: DesignWorld, e: Empire): ShipDesign | null => {
  if (!g.designs[e * 0x2a] && e !== g.player) {
    const body = randomBodyOf3(world, rng, e);
    g.designs[e * 0x2a] = createDesignDirect(g, {
      type: 0,
      traits: designTraits("turretsFirst", "enginesFirst"),
      body,
      race: e,
      sum: g.linkStats.min + g.linkStats.max,
    });
  }
  return g.designs[e * 0x2a];
};

/** 004b0610(group): true when the group's loaded count (+0x2c) fills at least the largest hangar divisor of the race (the native loop runs the same lookup four times, so it is the divisor of design (0, 0)). */
export const hangarIsFull = (g: Galaxy, rng: MsvcRng, world: DesignWorld, group: ShipGroup): boolean => {
  const d = baseDesign(g, rng, world, group.owner!);
  if (!d) {
    throw new Error("004b0610: no (type 0, sub 0) design; the native code would dereference null");
  }
  return Math.max(0, hangarDivisor(d)) <= group.loaded;
};

const countKind = (b: PlanBucket, kind: number): number => b.nodes.filter((n) => n.kind === kind).length;

/** 00498fc0(_, e): kind-6 (invasion module) groups of e's fleets whose head group is kind 6, plus the kind-6 plans of every bucket of e's queue 3. */
export const invasionModulesTotal = (g: Galaxy, e: Empire): number => {
  let have = 0;
  for (const f of g.fleets) {
    if (f.owner === e && f.groups[0]?.kind === K.Invader) {
      have += f.groups.length;
    }
  }
  let planned = 0;
  for (const b of g.ai[e].plans.q3) {
    planned += countKind(b, 6);
  }
  return planned + have;
};

/** 004af6b0(queue, target, e, kind): the plans of that kind in the queue bucket of `target`: their count and summed design strength (float32; kind 8 uses the design table's type 5; missing designs count 0). */
export const plannedStrength = (
  g: Galaxy,
  queue: readonly PlanBucket[],
  target: Star,
  e: Empire,
  kind: number,
): { count: number; attack: number; defence: number } => {
  let count = 0;
  let attack = 0;
  let defence = 0;
  const bucket = queue.find((b) => b.key === target);
  if (bucket) {
    for (const n of bucket.nodes) {
      if (n.kind !== kind) {
        continue;
      }
      const s = shipStrength(lazyDesign(g, e, kind === 8 ? 5 : kind, n.sub));
      count++;
      attack = f32(attack + s.attack);
      defence = f32(defence + s.defence);
    }
  }
  return { count, attack, defence };
};

/** 004995c0(group, carrierDesign, counter): the strength to restore of a damaged / refill-waiting attacker group (kind 4 / 5 in state 6 or 9, or state 0 under three quarters of its design health or with a full hangar):
 *  the design strength, plus every child's when the group needs a refill; `counter.n` gains loaded / hangar divisor of the carrier design. Anything else gives (0, 0). The native logs are dropped. */
export const refillStrength = (
  g: Galaxy,
  rng: MsvcRng,
  world: DesignWorld,
  group: ShipGroup,
  carrier: ShipDesign,
  counter: { n: number },
): { attack: number; defence: number } => {
  let attack = 0;
  let defence = 0;
  if (group.kind !== K.Attacker && group.kind !== K.BigAttacker) {
    return { attack, defence };
  }
  const st = group.state;
  if (!(
    st === 6 ||
    st === 9 ||
    (st === 0 && (group.count < Math.trunc((group.design.health * 3) / 4) || hangarIsFull(g, rng, world, group)))
  )) {
    return { attack, defence };
  }
  const own = shipStrength(group.design);
  attack = f32(attack + own.attack);
  defence = f32(defence + own.defence);
  if (st !== 6 && !hangarIsFull(g, rng, world, group)) {
    return { attack, defence };
  }
  for (const c of group.children) {
    if (isSatellite(c)) {
      continue;
    }
    const s = shipStrength(c.design);
    attack = f32(attack + s.attack);
    defence = f32(defence + s.defence);
  }
  const div = hangarDivisor(carrier);
  if (div > 0) {
    counter.n += Math.trunc(group.loaded / div);
  }
  return { attack, defence };
};

/** rand()*n/32767.0 truncated, as the native double expression. */
const roll = (rng: MsvcRng, n: number): number => Math.trunc((rng.rand() * n) / 32767.0);
/** trunc(2r/32767) capped at 1 (the native `(r + r) / 32767.0`). */
const coin = (rng: MsvcRng): number => Math.min(1, Math.trunc((rng.rand() * 2) / 32767.0));

/** The 0..3 fighter-design pick shared by the planner: roll of 3 -> 0 or 1 by a second coin, otherwise 3 (a roll of 2 or more). */
const pickOfThree = (rng: MsvcRng): number => {
  const i = roll(rng, 3);
  return i < 3 && i !== 2 ? coin(rng) : 3;
};

/** 00499750 prepare_invasion_plan (target = ECX, start = *param_2 (a holder: filled by 00497900 when empty), e = param_3, allowProb from the script "GET ALLOW INVASION PROB e", 700 when unanswered).
 *  Returns "ready": true when enough attackers (and invasion modules) already exist; otherwise the missing strength is queued as plans (kind 0 fighters and kinds 4 / 5 / 6 attackers, flags as the native calls) and false.
 *  Steps: sum the fleets already on their way (head state 5 to the start star); recruit free attackers (state 0, or state 10 for this target) of fleets at the stars of the distance list nearest first
 *  until the win chance passes; claim idle kind-6 module fleets while modules are needed (an enemy-held slot at the target needs one) and plan the missing one; then, when still too weak, add the strength of
 *  attackers needing repair / refill (004995c0), of the queued kind-0 plans and of the queued kind 4 / 5 plans, and queue more of kinds 0 / 4 / 5 (rand() picks, in the native order) until the chance passes.
 *  The native debug logs (00485670) are dropped. */
/** What one invasion preparation (00499750) works on: the strength sum of everything committed so far against the target's power. */
type Preparation = {
  g: Galaxy;
  rng: MsvcRng;
  world: DesignWorld;
  e: Empire;
  target: Star;
  staging: Star;
  /** Own stars by distance from the staging star (null: none). */
  list: ReturnType<typeof buildDistList>;
  add: (attack: number, defence: number) => void;
  /** Win probability of the committed strength against the target. */
  win: () => number;
};

const isStrikeGroup = (grp: ShipGroup): boolean => grp.kind === K.Attacker || grp.kind === K.BigAttacker;

/** The strength of attackers already on their way to the staging star. */
const addAttackersOnTheWay = ({ g, e, staging, add }: Preparation): void => {
  for (const f of g.fleets) {
    if (f.owner !== e) {
      continue;
    }
    const head = f.groups[0];
    if (isStrikeGroup(head) && head.state === S.GoToStar && head.target === staging) {
      const s = fleetStrength(f);
      add(s.attack, s.defence);
    }
  }
};

/** Free attacker groups (or ones waiting for this very invasion) are sent to the staging star, nearest stars first, until the win probability passes `allow`. Returns the new probability. */
const recruitAttackers = (prep: Preparation, allow: number, probability: number): number => {
  const { g, rng, world, e, target, staging, list, add, win } = prep;
  let p = probability;
  for (let node: typeof list | null = list; node !== null && node.dist < UNREACHED; node = node.next) {
    for (const f of node.star.fleets) {
      if (f.owner !== e) {
        continue;
      }
      for (const grp of f.groups) {
        const available = grp.state === S.Free || (grp.state === S.AwaitInvasion && grp.target === target);
        if (
          isStrikeGroup(grp) &&
          available &&
          Math.trunc((grp.design.health * 3) / 4) <= grp.count &&
          !hangarIsFull(g, rng, world, grp)
        ) {
          const s = groupStrength(grp);
          add(s.attack, s.defence);
          if (f.star === staging) {
            grp.state = S.AwaitInvasion;
            grp.target = target;
          } else {
            grp.state = S.GoToStar;
            grp.target = staging;
          }
          p = win();
          if (allow < p) {
            return p;
          }
        }
      }
    }
  }
  return p;
};

/** Invasion modules: idle invader fleets at the listed stars go to the staging star while the target still needs modules; a plan for more is added when the supply falls short. Returns whether the module supply is enough. */
const supplyInvaders = ({ g, e, target, staging, list }: Preparation): boolean => {
  let need = 0;
  for (const slot of target.slots) {
    if (slot.owner !== NO_EMPIRE && slot.owner !== e) {
      need = 1;
    }
  }
  for (let node = list; node !== null && node.dist < UNREACHED; node = node.next) {
    for (const f of g.fleets) {
      if (f.owner !== e || f.star !== node.star) {
        continue;
      }
      const head = f.groups[0];
      if (head.kind !== K.Invader) {
        continue;
      }
      if (f.route.length === 0 && head.state === S.Free && need > 0) {
        for (const grp of f.groups) {
          grp.state = S.GoToStar;
        }
        for (const grp of f.groups) {
          grp.target = staging;
        }
      }
      let modules = 0;
      for (const grp of f.groups) {
        modules = (modules + grp.design.invasionModules) & 0xff;
      }
      need -= modules;
    }
  }
  const stagingBucket = g.ai[e].plans.q3.find((b) => b.key === staging);
  need -= stagingBucket ? countKind(stagingBucket, 6) : 0;
  if (need > 0 && invasionModulesTotal(g, e) < 4) {
    addPlan(g, e, K.Invader, 0, 0, staging);
    return false;
  }
  return true;
};

/** Adds the strength of fleets that refill at the listed stars (hangars of their carriers) and of ships already planned; returns how many fighters the plans still have to cover. */
const addRefillAndPlanned = (prep: Preparation, carrier: ShipDesign): number => {
  const { g, rng, world, e, staging, list, add } = prep;
  const q = g.ai[e].plans;
  const counter = { n: 0 };
  for (let node = list; node !== null && node.dist < UNREACHED; node = node.next) {
    for (const f of node.star.fleets) {
      if (f.owner !== e) {
        continue;
      }
      for (const grp of f.groups) {
        const s = refillStrength(g, rng, world, grp, carrier, counter);
        add(s.attack, s.defence);
      }
    }
    for (const f of g.fleets) {
      if (f.route.length === 0 || f.owner !== e || f.star !== node.star) {
        continue;
      }
      for (const grp of f.groups) {
        const s = refillStrength(g, rng, world, grp, carrier, counter);
        add(s.attack, s.defence);
      }
    }
  }
  const p0 = plannedStrength(g, q.q0, staging, e, 0);
  const p1 = plannedStrength(g, q.q1, staging, e, 0);
  counter.n -= p0.count + p1.count;
  add(f32(p1.attack + p0.attack), f32(p1.defence + p0.defence));
  return counter.n;
};

/** Plans one carrier with its fighters (a hangar's worth) for the staging star. */
const planCarrierWithFighters = ({ g, rng, world, e, staging, add }: Preparation, r: number): void => {
  let sub = Math.trunc((r * 4) / 32767.0);
  if (sub < 4 && sub === 1) {
    sub = 2;
  } else {
    sub = pickOfThree(rng);
  }
  const d = lazyDesign(g, e, 4, sub);
  addPlan(g, e, K.Attacker, sub, 6, staging);
  const s = shipStrength(d);
  let hangar = d!.hangarLimit!;
  let toggle = true;
  add(s.attack, s.defence);
  while (hangar > 0) {
    const k = toggle ? 2 : pickOfThree(rng);
    const fighter = lazyDesign(g, e, 0, k);
    if (hangar < hangarDivisor(fighter!)) {
      break;
    }
    hangar -= hangarDivisor(fighter!);
    addPlan(g, e, K.Fighter, k, 0, staging);
    const t = shipStrength(fighter);
    toggle = !toggle;
    add(t.attack, t.defence);
  }
};

/** Plans one big attacker for the staging star. */
const planBigAttacker = ({ g, rng, e, staging, add }: Preparation, r: number): void => {
  let sub = Math.trunc((r * 4) / 32767.0);
  if (!(sub < 4 && sub === 1)) {
    const i = roll(rng, 3);
    sub = i < 3 && i === 0 ? 0 : coin(rng) + 2;
  }
  addPlan(g, e, K.BigAttacker, sub, 5, staging);
  const s = shipStrength(lazyDesign(g, e, 5, sub));
  add(s.attack, s.defence);
};

/** The strength is still short: counts everything refilling or planned, plans fighters for the missing hangar slots, then alternates carrier groups and big attackers until the win probability passes `allow`. */
const planStrikeForce = (prep: Preparation, allow: number): void => {
  const { g, rng, world, e, staging, add, win } = prep;
  const carrier = baseDesign(g, rng, world, e);
  if (!carrier) {
    throw new Error("00499750: no (type 0, sub 0) design; the native code would dereference null");
  }
  let missingFighters = addRefillAndPlanned(prep, carrier);
  let toggle = coin(rng) === 0;
  while (missingFighters > 0) {
    const sub = toggle ? 2 : pickOfThree(rng);
    addPlan(g, e, K.Fighter, sub, 0, staging);
    missingFighters--;
    const s = shipStrength(lazyDesign(g, e, 0, sub));
    toggle = !toggle;
    add(s.attack, s.defence);
  }
  for (const kind of [4, 5]) {
    const planned = plannedStrength(g, g.ai[e].plans.q2, staging, e, kind);
    add(planned.attack, planned.defence);
  }
  let bigAttackerNext = coin(rng) === 0;
  while (win() <= allow) {
    const r = rng.rand();
    if (bigAttackerNext) {
      planBigAttacker(prep, r);
    } else {
      planCarrierWithFighters(prep, r);
    }
    bigAttackerNext = !bigAttackerNext;
  }
};

export function prepareInvasion(
  g: Galaxy,
  rng: MsvcRng,
  script: ScriptHost,
  world: DesignWorld,
  target: Star,
  start: { star: Star | null },
  e: Empire,
): boolean {
  if (start.star === null) {
    const found = nearestOwnStar(g, target, e);
    start.star = found ? found.star : null;
    if (start.star === null) {
      return false;
    }
  }
  const staging = start.star;
  const enemy = enemyPower(target, e);
  let attack = 0;
  let defence = 0;
  const prep: Preparation = {
    g,
    rng,
    world,
    e,
    target,
    staging,
    list: buildDistList(g, staging, e),
    add: (a, d) => {
      attack = f32(a + attack);
      defence = f32(d + defence);
    },
    win: () => winProbability(attack, defence, enemy.attack, enemy.defence),
  };
  const allow = script.ask(`GET ALLOW INVASION PROB ${e}`) ?? 700; // native 00499750 @0x499790: DAT_005b4b28 stays 1 when 0044bdc0 gives no answer, then local_78 = 700 (a literal in the decompile, not invented)
  addAttackersOnTheWay(prep);
  let p = prep.win();
  if (p <= allow && prep.list !== null) {
    p = recruitAttackers(prep, allow, p);
  }
  let ready = supplyInvaders(prep);
  if (p <= allow) {
    ready = false;
    planStrikeForce(prep, allow);
  }
  return ready;
}
