import { describe, expect, it } from "vitest";
import { dialogView, raceOfScript } from "../../../../src/game/engine/views/dialogView";

const request = (speaker: number) => ({
  text: "ab",
  parts: ["a", "b"],
  options: [],
  waitForChoice: false,
  speaker,
});

describe("dialogView", () => {
  it("maps the class scope race + 2 back to the race and its portrait code", () => {
    expect(dialogView(request(2))).toMatchObject({
      speakerRace: 0,
      speakerCode: "SHARA",
    });
    expect(dialogView(request(9))).toMatchObject({
      speakerRace: 7,
      speakerCode: "VAGAL",
    });
  });
  it("global scopes speak as no race; no request gives no view", () => {
    expect(raceOfScript(0)).toBeNull();
    expect(raceOfScript(1)).toBeNull();
    expect(dialogView(null)).toBeNull();
  });
});
