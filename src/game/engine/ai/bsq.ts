import { assessRivals } from "./willingness";
// Best-target scoring of the invasion planner (c15_ai_invasion): 00496860, 004968d0 ("BSQ", the value of a star as an invasion target for one empire), 00496f70 and 00496fd0 (best target over the sorted-star list).
// Debug logs (00485670) are dropped. The temporary star changes of 004968d0 (all slots owned by the empire, own value list) are undone before it returns, as natively.
import { INT32_MIN } from "./nativeInts";
import type { MsvcRng } from "../rng";
import type { DesignWorld } from "./bodies";
import { selectLargeBody } from "./bodies";
import { designTraits } from "./designFlags";
import { createDesignDirect } from "./designs";
import { baseDesign } from "./invasion";
import { hangarDivisor, type Empire, type Galaxy, type ShipDesign, type Star, type StarNode, NO_EMPIRE } from "./model";
import { relationValue } from "./relations";
import type { ScriptHost } from "./script";
import { averageSlotValue, buildSortedStarList, freeStarList } from "./starlists";
import { groupStrength, shipStrength } from "./strength";
import { intersects, type EmpireSet } from "./empireSet";
import { firstPlanetIndex } from "./planetindex";

const f32 = Math.fround;

/** 00496860 (quality, planetIndex): the planet's modifiers (pop +0xb4, prod +0xac, sci +0xb0) folded to one int; the quality class picks the bonus (0 -> 20, 4 -> 0, else 10). */
export const planetQualityValue = (g: Galaxy, quality: number, planetIndex: number): number => {
  const p = g.planets[planetIndex];
  const v =
    Math.trunc(Math.trunc(p.popMod * 100.0 - 100.0) / 2) +
    Math.trunc(Math.trunc(p.prodMod * 100.0 + -100.0) / 2) -
    Math.trunc(p.sciMod * -100.0 + 100.0);
  if (quality === 0) {
    return v + 0x14;
  }
  return quality === 4 ? v : v + 10;
};

/** The (type 4, sub 0) design of race e (slot 0x18 of the race table), made by 00406240(4, 0xe0, 00494d40, e, min + max link) when missing for a non-player race. */
const heavyDesign = (g: Galaxy, rng: MsvcRng, world: DesignWorld, e: Empire): ShipDesign | null => {
  const i = e * 0x2a + 0x18;
  if (!g.designs[i] && e !== g.player) {
    const sum = g.linkStats.min + g.linkStats.max;
    const body = selectLargeBody(world, rng, e);
    g.designs[i] = createDesignDirect(g, {
      type: 4,
      traits: designTraits("scanner", "pierce", "reload"),
      body,
      race: e,
      sum,
    });
  }
  return g.designs[i];
};

/** The attack of a design as 004968d0 reads it (x87 value, hull class 2 plain, 3 x 1.2, else / 3.2); stored as float32 by the caller. */
const attackOf = (d: ShipDesign | null): number => (d === null ? 0 : shipStrength(d).attack);

/** 004968d0 (star, e): the "BSQ" value of `star` as a target for empire e (higher is better). Adds up the slot values by owner (x3 own while enemies are present, x1.5 enemy, x1, a quarter for allies) plus the planet quality;
 *  scales it by how much e's average slot distance would shrink if it owned the whole star (two 004964d0 runs, the second with a temporary own value list); subtracts the mean relation penalty of the owners (or 5000 when
 *  nobody there is an enemy); the defenders' attack against e's own heavy ship power is subtracted (x30), 2500 added when the defenders are zero and an enemy is present; weaker-than-neighbour empires cost 100 x their ratio. */
