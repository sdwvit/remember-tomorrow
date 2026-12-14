import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenario, scenarioRow } from "./scenario";

const dir = resolve(__dirname, "../../../game/SCENARIO");
const files = readdirSync(dir)
  .filter((f) => /\.scn$/i.test(f))
  .sort();
const real = (f: string) => parseScenario(readFileSync(resolve(dir, f)));
const enc1251 = (s: string) =>
  Uint8Array.from(
    [...s].map((c) => {
      const code = c.charCodeAt(0);
      return code < 128
        ? code
        : code === 0x401
          ? 0xa8
          : code === 0x451
            ? 0xb8
            : code - 0x410 + 0xc0;
    }),
  );
const ascii = (s: string) => new TextEncoder().encode(s);

describe("real scenario files", () => {
  it("finds all 9", () => expect(files).toHaveLength(9));
  it("every file has names, races and a time", () => {
    for (const f of files) {
      const h = real(f);
      expect(h.ru, f).not.toBe("");
      expect(h.en, f).not.toBe("");
      expect(h.races.length, f).toBeGreaterThan(0);
      expect(h.time, f).toHaveLength(5);
    }
  });
  it("KING is human only", () => {
    const h = real("KING.SCN");
    expect(h).toMatchObject({
      ru: "Король на холме",
      en: "The King On a Hill",
      races: ["HUMAN"],
      technologyScale: 75,
    });
  });
  it("TRYPTOPH is human + vagal", () =>
    expect(real("TRYPTOPH.SCN").races).toEqual(["HUMAN", "VAGAL"]));
  it("SPHERE", () =>
    expect(real("SPHERE.SCN").races).toEqual(["HUMAN", "SHARA", "ERIAN"]));
  it("2PART has all six races, time and TechnologyScale 60", () => {
    const h = real("2PART.SCN");
    expect([...h.races].sort()).toEqual([
      "ERIAN",
      "GAVAK",
      "HUMAN",
      "MAGEL",
      "SHARA",
      "VAGAL",
    ]);
    expect(h.time).toEqual([2269, 18, 10, 9, 0]);
    expect(h.technologyScale).toBe(60);
  });
  it("English names", () => {
    expect(files.map((f) => real(f).en)).toEqual([
      "Split 2",
      "Cylinder",
      "The King On a Hill",
      "Peptide",
      "Polypeptide",
      "Hold the Sirius",
      "Sphere",
      "Blitz",
      "Tryptophan",
    ]);
  });
});

describe("synthetic headers", () => {
  it("keywords are case-insensitive", () => {
    const h = parseScenario(
      ascii(
        '[SCENARIO]\nDESCRIPTION "a" "b"\nTIME 1 2 3 4 5\nALLOW Чуловеки\ntechnologyscale 10\n',
      ),
    );
    expect(h).toMatchObject({
      ru: "a",
      en: "b",
      time: [1, 2, 3, 4, 5],
      technologyScale: 10,
    });
  });
  it("race names are case-insensitive (cp1251)", () => {
    const h = parseScenario(
      enc1251(
        '[Scenario]\nDescription "x" "y"\nallow ЧУЛОВЕКИ\nallow вагалары\n',
      ),
    );
    expect(h.races).toEqual(["HUMAN", "VAGAL"]);
  });
  it("blank lines and CRLF are skipped", () => {
    const h = parseScenario(
      ascii(
        '[Scenario]\r\n\r\nDescription "a" "b"\r\n\r\n\r\nTime 0 0 0 0 0\r\n\r\nallow Magellan\r\n',
      ),
    );
    expect(h.ru).toBe("a");
    expect(h.time).toEqual([0, 0, 0, 0, 0]);
  });
  it("decodes cp1251 names", () => {
    const h = parseScenario(
      enc1251('[Scenario]\nDescription "Король" "King"\n'),
    );
    expect(h.ru).toBe("Король");
  });
  it("defaults: technologyScale 75, no time, no races", () => {
    const h = parseScenario(ascii('[Scenario]\nDescription "a" "b"\n'));
    expect(h).toMatchObject({ technologyScale: 75, races: [] });
    expect(h.time).toBeUndefined();
  });
  it("unknown races and duplicates are dropped", () => {
    const h = parseScenario(
      enc1251("[Scenario]\nallow Чуловеки\nallow Чуловеки\nallow Nobody\n"),
    );
    expect(h.races).toEqual(["HUMAN"]);
  });
  it("stops at the first non-header line (star data not read)", () => {
    const h = parseScenario(
      ascii(
        '[Scenario]\nDescription "a" "b"\nRename [Stars]\nallow Чуловеки\n',
      ),
    );
    expect(h.races).toEqual([]);
  });
  it("garbage without [Scenario] yields empty header", () => {
    expect(parseScenario(ascii('Description "a" "b"\n'))).toMatchObject({
      ru: "",
      en: "",
    });
  });
  it("bad Time is ignored", () => {
    expect(parseScenario(ascii("[Scenario]\nTime 1 2\n")).time).toBeUndefined();
  });
  it("missing description falls back to the file name in the row", () => {
    const r = scenarioRow("X.SCN", ascii("[Scenario]\nTime 0 0 0 0 0\n"));
    expect(r).toMatchObject({ file: "X.SCN", ru: "X.SCN", en: "X.SCN" });
  });
});
