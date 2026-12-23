import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseLang, requires, unlocks, type Tech } from "../../../src/game/tech/tech";

const all = JSON.parse(readFileSync(resolve(__dirname, "../../../public/json/TECH.json"), "utf8")) as Tech[];
const uk = parseLang(readFileSync(resolve(__dirname, "../../../public/json/lang/uk.json"), "utf8"));

describe("TECH.json", () => {
  it("parses all 122 entries with unique ids and names", () => {
    expect(all).toHaveLength(122);
    expect(new Set(all.map((t) => t.id)).size).toBe(122);
    for (const t of all) {
      expect(t.name, t.id).not.toBe("");
    }
  });
  it("four fundamental sciences, 102 with a movie", () => {
    expect(
      all
        .filter((t) => t.category === "fundamental")
        .map((t) => t.id)
        .sort(),
    ).toEqual(["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"]);
    expect(all.filter((t) => t.movie)).toHaveLength(102);
    expect(
      all.filter((t) => t.category === "applied").length + all.filter((t) => t.category === "movie").length + 4,
    ).toBe(122);
  });
  it("parents resolve and points are read", () => {
    const ids = new Set(all.map((t) => t.id));
    for (const t of all) {
      for (const p of t.parents) {
        expect(ids.has(p.id), `${t.id} -> ${p.id}`).toBe(true);
      }
    }
    expect(all.find((t) => t.id === "FORCEFIELDS")).toMatchObject({
      name: "Force Fields",
      parents: [
        { id: "MATHEMATICS", points: 5399 },
        { id: "PHYSICS", points: 10000 },
      ],
    });
    const counts = new Map<number, number>();
    for (const t of all) {
      counts.set(t.parents.length, (counts.get(t.parents.length) ?? 0) + 1);
    }
    expect([...counts].sort()).toEqual([
      [0, 6],
      [1, 40],
      [2, 27],
      [3, 18],
      [4, 11],
      [5, 10],
      [6, 4],
      [7, 6],
    ]);
  });
  it("requires / unlocks", () => {
    expect(requires(all, "CONSTENG")).toEqual([{ id: "MATHEMATICS", points: 10 }]);
    expect(unlocks(all, "MATHEMATICS").map((t) => t.id)).toContain("CONSTENG");
  });
  it("Ukrainian table maps fundamentals", () => expect(uk.get("tech.PHYSICS")).toBe("Фізика"));
});