/** The sum of the star's slot values as `e` sees them: enemy slots count 1.5x, own slots at a contested star 3x, plus the planet quality; allied slots count a quarter; only positive terms add. */
const slotValueSum = (g: Galaxy, star: Star, e: Empire): number => {
  const row = g.races[e];
  let idx = Math.max(0, firstPlanetIndex(g, star));
  let sum = 0;
  for (const slot of star.slots) {
    if (slot.owner !== NO_EMPIRE) {
      let v: number;
      if (slot.owner === e && intersects(star.fleetOwners, row.enemies)) {
        v = (slot.value * 3) | 0;
      } else if (!row.enemies.has(slot.owner)) {
        v = slot.value;
      } else {
        v = Math.trunc(((slot.value * 3) | 0) / 2);
      }
      v = (v + planetQualityValue(g, slot.quality, idx)) | 0;
      const w = row.allies.has(slot.owner) ? (v + ((v >> 31) & 3)) >> 2 : v;
      if (w > 0) {
        sum = (sum + w) | 0;
      }
    }
    idx++;
  }
  return sum;
};

/** The average slot value of the star's value list as it would be if `e` owned every slot (the star is put back afterwards). */
const averageValueIfAllMine = (g: Galaxy, script: ScriptHost, tick: number, star: Star, e: Empire): number => {
  const slots = star.slots;
  const savedOwners = slots.map((s) => s.owner);
  const savedMask = star.fleetOwners;
  for (const s of slots) {
    s.owner = e;
  }
  star.fleetOwners = new Set([e]);
  star.presence = new Set(slots.map((s) => s.owner));
  const savedList = g.valueList;
  g.valueList = null;
  const after = averageSlotValue(g, script, tick, e);
  star.fleetOwners = savedMask;
  slots.forEach((s, i) => {
    s.owner = savedOwners[i];
  });
  star.presence = new Set(slots.map((s) => s.owner));
  freeStarList(g, g.valueList);
  g.valueList = savedList;
  return after;
};

/** The foreign owners at the star and the mean of their relation to `e` (scaled by 100, 4 = neutral); null when the star has none. */
const foreignOwners = (
  g: Galaxy,
  script: ScriptHost,
  tick: number,
  star: Star,
  e: Empire,
): { owners: EmpireSet; meanRelation: number } | null => {
  const owners: EmpireSet = new Set();
  let count = 0,
    sum = 0;
  for (const s of star.slots) {
    if (s.owner !== e && s.owner !== NO_EMPIRE) {
      owners.add(s.owner);
      sum = (sum + (relationValue(g, script, tick, e, s.owner) - 4) * 100) | 0;
      count++;
    }
  }
  return count > 0 ? { owners, meanRelation: Math.trunc(sum / count) } : null;
};

/** Attack strength of the fleets at the star that belong to the given foreign owners or to enemies of `e`. */
const hostileAttackAt = (star: Star, foreignOwners: ReadonlySet<Empire>, row: Galaxy["races"][number]): number => {
  let attack = 0;
  for (const f of star.fleets) {
    if (foreignOwners.has(f.owner) || row.enemies.has(f.owner)) {
      for (const grp of f.groups) {
        attack = f32(groupStrength(grp).attack + attack);
      }
    }
  }
  return attack;
};

/** What a defence of `defenders` attack costs in score: relative to one heavy carrier with a hangar of base fighters. */
const defencePenalty = (g: Galaxy, rng: MsvcRng, world: DesignWorld, e: Empire, defenders: number): number => {
  const d4 = heavyDesign(g, rng, world, e);
  const own4 = f32(attackOf(d4));
  const d0 = baseDesign(g, rng, world, e);
  if (d4 === null || d0 === null) {
    throw new Error("004968d0: a race design is missing; the native code would dereference null");
  }
  const own0 = f32(attackOf(d0));
  const power = Math.max(1.0, f32(Math.trunc(d4.hangarLimit! / hangarDivisor(d0)) * own0 + own4));
  return f32(defenders / power) * 30.0;
};

