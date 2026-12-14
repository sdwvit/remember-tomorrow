import { describe, expect, it } from "vitest";
import { tr } from "../../lib/i18n";
import { DIALOG_TEXT } from "../../lib/dataText";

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
  it.each(Object.entries(DIALOG_TEXT))(
    "%s has English and Ukrainian",
    (_k, v) => {
      expect(v.en.trim()).not.toBe("");
      expect(v.uk.trim()).not.toBe("");
    },
  );
});
