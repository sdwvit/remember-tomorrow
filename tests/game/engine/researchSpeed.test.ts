import { describe, expect, it } from "vitest";
import { researchRunsAt, researchSpeed, RESEARCH_RUN_TICKS } from "../../../src/game/engine/research";

const runsIn = (speed: number, runs: number): number =>
  Array.from({ length: runs }, (_, i) => (i + 1) * RESEARCH_RUN_TICKS).filter((t) => researchRunsAt(t, speed)).length;

describe("research speed per scenario", () => {
  it("is native up to 80 stars, then 80 / stars", () => {
    expect(researchSpeed(40)).toBe(1);
    expect(researchSpeed(80)).toBe(1);
    expect(researchSpeed(160)).toBe(1 / 2);
    expect(researchSpeed(320)).toBe(1 / 4);
  });

  it("runs that share of the native research runs, evenly", () => {
    expect(runsIn(1, 100)).toBe(100);
    expect(runsIn(1 / 2, 100)).toBe(50);
    expect(runsIn(1 / 4, 100)).toBe(25);
    expect(runsIn(80 / 120, 300)).toBe(200);
    expect([1, 2, 3, 4].map((k) => researchRunsAt(k * RESEARCH_RUN_TICKS, 1 / 2))).toEqual([false, true, false, true]);
    expect(researchRunsAt(RESEARCH_RUN_TICKS + 1, 1)).toBe(false);
  });
});
