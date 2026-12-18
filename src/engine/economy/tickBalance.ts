// Ports of modules/economy/tick_output.c: tick_food_balance (5c-2a), tick_count_positive (5c-2b), tick_stock_pay (5c-3a).
// Same numeric rules as tickOutput.ts: plain JS number arithmetic (no float32 emulation), _ftol for ints.
import { mulLE, truncSubDiv } from "./exact";
import { ftol, type EconPlanet } from "./tickOutput";

const hasType5 = (p: EconPlanet) => p.items.some((it) => it.type === 5);

export function tickFoodBalance(planets: EconPlanet[]): void {
  const count = planets.length;
  // the planets with a type-5 item, in index order, per empire: neither changes inside the loop (only food, deficit, population and stock do),
  // so the list is built once per call, the first time a planet needs food
  let stores: Map<number, number[]> | undefined;
  const storesOf = (empire: number): number[] => {
    if (!stores) {
      stores = new Map();
      for (let j = 0; j < count; j++) {
        const o = planets[j];
        if (hasType5(o)) {
          const e = o.empire;
          const list = stores.get(e);
          if (list) {
            list.push(j);
          } else {
            stores.set(e, [j]);
          }
        }
      }
    }
    return stores.get(empire) ?? [];
  };
  for (let i = 0; i < count; i++) {
    const p = planets[i];
    if (!(p.population > 1000)) {
      continue;
    }
    let d = p.deficit;
    if (d <= 0) {
      continue;
    }
    if (p.items.length > 0 && hasType5(p)) {
      const own = storesOf(p.empire);
      let best = -1;
      for (const j of own) {
        const o = planets[j];
        if (i === j) {
          continue;
        }
        if (!mulLE(d, 1.2, o.food)) {
          continue;
        }
        if (best === -1 || planets[best].food < o.food) {
          best = j;
        }
      }
      if (best !== -1) {
        const o = planets[best];
        o.food = o.food - d * 1.2;
        p.deficit = 0;
        continue;
      }
      let paid = false;
      for (const j of own) {
        const o = planets[j];
        if (i === j) {
          continue;
        }
        if (mulLE(d, 1.2, o.food)) {
          o.food = o.food - d * 1.2;
          p.deficit = 0;
          paid = true;
          break;
        }
        d = truncSubDiv(d, o.food, 1.2);
        o.food = 0;
        p.deficit = d;
      }
      if (paid) {
        continue;
      }
    }
    if (d > 0) {
      const diff = p.population - Math.trunc(d / 10);
      if (diff < 1000) {
        d = ftol((p.population - 1000) * 10);
      }
      const dq = Math.trunc(d / 10);
      p.population = p.population - dq;
      const pf = p.freeStock - dq;
      p.freeStock = pf;
      if (pf < 0) {
        p.freeStock = 0;
      }
    }
  }
}

// rows: DAT_00509a20, 9 rows of 9 floats (empire * 9 + kind). Returns counts[9].
export function tickCountPositive(rows: Float64Array): number[] {
  const counts: number[] = [];
  for (let e = 0; e < 9; e++) {
    let n = 0;
    for (let k = 0; k < 9; k++) {
      if (0 < rows[e * 9 + k]) {
        n++;
      }
    }
    counts.push(n);
  }
  return counts;
}

const mult = (difficulty: number) => {
  if (difficulty === 1) {
    return 3;
  }
  if (difficulty === 2) {
    return 5;
  }
  return 2;
};

export function tickStockPay(
  rows: Float64Array,
  prodB: Float64Array,
  planets: EconPlanet[],
  counts: number[],
  localEmpire: number,
  difficulty: number,
  payMultiplierOf?: (empire: number) => number | undefined,
): void {
  const m = mult(difficulty);
  for (const p of planets) {
    const e0 = p.empire;
    if (e0 >= 9 || counts[e0] <= 0) {
      continue;
    }
    for (let k = 0; k < 9; k++) {
      const e = p.empire;
      const ci = k + e * 9;
      if (!(0 < rows[ci])) {
        continue;
      }
      const pays = () => e === localEmpire || (prodB[e * 9] + 1) * (payMultiplierOf?.(e) ?? m) < rows[e * 9];
      if (rows[ci] <= p.stock(k)) {
        if (pays()) {
          p.setStock(k, p.stock(k) - rows[ci]);
        }
        rows[ci] = 0;
        counts[e]--;
      } else {
        rows[ci] = rows[ci] - p.stock(k);
        if (pays()) {
          p.setStock(k, 0);
        }
      }
    }
  }
}
