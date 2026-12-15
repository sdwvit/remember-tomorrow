// designs.dat of a native save slot: the ciphered design table (DAT_004e3e68), every design with its id.
// Native: loader 004035b0 (modules/designs/load_ship_designs.c) reads `u32 count`, then per design `u32 bodyId` (checked by 004043d0) and `u32 type`
// (0x6f = ordinary ship) and the record (00409900); the writer is 004094d0 (save_designs_file.c). The file is passed through the 00487910 stream cipher
// (decryptNative, seed 0x82549171), like science.dat / monitor.st. Record layout and the equipment references: game/designs.ts (readDesign).
// The design id is the dword read to +0x40 (Design.body[0]); aistate.dat refers to designs by it (7 types x 6 ids per race, -1 = none).
import type { Equip } from "../../../src/game/equip";
import { decryptNative, parseDesigns, type Design } from "../../../src/game/designs";

export interface NativeDesigns {
  /** the designs in file order */
  designs: Design[];
  /** design id (+0x40) to design */
  byId: Map<number, Design>;
}

/** `raw` is the file as it lies on disk (ciphered); `equip` is equip.all (tells which referenced items are turret mounts). Throws when the ids repeat or the bytes do not end at the last design. */
export const parseNativeDesigns = (raw: Uint8Array, equip: Equip[]): NativeDesigns => {
  const designs = parseDesigns(decryptNative(raw), equip);
  const byId = new Map<number, Design>();
  for (const d of designs) {
    const id = d.body[0];
    if (byId.has(id)) {
      throw new Error(`designs.dat: duplicate design id ${id}`);
    }
    byId.set(id, d);
  }
  return { designs, byId };
};
