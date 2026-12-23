// The per-step game clock of the native galaxy window, g_004a0e50 (vtable slot at 0x4d25f0). One step = one call; a game month is 10 steps (tick += 10).
// Every handler is one native function (cluster) and is registered in a table by native address, so other workers add a cluster in its own file without touching this one.
import type { MsvcRng } from "../rng";
import { researchRunsAt } from "../research";

/** researchSpeed: not native, the scenario's research speed (research.ts researchSpeed); 1 when absent. */
export type StepCtx = { tick: number; phase: number; rng: MsvcRng; researchSpeed?: number };

/** The calls of 004a0e50 in native order, after `DAT_005a7288++` (the tick) — the order of this list IS the native order:
 *  0. 004a0d20 when (tick & 0xf) == 0xb (race design validation)
 *  1. 0042ccf0(tick % 10): the economy; real work at phase 0 only
 *  2. 0048bf50 when tick % 0x30 == 0 (research queue)
 *  3. 0048bb80 every step (the AI empires' science model, calls 0048b310)
 *  4. 0044bbc0 when tick % 10 == 3
 *  5. 004adb10 every step (game objects)
 *  6. 0049ffa0 every step (the AI driver)
 *  The first four condition forms are copied from the decompiled source; DAT_004ddbc0 != 0 (the window is blocked) skips the whole step. */
export const STEP_ORDER = ["004a0d20", "0042ccf0", "0048bf50", "0048bb80", "0044bbc0", "004adb10", "0049ffa0"] as const;
export type StepAddr = (typeof STEP_ORDER)[number];

export const stepWhen: Record<StepAddr, (c: StepCtx) => boolean> = {
  "004a0d20": (c) => (c.tick & 0xf) === 0xb,
  "0042ccf0": () => true,
  "0048bf50": (c) => c.tick === Math.floor(c.tick / 0x30) * 0x30 && researchRunsAt(c.tick, c.researchSpeed),
  "0048bb80": () => true,
  "0044bbc0": (c) => c.phase === 3,
  "004adb10": () => true,
  "0049ffa0": () => true,
};

export class StepTable {
  private h = new Map<StepAddr, (c: StepCtx) => void>();
  /** Registers the port of one native call; a second registration for the same address replaces the first (a ported cluster replaces its transitional handler). */
  register(addr: StepAddr, run: (c: StepCtx) => void): void {
    this.h.set(addr, run);
  }
  has(addr: StepAddr): boolean {
    return this.h.has(addr);
  }
  /** One call of 004a0e50: the caller has already incremented the tick. */
  run(c: StepCtx): void {
    for (const a of STEP_ORDER) {
      if (stepWhen[a](c)) {
        this.h.get(a)?.(c);
      }
    }
  }
}
