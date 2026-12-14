// A neutral planet for the web game's extra planets: the native constructor (genPlanet) fed with the constants a bundled
// economy snapshot already carries (type records and the starting stock from its own planets, the item tables).
import type { MsvcRng } from "../rng";
import { genPlanet, type PlanetGenData, type PlanetGenRows } from "./planetGen";
import { loadPlanet, type EconSnapshot } from "./state";
import type { EconPlanet, TickOutTables } from "./tickOutput";
import { PLANET_TYPE } from "../nativeWords";

// Remember.exe .data: DAT_004e1c80 (rows of types 0 and 1) and DAT_004e1ce0 (the row normal planets draw from)
const ROWS: PlanetGenRows = {
  fixed: [
    [1, 2, 2, 2, 1, 1, 8, 10, 6, 1, 0, 1],
    [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1],
  ],
  drawn: [1, 1, 1, 1, 1, 1, 4, 4, 3, 1, 0, 1],
};
const TYPE_INDEX: Record<string, number> = {
  [PLANET_TYPE.rich]: 0,
  [PLANET_TYPE.poor]: 1,
  [PLANET_TYPE.normal]: 2,
};

const dataOf = (econ: EconSnapshot, t: TickOutTables): PlanetGenData | null => {
  const recs = econ.planets.map(loadPlanet);
  const neutral = recs.find((p) => p.empire === 9);
  if (!neutral) {
    return null;
  }
  const typeRec: Record<number, number[]> = {};
  for (const p of recs) {
    typeRec[p.type] ??= Array.from({ length: 9 }, (_, k) => p.typeStat(k));
  }
  // KING has no poor planet (type 1) to copy the type record from; types 0 and 2 carry identical records, so a poor planet uses them too (approximation)
  typeRec[1] ??= typeRec[2] ?? typeRec[0];
  const hex = econ.tables.hex;
  const at = (a: number) => (a - econ.tables.base) * 2;
  const itemAmt = new Float64Array(12);
  const dv = new DataView(new ArrayBuffer(4));
  for (let i = 0; i < 12; i++) {
    const h = hex.slice(at(0x50aa88 + 4 * i), at(0x50aa88 + 4 * i) + 8);
    for (let b = 0; b < 4; b++) {
      dv.setUint8(b, parseInt(h.slice(2 * b, 2 * b + 2), 16));
    }
    itemAmt[i] = dv.getFloat32(0, true);
  }
  return {
    rows: ROWS,
    template: Array.from({ length: 9 }, (_, k) => neutral.stock(k)),
    typeRec,
    loVal: t.loVal,
    loIdx: t.loIdx,
    itemAmt,
  };
};

const cache = new WeakMap<EconSnapshot, PlanetGenData | null>();

/** A neutral planet of a scenario planet type word ("Нормальная", "Богатая", "Бедная"); null when the snapshot has no record of that type. */
export function genExtraPlanet(
  econ: EconSnapshot,
  t: TickOutTables,
  rng: MsvcRng,
  typeWord: string,
): EconPlanet | undefined {
  if (!cache.has(econ)) {
    cache.set(econ, dataOf(econ, t));
  }
  const d = cache.get(econ);
  const type = TYPE_INDEX[typeWord] ?? 2;
  if (!d || !d.typeRec[type]) {
    return undefined;
  }
  return genPlanet(rng, type, 9, d);
}
