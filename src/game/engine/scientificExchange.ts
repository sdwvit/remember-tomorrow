// Scientific exchange: the optional replacement (gameplay setting) of the original joint-research bonus (FUN_0048dcf0: a quarter of the best partner's scientists).
//
// Every agreement is its own exchange. Both sides send max(1, 10% of the smaller race's scientists) to work for the other. A race can never send more than it has;
// when it runs out, the agreements are served first come, first served (the oldest signing date first). A scientist working abroad counts double, and both sides send
// the same number, so each side's research grows by the number it sent: at most +10% per agreement, and +100% for a race that sends everyone it has.
import type { Empire, RaceRow } from "./ai/model";

export const EXCHANGE_RATE = 0.1;

export type Agreement = { a: Empire; b: Empire; signed: number };

/** Signing date of an agreement of the rows (the game tick); an agreement without one (a scenario, an old save) counts as signed before everything else. */
const signedAt = (rows: readonly RaceRow[], a: Empire, b: Empire): number =>
  rows[a].scientificSigned?.get(b) ?? rows[b].scientificSigned?.get(a) ?? -1;

/** Marks / clears the agreement between two empires in both rows and (un)stamps its signing date. An agreement that already stands keeps its date. */
export function setScientific(rows: RaceRow[], a: Empire, b: Empire, on: boolean, tick: number): void {
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    const row = rows[from];
    if (on) {
      if (!row.scientific.has(to) || !row.scientificSigned?.has(to)) {
        (row.scientificSigned ??= new Map()).set(to, tick);
      }
      row.scientific.add(to);
    } else {
      row.scientific.delete(to);
      row.scientificSigned?.delete(to);
    }
  }
}

/** The agreements of the race rows: pairs that list each other (both sides always do; a one-sided row is not an agreement). */
export function agreementsOf(rows: readonly RaceRow[]): Agreement[] {
  const out: Agreement[] = [];
  for (let a = 0; a < rows.length; a++) {
    for (let b = a + 1; b < rows.length; b++) {
      if (rows[a].scientific.has(b) && rows[b].scientific.has(a)) {
        out.push({ a, b, signed: signedAt(rows, a, b) });
      }
    }
  }
  return out;
}

/** The scientists each race sends (and so gains): `scientists` is the own count per empire. */
export function exchangeGain(scientists: readonly number[], agreements: readonly Agreement[]): number[] {
  const left = scientists.map((n) => Math.max(0, Math.trunc(n)));
  const gain = scientists.map(() => 0);
  const order = [...agreements].sort((x, y) => x.signed - y.signed || x.a - y.a || x.b - y.b);
  for (const { a, b } of order) {
    const wanted = Math.max(1, Math.floor(EXCHANGE_RATE * Math.min(scientists[a], scientists[b])));
    const n = Math.min(wanted, left[a], left[b]);
    left[a] -= n;
    left[b] -= n;
    gain[a] += n;
    gain[b] += n;
  }
  return gain;
}

/** The research a joint-research partner adds to `local` (the scientists in `totals`, one per empire): the exchange when the rule is on, else the original quarter of the biggest partner. */
export function partnerBonus(
  rows: readonly RaceRow[],
  totals: readonly number[],
  local: Empire,
  exchange: boolean,
): number {
  if (exchange) {
    return exchangeGain(totals, agreementsOf(rows))[local] ?? 0;
  }
  let best = 0;
  rows.forEach((row, e) => {
    if (e !== local && row.scientific.has(local) && totals[e] > best) {
      best = totals[e];
    }
  });
  return best >> 2;
}
