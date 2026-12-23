// game/CELLINFO/*.CLI converted to public/json/design/cellinfo/*.json (scripts/cli_to_json.py): the cell mask and turret mounts of one hull.
//   The native binary layout: u32 w, u32 h, u32 layers, layers x mask, 7 u32 tallies, u32 turret count, turrets.
// Every hull file has 2 bits per cell, floor(w*h/4)+1 bytes per layer, the FIRST cell in the HIGH bits of each byte (native setter 004212a0 shifts (3 - (i & 3)) * 2; checked: half the horizontal value changes of low-first on all 77 files); values 0 none, 1, 2, 3 (the 1/2/3 tallies are the counts of those cells).
// (The native loader also knows a 1-bit-per-cell kind, celled-object type 2; no hull file uses it.)
// Turret: i16 x, i16 y, u8, u8, 64 x (i16, i16) (the firing-arc polygon).
export interface Turret {
  x: number;
  y: number;
  a: number;
  b: number;
  arc: [number, number][];
}
export interface CellInfo {
  w: number;
  h: number;
  layers: number;
  /** one Uint8Array of w*h cell values per layer, row-major */
  cells: Uint8Array[];
  /** the seven tallies stored after the masks (+0x28 .. +0x44 of the native object) */
  tallies: number[];
  turrets: Turret[];
}

/** The JSON form of a cell file (public/json/design/cellinfo/*.json): layers are rows of digit strings, one char per cell, " " for 0 and "1".."3" otherwise. */
export interface CellInfoJson {
  w: number;
  h: number;
  layers: string[][];
  tallies: number[];
  turrets: Turret[];
}

export const cellInfoFromJson = (j: CellInfoJson): CellInfo => ({
  w: j.w,
  h: j.h,
  layers: j.layers.length,
  cells: j.layers.map((rows) =>
    Uint8Array.from(rows.join(""), (c) => (c === " " ? 0 : Number(c))),
  ),
  tallies: j.tallies,
  turrets: j.turrets,
});
