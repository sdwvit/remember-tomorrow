import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
const { tr, D } = await import("./i18n");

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
  it("has entries", () => expect(Object.keys(D).length).toBeGreaterThan(50));
  it.each(Object.entries(D))("%s has a non-empty uk and no ru", (_k, v) => {
    expect(v.uk.trim()).not.toBe("");
    expect(v).not.toHaveProperty("ru");
  });
  it("race names", () => {
    expect(tr("uk", "Humans")).toBe("Люди");
    expect(tr("uk", "Vagals")).toBe("Вагалари");
  });
});
