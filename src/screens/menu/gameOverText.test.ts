import { describe, expect, it } from "vitest";
import { GAME_OVER_TEXT } from "./gameOverText";

describe("game over stories", () => {
  for (const outcome of ["victory", "failure"] as const) {
    it(`${outcome}: en and uk keep the paragraph structure of the Russian original`, () => {
      const s = GAME_OVER_TEXT[outcome];
      expect(s.en).toHaveLength(s.ru.length);
      expect(s.uk).toHaveLength(s.ru.length);
      for (const p of [...s.en, ...s.uk])
        expect(p.trim().length).toBeGreaterThan(100);
    });
  }
});
