import { describe, expect, it } from "vitest";
import { tr } from "../../../src/i18n/i18n";
import EN from "../../../public/json/lang/en.json";
import UK from "../../../public/json/lang/uk.json";

describe("script dialog texts", () => {
  it("translate through tr() and keep the spaces the script glues pieces with", () => {
    expect(tr("en", "we_greet_you ")).toMatch(
      /^We greet you, star brothers.* $/,
    );
    expect(tr("uk", "we_greet_you ")).toMatch(/^Вітаємо вас.* $/);
  });
  it("a case form has its own key", () => {
    expect(tr("en", "sharatar_empire_gen")).toBe("Sharatar Empire");
    expect(tr("uk", "sharatar_empire_gen")).toBe("Шаратарської Імперії");
    expect(tr("uk", "sharatar_empire")).toBe("Шаратарська Імперія");
  });
  it("unknown key shows as written", () => {
    expect(tr("uk", "Something new ")).toBe("Something new ");
  });
  it.each(Object.keys(EN).filter((k) => k.startsWith("say.")))("%s has English and Ukrainian", (k) => {
    expect((EN as Record<string, string>)[k].trim()).not.toBe("");
    expect((UK as Record<string, string>)[k]?.trim()).toBeTruthy();
  });
});
