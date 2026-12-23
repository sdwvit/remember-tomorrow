import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
const { tr, keyText } = await import("../../src/i18n/i18n");
const { readFileSync } = await import("node:fs");
const UK: Record<string, string> = JSON.parse(readFileSync(`${__dirname}/../../public/json/lang/uk.json`, "utf8"));
const ui = Object.entries(UK).filter(([k]) => k.startsWith("ui."));

describe("tr", () => {
  it("en returns the key", () => expect(tr("en", "New game")).toBe("New game"));
  it("uk translates", () => expect(tr("uk", "New game")).toBe("Нова гра"));
  it("unknown key falls back to English", () => {
    expect(tr("uk", "No such text")).toBe("No such text");
  });
  it("Object.prototype names are not translations", () => {
    expect(tr("uk", "toString")).toBe("toString");
  });
});

describe("dictionary", () => {
  it("has entries", () => expect(ui.length).toBeGreaterThan(50));
  it.each(ui)("%s has a non-empty uk", (_k, v) => {
    expect(v.trim()).not.toBe("");
  });
  it("race names", () => {
    expect(tr("uk", "Humans")).toBe("Люди");
    expect(tr("uk", "Vagals")).toBe("Вагалари");
  });
});

describe("game over stories", () => {
  it.each(["victory", "failure"])("outcome.%s exists in en and uk", (o) => {
    for (const lang of ["en", "uk"] as const) {
      expect(keyText(`outcome.${o}`, lang)?.trim().length).toBeGreaterThan(100);
    }
  });
});
