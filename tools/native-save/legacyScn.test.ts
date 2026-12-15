import { describe, expect, it } from "vitest";
import { parseNativeScenario, scnToJson } from "./legacyScn";
import { parseScenarioFull } from "../../src/game/scenarioFull";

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

const TEXT = `[Scenario]
Description "Блиц" "Blitz"
Time 481 4 0 1 0
allow Чуловеки
allow Вагалары
TechnologyScale 60
Rename [Stars]
star "Спика"
type "Голубой гигант"
coord 0, 0, 0
visited "Чуловеки"
planet "Богатая", 1, "Чуловеки"
planet "Нормальная2", 2, "Ничья"
end
star "Каппа Рыб"
type "Красный карлик"
coord 1, 0, 0
end
[Tonnels]
connect "Спика", "Каппа Рыб", 5
[Relations]
race "Чуловеки"
enemies "Шаратары"
partners "Вагалары" value 3
end
[Globals]
PlayerRace "Чуловеки"
`;

describe("the scenario text of an original save", () => {
  it("is read in the English words of the engine", () => {
    const s = parseNativeScenario(enc1251(TEXT));
    expect(s.header).toMatchObject({ en: "Blitz", races: ["HUMAN", "VAGAL"], technologyScale: 60, time: [481, 4, 0, 1, 0] });
    expect(s.stars.map((x) => [x.name, x.type])).toEqual([
      ["Спика", "Light blue giant"],
      ["Каппа Рыб", "Red dwarf"],
    ]);
    expect(s.stars[0].planets).toEqual([
      { type: "Rich", n: 1, owner: "Humans" },
      { type: "Normal2", n: 2, owner: "Neutral" },
    ]);
    expect(s.stars[0].visited).toEqual(["Humans"]);
    expect(s.tunnels).toEqual([{ a: 0, b: 1, cost: 5 }]);
    expect(s.races[0]).toMatchObject({ name: "Humans", enemies: ["Sharatars"], partners: ["Vagalars"], partnerLevel: { Vagalars: 3 } });
    expect(s.playerRace).toBe("Humans");
    expect(s.warnings).toEqual([]);
  });
  it("round-trips through the .scn.json the engine reads", () => {
    const s = parseNativeScenario(enc1251(TEXT));
    const back = parseScenarioFull(scnToJson(s));
    expect(back.stars).toEqual(s.stars);
    expect(back.tunnels).toEqual(s.tunnels);
    expect(back.races).toEqual(s.races);
    expect(back.playerRace).toBe("Humans");
    expect(back.header).toMatchObject({ en: "Blitz", races: ["HUMAN", "VAGAL"], technologyScale: 60 });
  });
  it("keywords are case-insensitive, blank lines and CRLF are skipped, unknown races are dropped", () => {
    const s = parseNativeScenario(enc1251('[SCENARIO]\r\n\r\nDESCRIPTION "a" "b"\r\nTIME 1 2 3 4 5\r\nALLOW ЧУЛОВЕКИ\r\nallow Nobody\r\nallow Чуловеки\r\n'));
    expect(s.header).toMatchObject({ en: "b", races: ["HUMAN"], time: [1, 2, 3, 4, 5], technologyScale: 75 });
  });
});