export const bsqScore = (
  g: Galaxy,
  rng: MsvcRng,
  script: ScriptHost,
  world: DesignWorld,
  tick: number,
  star: Star,
  e: Empire,
): number => {
  const row = g.races[e];
  let result = slotValueSum(g, star, e);
  const before = averageSlotValue(g, script, tick, e); // float32 results
  const after = averageValueIfAllMine(g, script, tick, star, e);
  if (after < before) {
    result = Math.trunc((before - after) * 4.0 * result) | 0;
  }

  const foreign = foreignOwners(g, script, tick, star, e);
  if (foreign) {
    result = (result - foreign.meanRelation) | 0;
  } else if (!intersects(star.fleetOwners, row.enemies)) {
    result = (result - 5000) | 0;
  }

  const foreignSet = foreign?.owners ?? new Set<Empire>();
  const defenders = hostileAttackAt(star, foreignSet, row);
  if (defenders === 0 && intersects(row.enemies, foreignSet)) {
    result = (result + 0x9c4) | 0;
  } else {
    result = Math.trunc(result - defencePenalty(g, rng, world, e, defenders)) | 0;
  }

  const mine = g.ai[e].strength;
  for (const s of star.slots) {
    const o = s.owner;
    if (o !== e && o !== NO_EMPIRE && !row.enemies.has(o) && 0 < mine && mine < g.ai[o].strength) {
      result = Math.trunc(result - (g.ai[o].strength / mine) * 100.0) | 0;
    }
  }
  return result;
};

/** 00496f70 (node, e): walk down the sorted-star list from `node` over neighbours with a shorter distance; false (the star is shielded) as soon as a neighbour shares presence with the START star
 *  outside e and the 0x200 bit; true when none does. The native loop compares against the START node's star throughout, and its inner scan keeps using the current node's distance after a step. */
export const isOpenFrom = (node: StarNode, e: Empire): boolean => {
  const startPresence = node.star.presence;
  let cur = node;
  for (;;) {
    let stepped = false;
    for (const edge of cur.list) {
      const nb = edge.node;
      if ((nb.dist | 0) < (cur.dist | 0)) {
        stepped = true;
        cur = nb;
        if ([...nb.star.presence].some((o) => o !== e && o !== NO_EMPIRE && startPresence.has(o))) {
          return false;
        }
      }
    }
    if (!stepped) {
      return true;
    }
  }
};

/** 00496fd0 (e, anyOwner): the best invasion target over the sorted-star list of e (known stars where e has a stake or a foreign owner stands, shielded stars skipped): the star and its BSQ value.
 *  Also writes the value into e's head invasion record when that record is the primary one on this star. anyOwner (param_3) restricts the foreign-owner test to enemies of e. */
export const bestInvasionTarget = (
  g: Galaxy,
  rng: MsvcRng,
  script: ScriptHost,
  world: DesignWorld,
  tick: number,
  e: Empire,
  anyOwner: boolean,
): { star: Star | null; value: number } => {
  let best = INT32_MIN;
  let result: Star | null = null;
  buildSortedStarList(g, e);
  const scores = assessRivals(g, script, tick, e);
  const row = g.races[e];
  for (let n = g.starList; n !== null; n = n.next) {
    const star = n.star;
    let value = INT32_MIN;
    if (star.knownBy.has(e)) {
      let candidate = false;
      let foreign = -1;
      for (let i = 0; i < star.slots.length; i++) {
        const o = star.slots[i].owner;
        if (o !== e && o !== NO_EMPIRE) {
          foreign = i;
          break;
        }
      }
      if (foreign >= 0) {
        const o = star.slots[foreign].owner;
        candidate =
          (!anyOwner || row.enemies.has(o)) && (!intersects(star.presence, row.enemies) || !star.fleetOwners.has(e));
      }
      if (!candidate && intersects(star.fleetOwners, row.enemies)) {
        candidate = true;
      }
      if (candidate && isOpenFrom(n, e)) {
        value = bsqScore(g, rng, script, world, tick, star, e);
        let bonus = 0;
        for (const slot of star.slots) {
          const assessment = scores?.[slot.owner];
          if (!assessment || !(assessment.factors.relics || assessment.factors.technology || assessment.factors.conquest)) {
            continue;
          }
          if (assessment.score >= 65 || row.enemies.has(slot.owner)) {
            const vulnerable = !star.fleetOwners.has(slot.owner) ? 1000 : 0;
            bonus = Math.max(bonus, assessment.score * 50 + vulnerable - Math.min(500, n.dist));
          }
        }
        value += bonus;
        if (best < value) {
          best = value;
          result = star;
        }
      }
      const head = g.ai[e].invasions[0];
      if (head !== undefined && head.primary && head.target === star && INT32_MIN < value) {
        head.value = value;
      }
    }
  }
  return { star: result, value: best };
};
