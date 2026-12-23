import { describe, expect, it } from "vitest";
import { parseRtqText, printRtqText } from "../../../../../src/game/engine/ai/vm/rtqtext";
import { readScriptText } from "../../../../../src/game/engine/ai/vm/scriptFile";

describe("rtq.rtq (the text form of the AI script, replaces rtq.gen + rtq.pht)", () => {
  const source = readScriptText();
  const gen = parseRtqText(source);

  it("has the native shape: header, root block, 287 phrases, class block", () => {
    expect(gen.header).toEqual([86, 8, 11, 39, 31]);
    expect(gen.tops[0].node.type).toBe(47);
    expect(gen.phrases.length).toBe(287);
    expect(gen.phrases[0]).toBe(gen.phrases[1]); // phrases 0 and 1 share one rule
    expect(gen.tops.at(-2)!.node.type).toBe(10);
  });

  it("is a fixed point of print(parse(text))", () => {
    expect(printRtqText(gen)).toBe(source);
  });
});
