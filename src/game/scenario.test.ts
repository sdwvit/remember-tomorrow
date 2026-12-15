import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenario, scenarioRow } from "./scenario";

const dir = resolve(__dirname, "../../public/json/scenarios");
const files = readdirSync(dir)
  .filter((f) => /\.scn\.json$/i.test(f))
  .map((f) => f.replace(/\.scn\.json$/i, ".SCN"))
  .sort();
const real = (f: string) => parseScenario(readFileSync(resolve(dir, f.replace(/\.scn$/i, ".scn.json"))));
const enc1251 = (s: string) =>
  Uint8Array.from(
    [...s].map((c) => {
      const code = c.charCodeAt(0);
      if (code < 128) {
        return code;
      }
      if (code === 0x401) {
        return 0xa8;
      }
      if (code === 0x451) {
        return 0xb8;
      }
      return code - 0x410 + 0xc0;
    }),
  );
const ascii = (s: string) => new TextEncoder().encode(s);

describe("real scenario files", () => {
  it("finds all 9", () => expect(files).toHaveLength(9));
  it("every file has names, races and a time", () => {
    for (const f of files) {
      const h = real(f);
      expect(h.uk, f).toBeTruthy();
      expect(h.en, f).not.toBe("");
      expect(h.races.length, f).toBeGreaterThan(0);
      expect(h.time, f).toHaveLength(5);
    }
  });
  it("KING is human only", () => {
    const h = real("TheKingOnAHill.SCN");
    expect(h).toMatchObject({
      uk: "Король на пагорбі",
      en: "The King On a Hill",
      races: ["HUMAN"],
      technologyScale: 75,
    });
  });
  it("TRYPTOPH is human + vagal", () => expect(real("Tryptophan.SCN").races).toEqual(["HUMAN", "VAGAL"]));
  it("SPHERE", () => expect(real("Sphere.SCN").races).toEqual(["HUMAN", "SHARA", "ERIAN"]));
  it("2PART has all six races, time and TechnologyScale 60", () => {
    const h = real("Split2.SCN");
    expect([...h.races].sort()).toEqual(["ERIAN", "GAVAK", "HUMAN", "MAGEL", "SHARA", "VAGAL"]);
    expect(h.time).toEqual([2269, 18, 10, 9, 0]);
    expect(h.technologyScale).toBe(60);
  });
  it("English names", () => {
    expect(files.map((f) => real(f).en)).toEqual([
      "Blitz",
      "Cylinder",
      "Hold the Sirius",
      "Peptide",
      "Polypeptide",
      "Sphere",
      "Split 2",
      "The King On a Hill",
      "Tryptophan",
    ]);
  });
});

describe("synthetic headers", () => {
  it("keywords are case-insensitive", () => {
    const h = parseScenario(
      ascii('[SCENARIO]\nDESCRIPTION "a" "b"\nTIME 1 2 3 4 5\nALLOW Чуловеки\ntechnologyscale 10\n'),
    );
    expect(h).toMatchObject({
      ru: "a",
      en: "b",
      time: [1, 2, 3, 4, 5],
      technologyScale: 10,
    });
  });
  it("race names are case-insensitive (cp1251)", () => {
    const h = parseScenario(enc1251('[Scenario]\nDescription "x" "y"\nallow ЧУЛОВЕКИ\nallow вагалары\n'));
    expect(h.races).toEqual(["HUMAN", "VAGAL"]);
  });
  it("blank lines and CRLF are skipped", () => {
    const h = parseScenario(
      ascii('[Scenario]\r\n\r\nDescription "a" "b"\r\n\r\n\r\nTime 0 0 0 0 0\r\n\r\nallow Magellan\r\n'),
    );
    expect(h.ru).toBe("a");
    expect(h.time).toEqual([0, 0, 0, 0, 0]);
  });
  it("decodes cp1251 names", () => {
    const h = parseScenario(enc1251('[Scenario]\nDescription "Король" "King"\n'));
    expect(h.ru).toBe("Король");
  });
  it("defaults: technologyScale 75, no time, no races", () => {
    const h = parseScenario(ascii('[Scenario]\nDescription "a" "b"\n'));
    expect(h).toMatchObject({ technologyScale: 75, races: [] });
    expect(h.time).toBeUndefined();
  });
  it("unknown races and duplicates are dropped", () => {
    const h = parseScenario(enc1251("[Scenario]\nallow Чуловеки\nallow Чуловеки\nallow Nobody\n"));
    expect(h.races).toEqual(["HUMAN"]);
  });
  it("stops at the first non-header line (star data not read)", () => {
    const h = parseScenario(ascii('[Scenario]\nDescription "a" "b"\nRename [Stars]\nallow Чуловеки\n'));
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

describe("scenario file words", () => {
  it("English keys read as the native words, a {en, uk} star name keeps its English text", async () => {
    const { raceWord, planetWord, starTypeWord, nameWord, customNameUk } = await import("./scenarioNames");
    expect(raceWord("Humans")).toBe("Чуловеки");
    expect(raceWord("Neutral")).toBe("Ничья");
    expect(raceWord("Чуловеки")).toBe("Чуловеки");
    expect(planetWord("Normal2")).toBe("Нормальная2");
    expect(planetWord("Rich")).toBe("Богатая");
    expect(starTypeWord("Light blue giant")).toBe("Голубой гигант");
    expect(nameWord({ en: "Alpha Rat", uk: "Альфа Щура" })).toBe("Alpha Rat");
    expect(customNameUk("Alpha Rat")).toBe("Альфа Щура");
  });
});

describe("an old scenario file with the Russian words", () => {
  const old = {
    description: { ru: "Блиц", en: "Blitz" },
    time: [481, 4, 0, 1, 0],
    allow: ["Чуловеки"],
    stars: [
      { name: "Спика", type: "Голубой гигант", coord: [0, 0, 0], visited: [], planets: [{ type: "Богатая", n: 1, owner: "Чуловеки" }] },
      { name: "Каппа Рыб", type: "Красный карлик", coord: [1, 0, 0], visited: [], planets: [{ type: "Нормальная2", n: 0, owner: "Ничья" }] },
    ],
    tunnels: [{ a: "Спика", b: "Каппа Рыб", cost: 5 }],
    relations: [],
    globals: { playerRace: "Чуловеки" },
    settings: {},
  };
  it("still loads as before", async () => {
    const { parseScenarioFull } = await import("./scenarioFull");
    const scn = parseScenarioFull(new TextEncoder().encode(JSON.stringify(old)));
    expect(scn.header).toMatchObject({ ru: "Блиц", en: "Blitz", races: ["HUMAN"] });
    expect(scn.stars.map((s) => [s.name, s.type, s.planets[0].type, s.planets[0].owner])).toEqual([
      ["Спика", "Голубой гигант", "Богатая", "Чуловеки"],
      ["Каппа Рыб", "Красный карлик", "Нормальная2", "Ничья"],
    ]);
    expect(scn.tunnels).toEqual([{ a: 0, b: 1, cost: 5 }]);
    expect(scn.playerRace).toBe("Чуловеки");
    expect(scn.warnings).toEqual([]);
  });
});
