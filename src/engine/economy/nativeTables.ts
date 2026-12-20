// Virtual addresses (Remember.exe) of the native economy tables. The economy snapshot carries them as one memory image
// (state.ts EconSnapshot.tables, read through planner.ts Img), so code reads a table cell at `TABLE + 4 * index`.

/** Ints / floats per empire row of LO_IDX, and per li row of ITEM_AMT (12 item types, 0x30 bytes). */
export const PER_EMPIRE = 12;
/** Floats per li row of HI_VAL, SUB_AMT, LO_VAL and WORK (9 kinds * 12 types). */
export const PER_LI = 0x6c;

/** DAT_005099d4, int32: the li index of item types 0x6f and up. */
export const HI_IDX = 0x5099d4;
/** Byte length of HI_IDX. */
export const HI_IDX_BYTES = 0x1bc;
/** DAT_00509b90, int32: the li index of an item type below 0x6f, index type + empire * PER_EMPIRE. */
export const LO_IDX = 0x509b90;
/** Int32 count of LO_IDX (10 empires). */
export const LO_IDX_COUNT = 120;
/** DAT_00509de4, float32: the price a project order gives back, index li * PER_LI + type. */
export const HI_VAL = 0x509de4;
/** DAT_00509e50, float32: the resource amounts of a ship's sub-list, index kind * PER_EMPIRE + li * PER_LI + type. */
export const SUB_AMT = 0x509e50;
/** DAT_00509fa0, float32: the price of an item type, index li * PER_LI + type. */
export const LO_VAL = 0x509fa0;
/** DAT_00509fd0, float32: the work (production units) an item type needs, index li * PER_LI + type. */
export const WORK = 0x509fd0;
/** DAT_0050aa88, float32: the amount of a building's single cost node (what it yields), index type + li * PER_EMPIRE. */
export const ITEM_AMT = 0x50aa88;
/** DAT_0050aaa4, float32: the output scale. */
export const SCALE = 0x50aaa4;
/** DAT_0050abac, 9 float32 (init.dat globals): the starting stock of a new planet. */
export const START_STOCK = 0x50abac;
/** DAT_0050abd0, float32: produced amounts, index empire * 9 + kind. */
export const PROD_B = 0x50abd0;
/** Float32 count of PROD_B (9 empires * 9 kinds). */
export const PROD_B_COUNT = 81;
