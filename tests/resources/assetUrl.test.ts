import { afterEach, expect, it, vi } from "vitest";
import { assetUrl } from "../../src/resources/assetUrl";

afterEach(() => vi.unstubAllEnvs());

it("keeps root paths as they are on the dev base", () => {
  expect(assetUrl("/ui/common/plates/normal.png")).toBe(
    "/ui/common/plates/normal.png",
  );
  expect(assetUrl("api/tech")).toBe("/api/tech");
});
it("prefixes a non-root base (GitHub Pages /repo/), with or without the leading slash", () => {
  vi.stubEnv("BASE_URL", "/rt/");
  expect(assetUrl("/ui/common/plates/normal.png")).toBe(
    "/rt/ui/common/plates/normal.png",
  );
  expect(assetUrl("api/lang/uk")).toBe("/rt/api/lang/uk");
  expect(assetUrl("")).toBe("/rt/");
});
