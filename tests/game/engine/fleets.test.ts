import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine } from "../../../src/game/engine/index";
import { fleetsFromDump, type FleetsDump } from "../../../src/game/engine/fleets";

describe("king_fleets.json", () => {
  const dump = JSON.parse(
    readFileSync(resolve(__dirname, "../../../tools/native-save/fixtures/king/king_fleets.json"), "utf8"),
  ) as FleetsDump;
  const king = readFileSync(
    resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"),
  );
  it("new game has none, end has 24 on valid stars", () => {
    expect(fleetsFromDump(dump, "afterNewGame")).toHaveLength(0);
    const fleets = fleetsFromDump(dump, "end");
    expect(fleets).toHaveLength(24);
    const s = createEngine({ scenario: king, seed: 1, fleets }).snapshot();
    expect(s.fleets).toHaveLength(24);
    expect(
      s.fleets.every(
        (f) => f.shipCount > 0 && s.stars[f.fromStarId ?? 0] !== undefined,
      ),
    ).toBe(true);
    expect(s.fleets.filter((f) => f.starId === null)).toHaveLength(7);
  });
});
