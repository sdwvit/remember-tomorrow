import { describe, expect, it } from "vitest";
import { journalText } from "./journalText";
import { raceLabel } from "../../lib/raceLabel";
import { tr } from "../../lib/i18n";

const tt = (lang: "en" | "uk") => (s: string) => tr(lang, s);
const row = (kind: number, args: string[], text = "РУССКИЙ ТЕКСТ") => ({
  kind,
  args,
  text,
});
const RUSSIAN = /[А-Яа-яЁё]/;

describe("journal rows in the UI language", () => {
  it("race names come out in en and uk, never Russian", () => {
    expect(raceLabel(tt("en"), "Шаратары")).toBe("Sharatars");
    expect(raceLabel(tt("uk"), "Шаратары")).toBe("Шаратари");
    expect(raceLabel(tt("en"), "Ничья")).toBe("Neutral");
    for (const lang of ["en", "uk"] as const) {
      for (const n of [
        "Шаратары",
        "Эрианцы",
        "Дрилы",
        "Гавакены",
        "Логане",
        "Магеланцы",
        "Чуловеки",
        "Вагалары",
        "Урганы",
      ]) {
        const label = raceLabel(tt(lang), n);
        expect(label, `${lang} ${n}`).not.toBe(n);
        if (lang === "en") expect(label).not.toMatch(RUSSIAN);
      }
    }
  });
  it("every posted kind is rebuilt from kind + args", () => {
    const en = tt("en");
    expect(journalText("en", en, row(9, ["Сол"]))).toBe("Planet captured: Сол"); // a star name is not translated
    expect(journalText("en", en, row(8, ["Урганы"]))).toBe(
      "Race destroyed: Urgans",
    );
    expect(journalText("en", en, row(10, ["Вагалары"]))).toBe(
      "Vagalars declared war on us!",
    );
    expect(journalText("en", en, row(10, ["Вагалары", "Эрианцы"]))).toBe(
      "Vagalars and Erians went to war!",
    );
    expect(journalText("en", en, row(11, ["Вагалары", "Эрианцы"]))).toBe(
      "Vagalars and Erians formed an alliance",
    );
    expect(journalText("en", en, row(3, []))).toBe(
      "Not enough resources to keep the fleet.",
    );
    expect(journalText("uk", tt("uk"), row(10, ["Вагалары"]))).toBe(
      "Вагалари оголосили нам війну!",
    );
    expect(journalText("uk", tt("uk"), row(8, ["Урганы"]))).toBe(
      "Расу повністю знищено: Урґани",
    );
  });
  it("a building name is translated; an unknown kind keeps the engine line", () => {
    expect(journalText("en", tt("en"), row(5, ["Железная Шахта"]))).toBe(
      "Building built: Iron Mine",
    );
    expect(journalText("en", tt("en"), row(99, []))).toBe("РУССКИЙ ТЕКСТ");
  });
});
