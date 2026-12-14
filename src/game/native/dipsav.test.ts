import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDipsav } from "./dipsav";

const file = (slot: string) =>
  new Uint8Array(
    readFileSync(resolve(__dirname, "../fixtures", slot, "dipsav.11")),
  );

describe.each([
  ["native_save8", [116, 4]],
  ["native_save1", [116, 0]],
])("dipsav.11 of %s", (slot, lists) => {
  const d = parseDipsav(file(slot));
  it("reads the whole stream as one room", () => {
    expect(d.rooms).toEqual([{ a: 0, b: 287, name: "MAIN", version: "0.0" }]);
  });
  it("world counts are the rtq.gen header + 1", () => {
    const w = d.world;
    expect([
      w.vars.length,
      w.strings.length,
      w.classes.length,
      w.ints.length,
      w.objects.length,
    ]).toEqual([87, 9, 12, 40, 32]);
  });
  it("class tables hold the race attributes and the AI methods", () => {
    const race = d.world.classes[1]!;
    expect(
      race.attrs.some((a) => a.name === "RELATIONS" && a.value === 5),
    ).toBe(true);
    expect(race.methods.map((m) => m.name)).toContain("GETMAYATTACK");
    expect(race.methods).toHaveLength(132);
  });
  it("tick task lists", () => {
    expect(d.tickLists.map((l) => l.length)).toEqual(lists);
    const first = d.tickLists[0][0];
    expect(first.trees).toHaveLength(4);
    expect(
      first.trees
        .flat()
        .some((n) => n.type === 71 && n.text === '"GET MAY ATTACK 3"'),
    ).toBe(true);
  });
});

describe("class tables the save leaves out", () => {
  it("parses saves whose script world has absent class tables (count -1, nothing else written)", () => {
    const d = parseDipsav(
      new Uint8Array(
        readFileSync(
          resolve(__dirname, "../../../../tests/e2e/fixtures/slot8/dipsav.11"),
        ),
      ),
    );
    expect(d.world.classes.some((c) => c === null)).toBe(true);
    expect(d.tickLists[0].length).toBeGreaterThan(0);
  });
});
