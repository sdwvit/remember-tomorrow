// Sets of empires. The native code keeps them as 32-bit masks (bit n = empire n: a race's enemies / allies, a star's fleet owners and presence);
// here they are Set<Empire>, and the int form exists only at the native boundary (fromMask / toMask: dump fixtures, aistate.dat).
import { NO_EMPIRE, type Empire } from "./model";

export type EmpireSet = Set<Empire>;

export const empireSet = (...empires: Empire[]): EmpireSet => new Set(empires);

/** Whether the two sets share an empire. */
export const intersects = (
  a: ReadonlySet<Empire>,
  b: ReadonlySet<Empire>,
): boolean => {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const e of small) if (large.has(e)) return true;
  return false;
};

/** The empires of a presence set that are real rivals of `e`: everyone but `e` and the neutral natives (0xfffffdff cleared bit 9 natively). */
export const othersOf = (set: ReadonlySet<Empire>, e: Empire): EmpireSet =>
  new Set([...set].filter((x) => x !== e && x !== NO_EMPIRE));

/** Whether the set holds exactly the one empire. */
export const isOnly = (set: ReadonlySet<Empire>, e: Empire): boolean =>
  set.size === 1 && set.has(e);

/** A new set holding every empire of the given sets. */
export const unionOf = (...sets: ReadonlySet<Empire>[]): EmpireSet =>
  new Set(sets.flatMap((s) => [...s]));

/** A new set holding the empires of `a` that are not in `b`. */
export const without = (
  a: ReadonlySet<Empire>,
  ...removed: Empire[]
): EmpireSet => new Set([...a].filter((e) => !removed.includes(e)));

/** Same members, whatever the insertion order. */
export const sameEmpires = (
  a: ReadonlySet<Empire>,
  b: ReadonlySet<Empire>,
): boolean => a.size === b.size && [...a].every((e) => b.has(e));

/** Native int mask -> set (bit n = empire n). */
export const fromMask = (mask: number): EmpireSet => {
  const out = new Set<Empire>();
  for (let e = 0; e < 32; e++) if ((mask >>> e) & 1) out.add(e);
  return out;
};

/** Set -> native int mask, as the unsigned 32-bit value the dumps hold. */
export const toMask = (set: ReadonlySet<Empire>): number =>
  [...set].reduce((m, e) => (m | (1 << (e & 31))) >>> 0, 0);
