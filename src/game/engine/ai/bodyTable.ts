// Ship body table DAT_005094c8 (built by 004119d0 through 00409e40): index = race * 11 + typeNo.

/** Combat satellites and orbital platforms are stationary. */
export const isStationaryHull = (typeNo: number): boolean => typeNo === 9 || typeNo === 10;

export type BodySlot = { x: number; y: number; a: number; b: number }; // CLI turret record (slot record +0 x, +2 y, +4 a, +8 b)
export type BodyData = {
  index: number;
  id: number; // +0x158
  race: number; // +0x154
  typeNo: number; // Ship_Type +0x24
  class: number; // Ship_Type +0x20
  cli: string;
  gridW: number; // +0x10
  gridH: number; // +0x14
  layers: number; // +0x18
  cost: number; // +0x150
  cliW: number; // CLI grid width (= +0x10 after the loader 00421710)
  cliH: number;
  tallies: number[]; // CLI tallies, body +0x28 / +0x2c / +0x30 = tallies[0..2]
  slots: BodySlot[];
  cells: string[]; // per layer, cliW*cliH digits (cell value 0..3, row-major), as read by 00421340 / 00421de0 (first cell in the high bits of a byte)
  mulA: number; // +0xc0 double (read by 00406240 as owner->_unk_0x1c + 0xa4)
  mulB: number; // +0xc8 double
  baseWeight: number; // +0x148 double (owner->_unk_0xe4 + 100)
};

/** One hull of public/json/design/hulls.json (the fields the engine reads). */
export type HullJson = {
  id: number;
  cells: string;
  race: string;
  step: string;
  raceIndex: number;
  typeNo: number;
  class: number;
  layers: number;
  gridW: number;
  gridH: number;
  cost: number;
  mulA: number;
  mulB: number;
};
/** A hull's cell map, public/json/design/cellinfo/<file> (game/CELLINFO/*.cli): rows of digits, " " for an empty cell. */
export type CellInfoJson = {
  w: number | string;
  h: number | string;
  layers: string[][];
  tallies: number[];
  turrets: BodySlot[];
};

const TYPES_PER_RACE = 11;
const RACES = 9;

/** The body table, filled from hulls.json and the cell maps by setEngineData (engine/data.ts); null where a race has no body of a type. */
export const BODY_TABLE: (BodyData | null)[] = [];
export const setBodies = (hulls: readonly HullJson[], cells: Readonly<Record<string, CellInfoJson>>): void => {
  const table: (BodyData | null)[] = Array.from({ length: RACES * TYPES_PER_RACE }, () => null);
  for (const h of hulls) {
    const c = cells[h.cells];
    const index = h.raceIndex * TYPES_PER_RACE + h.typeNo;
    table[index] = {
      index,
      id: h.id,
      race: h.raceIndex,
      typeNo: h.typeNo,
      class: h.class,
      cli: (h.race + h.step).toLowerCase() + ".cli",
      gridW: h.gridW,
      gridH: h.gridH,
      layers: h.layers,
      cost: h.cost,
      cliW: Number(c.w),
      cliH: Number(c.h),
      tallies: c.tallies,
      slots: c.turrets.map(({ x, y, a, b }) => ({ x, y, a, b })),
      cells: c.layers.map((rows) => rows.join("").replaceAll(" ", "0")),
      mulA: h.mulA,
      mulB: h.mulB,
      baseWeight: 0,
    };
  }
  BODY_TABLE.splice(0, BODY_TABLE.length, ...table);
};
