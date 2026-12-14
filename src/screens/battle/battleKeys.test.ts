import { describe, expect, it } from "vitest";
import { BATTLE_KEYS } from "./battleKeys";
import { D } from "../../lib/i18n";

describe("battle key help table", () => {
  it("lists every hotkey once, each with an action that has a uk translation", () => {
    expect(new Set(BATTLE_KEYS.map((k) => k.key)).size).toBe(
      BATTLE_KEYS.length,
    );
    for (const k of BATTLE_KEYS) expect(D[k.action]?.uk, k.action).toBeTruthy();
    expect(BATTLE_KEYS.map((k) => k.key)).toEqual(
      expect.arrayContaining(["Space", "Esc", "Ctrl + A", "F1 - F10"]),
    );
  });
});
