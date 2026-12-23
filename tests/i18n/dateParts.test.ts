import { expect, it } from "vitest";
import { dateParts } from "../../src/i18n/dateParts";

it("formats the game date with a translated month", () => {
  expect(dateParts("2177-01-01", (month) => month === "January" ? "Січень" : month))
    .toEqual({ day: "1", month: "Січень", year: "2177" });
});
