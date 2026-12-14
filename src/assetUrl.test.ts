import { afterEach, expect, it, vi } from "vitest";
import { assetUrl } from "./assetUrl";

afterEach(() => vi.unstubAllEnvs());

it("keeps root paths as they are on the dev base", () => {
  expect(assetUrl("/plates/normal.png")).toBe("/plates/normal.png");
  expect(assetUrl("api/tech")).toBe("/api/tech");
});
it("prefixes a non-root base (GitHub Pages /repo/), with or without the leading slash", () => {
  vi.stubEnv("BASE_URL", "/rt/");
  expect(assetUrl("/plates/normal.png")).toBe("/rt/plates/normal.png");
  expect(assetUrl("api/lang/uk")).toBe("/rt/api/lang/uk");
  expect(assetUrl("")).toBe("/rt/");
});
