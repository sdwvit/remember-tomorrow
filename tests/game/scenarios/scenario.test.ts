import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenario, scenarioRow } from "../../../src/game/scenarios/scenario";

const dir = resolve(__dirname, "../../../public/json/scenarios");
const files = readdirSync(dir)
  .filter((f) => /\.scn\.json$/i.test(f))
  .map((f) => f.replace(/\.scn\.json$/i, ".SCN"))
  .sort();
const real = (f: string) => parseScenario(readFileSync(resolve(dir, f.replace(/\.scn$/i, ".scn.json"))));
const json = (o: object) => new TextEncoder().encode(JSON.stringify(o));

describe("real scenario files", () => {
  it("finds all 10", () => expect(files).toHaveLength(10));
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
      "Europe",
    ]);
  });
});

describe("synthetic headers", () => {
  const head = (extra: object = {}) => ({ description: { en: "b", uk: "в" }, time: [1, 2, 3, 4, 5], allow: ["Humans"], stars: [], tunnels: [], relations: [], globals: {}, settings: {}, ...extra });
  it("reads the description, time, races and technology scale", () => {
    expect(parseScenario(json(head({ technologyScale: 10 })))).toMatchObject({
      en: "b",
      uk: "в",
      races: ["HUMAN"],
      time: [1, 2, 3, 4, 5],
      technologyScale: 10,
    });
  });
  it("race names are case-insensitive", () => {
    expect(parseScenario(json(head({ allow: ["HUMANS", "vagalars"] }))).races).toEqual(["HUMAN", "VAGAL"]);
  });
  it("defaults: technologyScale 75", () => {
    expect(parseScenario(json(head()))).toMatchObject({ technologyScale: 75 });
  });
  it("unknown races and duplicates are dropped", () => {
    expect(parseScenario(json(head({ allow: ["Humans", "Humans", "Nobody", "Drils"] }))).races).toEqual(["HUMAN"]); // Drils are not playable
  });
  it("bad Time is ignored", () => {
    expect(parseScenario(json(head({ time: [1, 2] }))).time).toBeUndefined();
  });
  it("a file that is not a scenario JSON gives an empty header and its file name in the row", () => {
    expect(parseScenario(json([1]))).toMatchObject({ en: "", races: [], technologyScale: 75 });
    expect(parseScenario(new TextEncoder().encode("[Scenario]\nTime 0 0 0 0 0\n"))).toMatchObject({ en: "", races: [] });
    expect(scenarioRow("X.SCN", new TextEncoder().encode("[Scenario]"))).toMatchObject({ file: "X.SCN", en: "X.SCN" });
  });
});

describe("scenario file words", () => {
  it("a {en, uk} star name keeps its English text and remembers the Ukrainian one", async () => {
    const { nameWord, customNameUk } = await import("../../../src/game/scenarios/scenarioNames");
    expect(nameWord({ en: "Alpha Rat", uk: "Альфа Щура" })).toBe("Alpha Rat");
    expect(customNameUk("Alpha Rat")).toBe("Альфа Щура");
    expect(nameWord("Spica")).toBe("Spica");
  });
});

describe("a scenario read in full", () => {
  const scn = {
    description: { en: "Blitz" },
    time: [481, 4, 0, 1, 0],
    allow: ["Humans"],
    stars: [
      { name: "Spica", type: "Light blue giant", coord: [0, 0, 0], visited: [], planets: [{ type: "Rich", n: 1, owner: "Humans" }] },
      { name: "Kappa Piscium", type: "Red dwarf", coord: [1, 0, 0], visited: [], planets: [{ type: "Normal2", n: 0, owner: "Neutral" }] },
    ],
    tunnels: [{ a: "Spica", b: "Kappa Piscium", cost: 5 }],
    relations: [],
    globals: { playerRace: "Humans" },
    settings: {},
  };
  it("gives the stars, planets, tunnels (as star indexes) and the player race", async () => {
    const { parseScenarioFull } = await import("../../../src/game/scenarios/scenarioFull");
    const full = parseScenarioFull(json(scn));
    expect(full.header).toMatchObject({ en: "Blitz", races: ["HUMAN"] });
    expect(full.stars.map((s) => [s.name, s.type, s.planets[0].type, s.planets[0].owner])).toEqual([
      ["Spica", "Light blue giant", "Rich", "Humans"],
      ["Kappa Piscium", "Red dwarf", "Normal2", "Neutral"],
    ]);
    expect(full.tunnels).toEqual([{ a: 0, b: 1, cost: 5 }]);
    expect(full.playerRace).toBe("Humans");
    expect(full.warnings).toEqual([]);
  });
});
