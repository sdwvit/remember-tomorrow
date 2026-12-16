import { describe, expect, it } from "vitest";
import { english, englishDeep, upgradeRecord } from "./migrateSave";

const enc = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
const dec = (s: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))));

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

describe("upgradeRecord", () => {
  const old = {
    date: "d",
    version: 1,
    meta: {},
    payload: {
      engine: {
        owners: { Чуловеки: 1 },
        planets: [{ type: "Богатая", owner: "Ничья" }],
        scenario: enc({ allow: ["Чуловеки"], stars: [{ type: "Желтый карлик" }] }),
      },
      scenarioFile: "X.SCN",
    },
  };
  it("a version 1 record gets the English words in the state and in the stored scenario", () => {
    const r = upgradeRecord(old, 2);
    const e = (r.payload as { engine: { owners: unknown; planets: unknown; scenario: string } }).engine;
    expect(r.version).toBe(2);
    expect(e.owners).toEqual({ Humans: 1 });
    expect(e.planets).toEqual([{ type: "Rich", owner: "Neutral" }]);
    expect(dec(e.scenario)).toEqual({ allow: ["Humans"], stars: [{ type: "Yellow dwarf" }] });
  });
  it("a record of the current version is untouched", () => {
    const cur = { ...old, version: 2 };
    expect(upgradeRecord(cur, 2)).toBe(cur);
  });
  it("a version 1 record that cannot be converted keeps its version: files of the original game, or a scenario kept as .SCN text", () => {
    const native = { ...old, payload: { native: { "A.DAT": new ArrayBuffer(1) } } };
    expect(upgradeRecord(native, 2).version).toBe(1);
    const text = {
      ...old,
      payload: { engine: { scenario: btoa("[Scenario]\nTime 1 2 3 4 5\n") }, scenarioFile: "X.SCN" },
    };
    expect(upgradeRecord(text, 2).version).toBe(1);
  });
});
