// game/CELLINFO/*.CLI: the cell mask and turret mounts of one hull (native loadCellInfo 0x00421710 / turret record 0x00421610).
//   u32 w, u32 h, u32 layers, layers x mask, 7 u32 tallies, u32 turret count, turrets.
// Every hull file has 2 bits per cell, floor(w*h/4)+1 bytes per layer, the FIRST cell in the HIGH bits of each byte (native setter 004212a0 shifts (3 - (i & 3)) * 2; checked: half the horizontal value changes of low-first on all 77 files); values 0 none, 1, 2, 3 (the 1/2/3 tallies are the counts of those cells).
// (The native loader also knows a 1-bit-per-cell kind, celled-object type 2; no hull file uses it.)
// Turret: i16 x, i16 y, u8, u8, 64 x (i16, i16) (the firing-arc polygon).
export interface Turret { x: number; y: number; a: number; b: number; arc: [number, number][] }
export interface CellInfo {
  w: number; h: number; layers: number;
  /** one Uint8Array of w*h cell values per layer, row-major */
  cells: Uint8Array[];
  /** the seven tallies stored after the masks (+0x28 .. +0x44 of the native object) */
  tallies: number[];
  turrets: Turret[];
}

export const parseCellInfo = (bytes: Uint8Array): CellInfo => {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = v.getUint32(0, true), h = v.getUint32(4, true), layers = v.getUint32(8, true);
  const n = w * h;
  const per = (n >> 2) + 1;
  let o = 12;
  const cells: Uint8Array[] = [];
  for (let l = 0; l < layers; l++) {
    const m = new Uint8Array(n);
    for (let i = 0; i < n; i++) m[i] = (bytes[o + (i >> 2)] >> ((3 - (i & 3)) * 2)) & 3;
    cells.push(m);
    o += per;
  }
  const tallies = Array.from({ length: 7 }, (_, i) => v.getUint32(o + 4 * i, true));
  o += 28;
  const nt = v.getUint32(o, true); o += 4;
  const turrets: Turret[] = [];
  for (let t = 0; t < nt; t++) {
    const x = v.getInt16(o, true), y = v.getInt16(o + 2, true), a = bytes[o + 4], b = bytes[o + 5];
    const arc: [number, number][] = [];
    for (let k = 0; k < 64; k++) arc.push([v.getInt16(o + 6 + 4 * k, true), v.getInt16(o + 8 + 4 * k, true)]);
    turrets.push({ x, y, a, b, arc });
    o += 262;
  }
  if (o !== bytes.length) throw new Error(`cellinfo: ${bytes.length - o} bytes left over`);
  return { w, h, layers, cells, tallies, turrets };
};
