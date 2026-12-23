import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../src/game/scenarios/scenarioFull";
import { createEngine } from "../../../src/game/engine";
import { RACES, type RaceCode } from "../../../src/game/engine/races";

const DIR = resolve(__dirname, "../../../public/json/scenarios");
const files = readdirSync(DIR)
  .filter((f) => /\.scn\.json$/i.test(f))
  .map((f) => f.replace(/\.scn\.json$/i, ".SCN"))
  .sort();

/** Independent count straight from the file's JSON: every planet entry, no scenario parser involved. */
const rawCounts = (bytes: Uint8Array): Record<string, number> => {
  const out: Record<string, number> = {};
  const j = JSON.parse(new TextDecoder("utf-8").decode(bytes)) as { stars: { planets: { owner: string }[] }[] };
  for (const s of j.stars) {
    for (const p of s.planets) {
      if (p.owner !== "Neutral") {
        const owner = p.owner;
        out[owner] = (out[owner] ?? 0) + 1;
      }
    }
  }
  return out;
};

// Starting planets of each faction as the FILES hold them (checked by hand against the raw text and, for KING, against the native
// dump native-save/fixtures/king/king_start.json: 1 planet per empire there too). Most scenarios give 1; the exceptions are listed explicitly.
const ONE = 1;
const native = (code: RaceCode) => RACES.find((r) => r.code === code)!.name;
const EXPECTED_MORE: Record<string, Record<string, number>> = {
  "Sphere.SCN": { [native("HUMAN")]: 2, [native("ERIAN")]: 2, [native("SHARA")]: 2 }, // every faction has 2
  "Peptide.SCN": { [native("URGAN")]: 2 }, // the others have 1
};

describe("starting planets per faction, every shipped scenario", () => {
  it("the scenario folder is not empty", () => expect(files.length).toBeGreaterThan(5));
  for (const f of files) {
    const bytes = new Uint8Array(readFileSync(resolve(DIR, f.replace(/\.scn$/i, ".scn.json"))));
    const scn = parseScenarioFull(bytes);
    const parsed: Record<string, number> = {};
    for (const s of scn.stars) {
      for (const p of s.planets) {
        if (p.owner !== "Neutral") {
          parsed[p.owner] = (parsed[p.owner] ?? 0) + 1;
        }
      }
    }
    const raw = rawCounts(bytes);
    describe(f, () => {
      it("the loader keeps every planet line of the file (none dropped, owners intact)", () => {
        expect(parsed).toEqual(raw);
        expect(scn.warnings).toEqual([]);
        expect(scn.stars.reduce((n, s) => n + s.planets.length, 0)).toBe(
          Object.values(raw).reduce((a, b) => a + b, 0) +
            scn.stars.flatMap((s) => s.planets).filter((p) => p.owner === "Neutral").length,
        );
      });
      for (const [faction, count] of Object.entries(raw)) {
        const want = EXPECTED_MORE[f]?.[faction] ?? ONE;
        it(`${faction} starts with ${want} planet${want > 1 ? "s" : ""}`, () => expect(count).toBe(want));
      }
      it("every playable (allowed) faction owns at least one planet", () => {
        for (const race of new TextDecoder("windows-1251").decode(bytes).matchAll(/^\s*allow\s+(\S+)/gim)) {
          expect(raw[race[1]] ?? 0).toBeGreaterThanOrEqual(1);
        }
      });
      it("the engine shows the same planets", () => {
        expect(createEngine({ scenario: bytes, seed: 1, economy: false }).snapshot().planets).toHaveLength(
          scn.stars.reduce((n, s) => n + s.planets.length, 0),
        );
      });
    });
  }
});
