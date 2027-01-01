import { expect, it, vi } from "vitest";
import ships from "../../../public/json/economy/ships.json";
import { shipSpinOf, shipSpinsReady } from "../../../src/screens/economy/shipSpins";

it("loads dedicated Logan economy strips for L6 through L9", async () => {
  vi.stubGlobal("fetch", async () => ({ json: async () => ships }));
  try {
    await shipSpinsReady();
    for (const [body, name] of [
      [69, "Loganes-LightCruiser"],
      [70, "Loganes-HeavyCruiser"],
      [71, "Loganes-Battlecruiser"],
      [72, "Loganes-Dreadnought"],
    ] as const) {
      const spin = shipSpinOf(body);
      expect(spin?.url).toContain(`/ui/economy/ships/${name}.png`);
      expect(spin?.frames).toBe(64);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
