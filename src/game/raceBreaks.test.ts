import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUkTable } from "./tech";
import { RACES as EMPIRES } from "../engine/races";
import { raceDescription, paragraphs, type RaceTexts } from "./diplomacy";
import { PARAGRAPH_STARTS } from "./raceBreaks";

const load = (l: string) =>
  parseUkTable(
    readFileSync(
      new URL(`../../../game/lang/${l}.tsv`, import.meta.url),
      "utf8",
    ),
  );
const tx: RaceTexts = { en: load("en"), uk: load("uk") };

describe("race description paragraphs", () => {
  it("every hand-placed break matches the native text exactly once", () => {
    for (const p of PARAGRAPH_STARTS) {
      const hits = EMPIRES.flatMap((e) =>
        (["en", "uk"] as const).map((l) =>
          raceDescription(tx, e.nativeName, l),
        ),
      ).filter((d) => d.includes(` ${p}`));
      expect(hits.length, p).toBe(1);
    }
  });
  it("every race has several paragraphs in both languages, none lost or altered", () => {
    for (const e of EMPIRES)
      for (const l of ["en", "uk"] as const) {
        const d = raceDescription(tx, e.nativeName, l);
        const ps = paragraphs(d);
        expect(ps.length, `${e.nativeName} ${l}`).toBeGreaterThanOrEqual(
          ["Шаратары", "Эрианцы", "Урганы", "Чуловеки"].includes(e.nativeName)
            ? 2
            : 3,
        );
        expect(ps.join(" ").replace(/\s+/g, " ")).toBe(d.replace(/\s+/g, " "));
      }
  });
});
