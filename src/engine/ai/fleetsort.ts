// Fleet housekeeping of the AI turn (c16_ai_orders / fleets): 0049d3c0 and its children 0049cee0, 0049cf30, 0049cfb0, 0049d300 (+ 0049ce00 / 0049ce40 / 0049ce90), and 0049d550 (+ 0049d490, 0049d4e0).
// The native group chains (+0x10 next) are the `groups` arrays here; the debug logs are dropped.
import type { AiCtx } from "./aictx";
import { killFleet, tryBoardFighters } from "./arrival";
import { createFleet } from "./fleetops";
import type { Empire, Fleet, ShipGroup, Star } from "./model";
import { GroupKind as K } from "./model";

/** 0049cee0(fleet, star): kind 0 / 3 fleets keep the groups of kind 3 / 0 in the head's state; the others are split into fleets of their own (004ab220). */
export const splitForeignKinds = (
  ctx: AiCtx,
  star: Star,
  fleet: Fleet,
): void => {
  const head = fleet.groups[0];
  for (const grp of fleet.groups.slice(1)) {
    if (
      (grp.kind !== K.Defender && grp.kind !== K.Fighter) ||
      grp.state !== head.state
    ) {
      fleet.groups.splice(fleet.groups.indexOf(grp), 1);
      createFleet(ctx.g, [grp], star);
    }
  }
};

/** 0049cf30(fleet, star): kind 4 / 5 fleets keep the groups of kind 4 / 5 with the previous group's state and target; the others are split off. */
export const splitForeignAttackers = (
  ctx: AiCtx,
  star: Star,
  fleet: Fleet,
): void => {
  let prev = fleet.groups[0];
  for (const grp of fleet.groups.slice(1)) {
    const same =
      (grp.kind === K.Attacker || grp.kind === K.BigAttacker) &&
      grp.state === prev.state &&
      grp.target === prev.target;
    if (!same) {
      fleet.groups.splice(fleet.groups.indexOf(grp), 1);
      createFleet(ctx.g, [grp], star);
    } else prev = grp;
  }
};

/** 0049cfb0(star, fleet): the groups that differ from their predecessor in kind, state or target leave into new fleets (named "N%i", appended at the tail of the star list; the groups' ranges are refilled for non-player fleets).
 *  The native comparison is against the previous kept group (`pcVar2`), the head for the first. */
export const splitDifferingGroups = (
  ctx: AiCtx,
  star: Star,
  fleet: Fleet,
): void => {
  let prev = fleet.groups[0];
  for (const grp of fleet.groups.slice(1)) {
    if (
      grp.kind !== prev.kind ||
      grp.state !== prev.state ||
      grp.target !== prev.target
    ) {
      fleet.groups.splice(fleet.groups.indexOf(grp), 1);
      const nf = createFleet(ctx.g, [grp], star);
      // 0049cfb0 builds the record itself with the same fields as 004ab220; the new fleet stays at the head of the global list and joins the star at the tail (both done by createFleet).
      void nf;
    } else prev = grp;
  }
};

/** 0049ce00 / 0049ce40 / 0049ce90 (star, e, fleet, ...): the first fleet at the star BEFORE `self` (the search ends at self) of owner e whose head group matches. */
const findMergeTarget = (
  star: Star,
  self: Fleet,
  e: Empire,
  match: (head: ShipGroup) => boolean,
): Fleet | null => {
  for (const f of star.fleets) {
    if (f === self) return null;
    if (f.owner === e && f.groups.length > 0 && match(f.groups[0])) return f;
  }
  return null;
};

/** 0049d300(star, fleet): a fleet absorbs into an earlier fleet of the same owner and kind class (kind 0 / 3: same state; 4 / 5: same state and target; 8: same state and target; the other kinds never merge):
 *  its groups go in front of the target's, the emptied fleet is killed (004aa9b0). */
