import { describe, expect, it } from "vitest";
import { GAME_OVER_TEXT } from "./gameOverText";
import { D } from "../../lib/dataText";

describe("game over stories", () => {
  for (const outcome of ["victory", "failure"] as const) {
    it(`${outcome}: every English paragraph has a Ukrainian translation`, () => {
      for (const p of GAME_OVER_TEXT[outcome]) {
        expect(p.trim().length).toBeGreaterThan(100);
        expect(D[p]?.uk.trim().length).toBeGreaterThan(100);
      }
    });
  }
});
