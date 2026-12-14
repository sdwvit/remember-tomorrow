import { describe, expect, it } from "vitest";
import { tr } from "./i18n";

describe("script dialog texts", () => {
  it("translate through tr() and keep the spaces the script glues pieces with", () => {
    expect(tr("uk", "Приветствуем тебя, ")).toBe("Вітаємо тебе, ");
    expect(tr("en", " не хочет войны! Пусть могучий сосед наш обретет хоть толику разума, и одумается. Пока мы не получим подтверждения вашим словам, ни один наш боевой корабль не выйдет из дока.")).toMatch(/^ does not want war!/);
  });
  it("unknown text stays as the script wrote it", () => {
    expect(tr("uk", "Что-то новое ")).toBe("Что-то новое ");
  });
});
