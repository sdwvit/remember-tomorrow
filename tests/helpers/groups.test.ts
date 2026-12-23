import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { groupGlobs, selectGroups, TEST_GROUPS } from "./groups";

const root = resolve(__dirname, "../..");
const testFiles = (dir: string): string[] =>
  readdirSync(resolve(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      return e.name === "node_modules" ? [] : testFiles(rel);
    }
    return /\.test\.tsx?$/.test(e.name) ? [rel] : [];
  });

describe("test groups", () => {
  it("every test file belongs to exactly one group", () => {
    const owners = new Map<string, string[]>();
    for (const [g, dirs] of Object.entries(TEST_GROUPS)) {
      for (const dir of dirs) {
        for (const f of testFiles(dir)) {
          owners.set(f, [...(owners.get(f) ?? []), g]);
        }
      }
    }
    expect(testFiles("src"), "place application tests in tests/").toEqual([]);
    const all = [...testFiles("tests"), ...testFiles("tools")];
    expect(all.filter((f) => !owners.has(f)), "add the directory to TEST_GROUPS in tests/helpers/groups.ts").toEqual([]);
    expect([...owners].filter(([, g]) => g.length > 1)).toEqual([]);
  });

  it("selectGroups: unset is all, a list picks, a - list excludes, a typo or a mix throws", () => {
    const all = ["a", "b", "c"];
    expect(selectGroups(undefined, all)).toEqual(all);
    expect(selectGroups("", all)).toEqual(all);
    expect(selectGroups("c,a", all)).toEqual(["a", "c"]);
    expect(selectGroups("-b", all)).toEqual(["a", "c"]);
    expect(() => selectGroups("x", all)).toThrow(/unknown group x/);
    expect(() => selectGroups("a,-b", all)).toThrow(/not both/);
  });

  it("groupGlobs expands every directory of a group", () => {
    expect(groupGlobs(["components"], ["*.test.ts"])).toEqual(["tests/components/**/*.test.ts"]);
    expect(groupGlobs(["lib"], ["*.test.ts"])).toEqual([
      "tests/i18n/**/*.test.ts",
      "tests/resources/**/*.test.ts",
      "tests/audio/**/*.test.ts",
      "tests/helpers/**/*.test.ts",
    ]);
  });
});
