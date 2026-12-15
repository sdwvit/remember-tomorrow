// version.num of a native save slot: plain (NOT ciphered) text holding one number, DAT_004e2230 (the save format version; 104 in SAVE1..8).
// Native: load_game_state 004bf180 reads it (004bb480 checks the file exists, 00486cf0 reads the number); a missing file gives 0x66 (102).
// Only the design reader uses it: parse_race_design_file.c switches on `version < 0x67` (103).
export const DEFAULT_VERSION = 0x66;
export const parseVersion = (bytes: Uint8Array | undefined): number => {
  if (!bytes) {
    return DEFAULT_VERSION;
  }
  const n = parseInt(new TextDecoder("latin1").decode(bytes).trim(), 10);
  if (!Number.isFinite(n)) {
    throw new Error("version.num: not a number");
  }
  return n;
};
