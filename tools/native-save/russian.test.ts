import { describe, expect, it } from "vitest";
import { english, englishDeep } from "./russian";

describe("english", () => {
  it("maps race, neutral, planet and star type words, anything else is kept", () => {
    expect(english("Чуловеки")).toBe("Humans");
    expect(english("Ничья")).toBe("Neutral");
    expect(english("Нормальная2")).toBe("Normal2");
    expect(english("Богатая")).toBe("Rich");
    expect(english("Голубой гигант")).toBe("Light blue giant");
    expect(english("Красный карлик")).toBe("Red dwarf");
    expect(english("Sol")).toBe("Sol");
  });
  it("englishDeep maps values and keys, keeps bytes", () => {
    const b = new Uint8Array([1]);
    expect(englishDeep({ Чуловеки: [{ owner: "Ничья", b }] })).toEqual({ Humans: [{ owner: "Neutral", b }] });
  });
});
