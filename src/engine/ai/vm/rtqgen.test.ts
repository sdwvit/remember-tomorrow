import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRtqGen, rulesOf } from "./rtqgen";

describe("rtq.gen loader", () => {
  const gen = parseRtqGen(new Uint8Array(readFileSync("../game/rtq.gen")), new Uint8Array(readFileSync("../game/rtq.pht")));
  it("matches the python decoder's shape", () => {
    expect(gen.header).toEqual([86, 8, 11, 39, 31]);
    expect(gen.tops[0].offset).toBe(28);
    expect(gen.tops[0].node.type).toBe(47);
    expect(gen.tops[0].node.children.length).toBe(297);
    expect(rulesOf(gen).length).toBe(281);
    expect(gen.phrases.length).toBe(287);
    expect(gen.phrases[153]).toBe(rulesOf(gen)[152]); // method id N is phrase N
    expect(gen.tops.at(-2)!.node.type).toBe(10);
    expect(gen.tops.at(-1)!.node.type).toBe(11);
  });
});
