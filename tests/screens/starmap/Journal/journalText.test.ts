import { describe, expect, it } from "vitest";
import { journalText } from "../../../../src/screens/starmap/Journal/journalText";
import { raceLabel } from "../../../../src/i18n/raceLabel";
import { tr } from "../../../../src/i18n/i18n";

const tt = (lang: "en" | "uk") => (s: string) => tr(lang, s);
const row = (kind: number, args: string[], text = "РУССКИЙ ТЕКСТ") => ({
  kind,
  args,
  text,
});
const RUSSIAN = /[А-Яа-яЁё]/;

describe("journal rows in the UI language", () => {
  it("race names come out in en and uk, never Russian", () => {
    expect(raceLabel(tt("en"), "Sharatars")).toBe("Sharatars");
    expect(raceLabel(tt("uk"), "Sharatars")).toBe("Шаратари");
    expect(raceLabel(tt("en"), "Neutral")).toBe("Neutral");
    for (const lang of ["en", "uk"] as const) {
      for (const n of [
        "Sharatars",
        "Erians",
        "Drils",
        "Gavakens",
        "Loganes",
        "Magellanians",
        "Humans",
        "Vagalars",
        "Urgans",
      ]) {
        const label = raceLabel(tt(lang), n);
        if (lang === "en") {
          expect(label).toBe(n);
        } else {
          expect(label, n).not.toBe(n);
        }
      }
    }
  });
  it("every posted kind is rebuilt from kind + args", () => {
    const en = tt("en");
    expect(journalText("en", en, row(9, ["Сол"]))).toBe("Planet captured: Сол"); // a star name goes through t (unknown names stay as they are)
    expect(journalText("en", en, row(8, ["Urgans"]))).toBe("Race destroyed: Urgans");
    expect(journalText("en", en, row(10, ["Vagalars"]))).toBe("Vagalars declared war on us!");
    expect(journalText("en", en, row(10, ["Vagalars", "Erians"]))).toBe("Vagalars and Erians went to war!");
    expect(journalText("en", en, row(11, ["Vagalars", "Erians"]))).toBe("Vagalars and Erians formed an alliance");
    expect(journalText("en", en, row(3, []))).toBe("Not enough resources to keep the fleet.");
    expect(journalText("uk", tt("uk"), row(10, ["Vagalars"]))).toBe("Вагалари оголосили нам війну!");
    expect(journalText("uk", tt("uk"), row(8, ["Urgans"]))).toBe("Расу повністю знищено: Урґани");
  });
  it("a building name is translated; an unknown kind keeps the engine line", () => {
    expect(journalText("en", tt("en"), row(5, ["Iron Mine"]))).toBe("Building built: Iron Mine");
    expect(journalText("en", tt("en"), row(99, []))).toBe("РУССКИЙ ТЕКСТ");
  });
});
