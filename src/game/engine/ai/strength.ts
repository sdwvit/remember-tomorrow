// Strength cluster of the native AI (c15_ai_invasion): 00499070, 004990d0, 004991c0, 00499520.
// The native code keeps every result in float32 (x87 temporaries stored to float), so each store is Math.fround'ed.
import { isSatellite, type Empire, type Fleet, type ShipDesign, type ShipGroup, type Star } from "./model";

/** Attack / defence pair (the two float out-parameters of the native functions). */
export type Strength = { attack: number; defence: number };

const f = Math.fround;
const HEAVY_ATTACK = 1.2000000476837158; // 00499070: float32 1.2 constant
const SMALL_ATTACK_DIVISOR = 3.200000047683716; // 00499070: float32 3.2 constant

/** 00499070(design, outAttack(EDX), outDefence(ECX)): strength of one ship by hull class (0 for no ship). */
export function shipStrength(design: ShipDesign | null): Strength {
  if (design === null) {
    return { attack: 0, defence: 0 };
  }
  if (design.shipClass === 2) {
    return { attack: f(design.attack), defence: f(design.defence) };
  }
  if (design.shipClass === 3) {
    return {
      attack: f(design.attack * HEAVY_ATTACK),
      defence: f(design.defence),
    };
  }
  return {
    attack: f(design.attack / SMALL_ATTACK_DIVISOR),
    defence: f(design.defence + design.defence),
  };
}

/** count * strength / health for one group node, the term both fleet functions add (children count clamped to the design health first, as natively). */
function groupTerm(group: ShipGroup, clamp: boolean, writeBack = true): Strength {
  const s = shipStrength(group.design);
  const hp = group.design.health;
  const count = clamp ? Math.min(group.count, hp) : group.count;
  if (writeBack && count !== group.count) {
    group.count = count;
  } // native writes the clamp back to +0x24
  return {
    attack: f(f(count * s.attack) / hp),
    defence: f(f(s.defence * count) / hp),
  };
}

/** 004990d0(group, outDefence(ECX), outAttack(EDX)): strength of one ship group with its child list. */
export function groupStrength(group: ShipGroup): Strength {
  const own = groupTerm(group, false);
  let attack = own.attack;
  let defence = own.defence;
  for (const child of group.children) {
    if (isSatellite(child)) {
      continue;
    }
    const t = groupTerm(child, true);
    attack = f(t.attack + attack);
    defence = f(t.defence + defence);
  }
  return { attack, defence };
}

/** groupStrength(group).attack without the defence and the result objects (the driver sums it over every group of every fleet each step).
 *  The same float32 steps and the same child clamp write-back. */
export function groupAttack(group: ShipGroup): number {
  let attack = f(f(group.count * shipAttack(group.design)) / group.design.health);
  for (const child of group.children) {
    if (isSatellite(child)) {
      continue;
    }
    const hp = child.design.health;
    if (hp < child.count) {
      child.count = hp;
    }
    attack = f(f(f(child.count * shipAttack(child.design)) / hp) + attack);
  }
  return attack;
}

/** shipStrength(design).attack */
function shipAttack(design: ShipDesign): number {
  if (design.shipClass === 2) {
    return f(design.attack);
  }
  if (design.shipClass === 3) {
    return f(design.attack * HEAVY_ATTACK);
  }
  return f(design.attack / SMALL_ATTACK_DIVISOR);
}

/** 004991c0(fleet, outAttack(EBX), outDefence(EDI)): strength of a whole fleet (every group of +0x34 with its children). */
export function fleetStrength(fleet: Fleet, writeBack = true): Strength {
  let attack = 0;
  let defence = 0;
  for (const group of fleet.groups) {
    const own = groupTerm(group, false);
    let a = own.attack;
    let d = own.defence;
    for (const child of group.children) {
      if (isSatellite(child)) {
        continue;
      }
      const t = groupTerm(child, true, writeBack);
      a = f(a + t.attack);
      d = f(t.defence + d);
    }
    attack = f(attack + a);
    defence = f(defence + d);
  }
  return { attack, defence };
}

/** 00499340 (modules/battle calculate_defensive_strength)(outAttack(EBX), outDefence(EDI), star, race): summed strength of every fleet at the star that is NOT owned by `race`. The native log line "Checking defence of %s" is not reproduced. */
export function enemyPower(star: Star | null, race: Empire): Strength {
  let attack = 0;
  let defence = 0;
  if (star === null) {
    return { attack, defence };
  }
  for (const fleet of star.fleets) {
    if (fleet.owner === race) {
      continue;
    }
    const t = fleetStrength(fleet);
    attack = f(attack + t.attack);
    defence = f(defence + t.defence);
  }
  return { attack, defence };
}

/** x87 fistp rounding: nearest, ties to even. */
function roundHalfEven(v: number): number {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** 00499520(a, b, c, d): win probability in 0..1000 (per mille); 999 when the enemy side c or d is not positive. All arguments are float32. */
export function winProbability(a: number, b: number, c: number, d: number): number {
  a = f(a);
  b = f(b);
  c = f(c);
  d = f(d);
  if (a <= 0 || b <= 0) {
    return 0;
  } // native: (a<0) != (a==0), i.e. a <= 0 (NaN passes)
  if (c > 0 && d > 0) {
    return roundHalfEven((b / c / (d / a + b / c)) * 1000.0);
  }
  return 999;
}
