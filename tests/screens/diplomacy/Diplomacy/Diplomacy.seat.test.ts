import { describe, expect, it } from "vitest";
import { seatedRace } from "../../../../src/screens/diplomacy/Diplomacy/Diplomacy";

const row = (race: string, met: boolean, own = false) =>
  ({
    race,
    met,
    attitude: 0,
    attitudeMax: 1,
    band: "neutral",
    status: "neutral",
    partner: false,
    sharedScience: false,
    own,
  }) as const;

describe("seatedRace (native 00434930: the screen of a killed race moves to the player's empire)", () => {
  const rows = [
    row("Maloc", true, true),
    row("Peleng", true),
    row("Gaal", false),
  ];
  it("keeps a met empire", () =>
    expect(seatedRace(rows, "Peleng", "Maloc")).toBe("Peleng"));
  it("falls back to our own empire when the selected one is no longer met", () =>
    expect(seatedRace(rows, "Gaal", "Maloc")).toBe("Maloc"));
  it("falls back when the selected empire left the list", () =>
    expect(seatedRace(rows, "Human", "Maloc")).toBe("Maloc"));
  it("starts on our own empire", () =>
    expect(seatedRace(rows, undefined, "Maloc")).toBe("Maloc"));
});
