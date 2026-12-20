// Ship body selectors of the race design machinery (c01 / c14): 00404570, 00494b90, 00494b00, 00494a70, 00494c60, 00494d40.
// The body table DAT_005094c8 holds 11 body slots per race (stride 0x2c); a body record is read only through its hull record: *(body+0xe0)+0x24 = type number.
import type { MsvcRng } from "../rng";
import type { Empire } from "./model";

/** Body record as the selectors read it (body +0xe0 -> hull record, +0x24 type number 0..10). */
export type BodyRecord = { typeNo: number };

/** The tech whose per-race researched flag unlocks each body type, by body type number (switch of 00404570 / 00494b90 / 00494c60; natively the
 *  tech objects in the globals DAT_005868c4..DAT_005868e8, set by name in 0048a930). Types without one (0, 4 and 9) are always available. */
export const BODY_TYPE_TECH: Readonly<Record<number, string>> = {
  1: "INTERCEPTOR",
  2: "HEAVYFIGHTER",
  3: "SHUTTLE",
  5: "LIGHTCRUISER",
  6: "HEAVYCRUISER",
  7: "LINEARCRUISER",
  8: "DREDNOUGHT",
  10: "BATTLEPLATFORM",
};

/** What the selectors need of the world: the body table and the per-race tech flags. */
export type DesignWorld = {
  bodies: (BodyRecord | null)[]; // DAT_005094c8 + (race*11 + k) * 4
  techFlag: (tech: string, race: Empire) => boolean; // *(byte*)(race + 0xd8 + *global) != 0 for the tech object of that name
};

export const BODIES_PER_RACE = 11;
export const bodyOf = (w: DesignWorld, race: Empire, k: number): BodyRecord | null =>
  w.bodies[race * BODIES_PER_RACE + k] ?? null;

const WRONG_TYPE = "Wrong typeNo in ShipBody::isAvailable ()!";

/** 00404570 (race, body): is the body type researched for the race; types without a tech (0, 4, 9) are always available. */
export const isBodyAvailable = (w: DesignWorld, race: Empire, body: BodyRecord): boolean => {
  if (body.typeNo > 10 || body.typeNo < 0) {
    throw new Error(WRONG_TYPE);
  }
  const tech = BODY_TYPE_TECH[body.typeNo];
  return tech === undefined ? true : w.techFlag(tech, race);
};

/** Shared scan of 00494b90 / 00494c60: from slot `from` down to `stop` (inclusive), the first slot whose body exists and is available (types without a tech stop the scan too). Returns the slot or stop - 1. */
const scanDown = (w: DesignWorld, race: Empire, from: number, stop: number): number => {
  let k = from;
  for (; k >= stop; k--) {
    const body = bodyOf(w, race, k);
    if (body === null) {
      continue;
    }
    if (body.typeNo > 10 || body.typeNo < 0) {
      throw new Error(WRONG_TYPE);
    }
    const tech = BODY_TYPE_TECH[body.typeNo];
    if (tech === undefined || w.techFlag(tech, race)) {
      return k;
    }
  }
  return k;
};

/** 00494b90 (race): the highest of the body slots 3..0 that is available (low byte of EAX; 0xff when none). */
export const highestSmallBody = (w: DesignWorld, race: Empire): number => scanDown(w, race, 3, 0) & 0xff;

/** 00494c60 (race): the highest of the body slots 8..5 that is available, 4 when none. */
export const highestLargeBody = (w: DesignWorld, race: Empire): number => Math.max(scanDown(w, race, 8, 5), 4) & 0xff;

/** trunc(rand * n / 32767.0) as the native double expression, clamped to n - 1. */
const randBelow = (rng: MsvcRng, n: number): number => Math.min(Math.trunc((rng.rand() * n) / 32767.0), n - 1);

/** Random body slot 0..n-1 until a slot with an available body is found (00494b00 n = 3, 00494a70 n = 4). */
const randomAvailableBody = (w: DesignWorld, rng: MsvcRng, race: Empire, n: number): number => {
  for (;;) {
    const k = randBelow(rng, n);
    const body = bodyOf(w, race, k);
    if (body !== null && isBodyAvailable(w, race, body)) {
      return k;
    }
  }
};
/** 00494b00 (race): random available body among the slots 0..2. */
export const randomBodyOf3 = (w: DesignWorld, rng: MsvcRng, race: Empire): number =>
  randomAvailableBody(w, rng, race, 3);
/** 00494a70 (race): random available body among the slots 0..3. */
export const randomBodyOf4 = (w: DesignWorld, rng: MsvcRng, race: Empire): number =>
  randomAvailableBody(w, rng, race, 4);

/** 00494d40 (race): the large body slot for a new design: 4 when no large body is available, else the best large slot, with a 50 % chance (rand*10/32767 below 5) to step down by 0..2 slots (slots below 4 are never used). */
export const selectLargeBody = (w: DesignWorld, rng: MsvcRng, race: Empire): number => {
  const best = highestLargeBody(w, race);
  if (best < 5) {
    return 4;
  }
  let draw = Math.trunc((rng.rand() * 10.0) / 32767.0);
  let slot = best;
  if (draw <= 4) {
    // native: fall into the retry loop with a fresh rand() that picks the step-down
    let raw = rng.rand();
    for (;;) {
      slot = (best - Math.min(Math.trunc((raw * 3.0) / 32767.0), 2)) & 0xff;
      const body = slot > 3 ? bodyOf(w, race, slot) : null;
      if (body !== null && isBodyAvailable(w, race, body)) {
        return slot;
      }
      raw = rng.rand();
    }
  }
  for (;;) {
    const body = slot > 3 ? bodyOf(w, race, slot) : null;
    if (body !== null && isBodyAvailable(w, race, body)) {
      return slot;
    }
    const raw = rng.rand();
    slot = (best - Math.min(Math.trunc((raw * 3.0) / 32767.0), 2)) & 0xff;
  }
};