export const mergeIntoEarlier = (
  ctx: AiCtx,
  star: Star,
  fleet: Fleet,
): void => {
  const head = fleet.groups[0];
  let into: Fleet | null;
  switch (head.kind) {
    case 0:
    case 3:
      into = findMergeTarget(
        star,
        fleet,
        fleet.owner,
        (h) =>
          (h.kind === K.Defender || h.kind === K.Fighter) &&
          h.state === head.state,
      );
      break;
    case 4:
    case 5:
      into = findMergeTarget(
        star,
        fleet,
        fleet.owner,
        (h) =>
          (h.kind === K.Attacker || h.kind === K.BigAttacker) &&
          h.state === head.state &&
          h.target === head.target,
      );
      break;
    case 8:
      into = findMergeTarget(
        star,
        fleet,
        fleet.owner,
        (h) =>
          h.kind === K.StateSeven &&
          h.state === head.state &&
          h.target === head.target,
      );
      break;
    default:
      return;
  }
  if (into === null) return;
  into.groups = [...fleet.groups, ...into.groups];
  fleet.groups = [];
  killFleet(ctx.g, ctx.host, fleet);
  ctx.host.fleetsChanged();
};

/** Where the walk over star.fleets goes on after visiting `fleet`: at the saved next fleet; when the visit removed that one too (fighters boarding, merges), after `fleet`, else at the same position
 *  (the native walk would follow a freed pointer there). */
const resumeAfter = (
  star: Star,
  fleet: Fleet,
  next: Fleet | null,
  position: number,
): number => {
  if (next === null) return star.fleets.length;
  const at = star.fleets.indexOf(next);
  if (at >= 0) return at;
  const own = star.fleets.indexOf(fleet);
  return own >= 0 ? own + 1 : Math.min(position, star.fleets.length);
};

/** 0049d3c0(star, e): normalise the idle fleets of e at the star (split what does not belong together), then merge the idle fleets that now match. */
export const normalizeStarFleets = (
  ctx: AiCtx,
  star: Star,
  e: Empire,
): void => {
  const idle = (f: Fleet): boolean =>
    f.owner === e && f.groups.length > 0 && f.route.length === 0;
  for (let i = 0; i < star.fleets.length;) {
    const f = star.fleets[i];
    const next = star.fleets[i + 1] ?? null; // the native saves the next pointer first: fleets added at the tail by the split are visited when the chain reaches them
    if (idle(f)) {
      switch (f.groups[0].kind) {
        case 0:
        case 3:
          splitForeignKinds(ctx, star, f);
          break;
        case 4:
        case 5:
          splitForeignAttackers(ctx, star, f);
          tryBoardFighters(ctx.g, ctx.rng, ctx.world, ctx.host, star, f);
          break;
        default:
          splitDifferingGroups(ctx, star, f);
      }
    }
    i = resumeAfter(star, f, next, i);
  }
  for (let i = 0; i < star.fleets.length;) {
    const f = star.fleets[i];
    const next = star.fleets[i + 1] ?? null;
    if (idle(f)) mergeIntoEarlier(ctx, star, f);
    i = resumeAfter(star, f, next, i);
  }
};

/** 0049d490(fleet): the first fleet of the global list (not `fleet` itself, and only if it is the first match) with the same owner, a route, progress 0 and the same first hop. */
const sameHopFleet = (ctx: AiCtx, fleet: Fleet): Fleet | null => {
  for (const f of ctx.g.fleets) {
    if (
      f.owner === fleet.owner &&
      f.route.length > 0 &&
      f.progress === 0 &&
      f.route[0] === fleet.route[0]
    )
      return f === fleet ? null : f;
  }
  return null;
};

/** 0049d4e0(a, b): both routes keep only their common prefix (the first hop is common by construction). */
const trimToCommonPrefix = (a: Fleet, b: Fleet): void => {
  let k = 1;
  while (k < a.route.length && k < b.route.length && a.route[k] === b.route[k])
    k++;
  a.route = a.route.slice(0, k);
  b.route = b.route.slice(0, k);
};

/** 0049d550(e): fleets of e that leave this very step along the same first hop travel as one: the later one in the global list joins the first match. */
export const mergeDepartingFleets = (ctx: AiCtx, e: Empire): void => {
  for (const f of [...ctx.g.fleets]) {
    if (f.owner !== e || f.route.length === 0 || f.progress !== 0) continue;
    const into = sameHopFleet(ctx, f);
    if (into === null) continue;
    trimToCommonPrefix(f, into);
    into.groups = [...f.groups, ...into.groups];
    f.groups = [];
    killFleet(ctx.g, ctx.host, f);
    ctx.host.fleetsChanged();
  }
};
