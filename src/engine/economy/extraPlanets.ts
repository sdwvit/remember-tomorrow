// The native planet constructor (genPlanet) fed with the shared economy data (type records, item tables): a neutral planet for the
// web game's extra planets, and the inputs scenarioEconomy.ts constructs every start planet from.
import type { MsvcRng } from "../rng";
import { genPlanet, type PlanetGenData, type PlanetGenRows } from "./planetGen";
import { ITEM_AMT, PER_EMPIRE, START_STOCK } from "./nativeTables";
import { unhex, type EconSnapshot } from "./state";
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

/** The constructor's inputs, all from the shared economy data: rows (Remember.exe .data), the type records, the item tables. */
export const planetGenDataOf = (
  econ: Pick<EconSnapshot, "tables" | "planetTypes">,
  t: TickOutTables,
): PlanetGenData | null => {
  const typeRec: Record<number, number[]> = { ...econ.planetTypes };
  // no poor planet (type 1) was ever captured to copy the type record from; types 0 and 2 carry identical records, so a poor planet uses them too (approximation)
  typeRec[1] ??= typeRec[2] ?? typeRec[0];
  if (!typeRec[2]) {
    return null;
  }
  const buf = unhex(econ.tables.hex);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const f32 = (a: number) => dv.getFloat32(a - econ.tables.base, true);
  return {
    rows: ROWS,
    template: Array.from({ length: 9 }, (_, k) => f32(START_STOCK + 4 * k)), // the starting stock
    typeRec,
    loVal: t.loVal,
    loIdx: t.loIdx,
    itemAmt: Float64Array.from({ length: PER_EMPIRE }, (_, i) => f32(ITEM_AMT + 4 * i)),
  };
};

const cache = new WeakMap<EconSnapshot, PlanetGenData | null>();

/** A neutral planet of a scenario planet type word ("Normal", "Rich", "Poor"); null when the snapshot has no record of that type. */
export function genExtraPlanet(
  econ: EconSnapshot,
  t: TickOutTables,
  rng: MsvcRng,
  typeWord: string,
): EconPlanet | undefined {
  if (!cache.has(econ)) {
    cache.set(econ, planetGenDataOf(econ, t));
  }
  const d = cache.get(econ);
  const type = TYPE_INDEX[typeWord] ?? 2;
  if (!d || !d.typeRec[type]) {
    return undefined;
  }
  return genPlanet(rng, type, 9, d);
}
