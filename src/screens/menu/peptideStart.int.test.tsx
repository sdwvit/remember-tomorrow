// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
  for (const k of ["clientWidth", "clientHeight"] as const)
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }
    unobserve() {}
    disconnect() {}
  } as never;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Screen } from "../../components/Screen/Screen";
import { createHost, RACE_NAME } from "../../host/host";
import { useGame } from "../../app/store";
import * as realPersist from "../../app/persist";

// PEPTIDE for every race the menu offers: what the player sees must show exactly one own planet (the race's home), end to end through the real host.
const bytes = readFileSync(
  resolve(__dirname, "../../../../game/SCENARIO/PEPTIDE.SCN"),
);
const RACES = ["SHARA", "ERIAN", "GAVAK", "MAGEL", "HUMAN", "VAGAL"] as const;

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
  cleanup();
});

describe("PEPTIDE: the chosen race starts with its home planet", () => {
  for (const code of RACES) {
    it(`${code}: store, star map, star panel, economy`, async () => {
      const h = createHost({ fetchScenario: async () => bytes });
      expect(
        await h.newGame({ scenario: "PEPTIDE.SCN", race: code, level: "NORM" }),
      ).toBe(true);
      const g = useGame.getState();
      const ru = RACE_NAME[code];
      expect(g.playerRace).toBe(ru);
      const own = g.systems.flatMap((s) =>
        (s.planetList ?? [])
          .filter((p) => p.owner === ru)
          .map((p) => ({ s, p })),
      );
      expect(own).toHaveLength(1);
      expect(own[0].p.home).toBe(true);
      expect(own[0].s.home).toBe(true);
      expect(g.startStarId).toBe(own[0].s.id);

      useGame.setState({ screen: "starmap" });
      const { container } = render(<Screen />);
      expect(container.querySelectorAll(".starmap__system--home")).toHaveLength(
        1,
      );
      // select the home star, its panel lists the planet and clicking it opens the economy screen on it
      const homeEl = container.querySelector<HTMLElement>(
        ".starmap__system--home",
      )!;
      fireEvent.pointerDown(homeEl, {
        button: 2,
        clientX: 400,
        clientY: 300,
        pointerId: 1,
      });
      fireEvent.pointerUp(homeEl, {
        button: 2,
        clientX: 400,
        clientY: 300,
        pointerId: 1,
      });
      const planets = Array.from(
        container.querySelectorAll<HTMLElement>(".starpanel__planet"),
      );
      expect(planets.length).toBeGreaterThan(0);
      expect(
        container.querySelectorAll(".starpanel__planet.is-own"),
      ).toHaveLength(1); // the panel marks the own planet (a link)
      expect(container.querySelector(".starmap__owner")).not.toBeNull(); // the home star shows its owner mark
      expect(container.querySelector(".starpanel__leader")).not.toBeNull(); // econ known: the empire's leader picture
      for (const p of planets) fireEvent.click(p);
      expect(useGame.getState().screen).toBe("economy");
      expect(useGame.getState().economyPlanetId).toBe(own[0].p.id);
      // every scenario has a generated engine economy now: the own planet has econ, the panel shows the leader, the economy screen opens on it
      expect(
        g.systems.flatMap((s) => s.planetEcon ?? []).length,
      ).toBeGreaterThan(0);
      cleanup();
      act(() => useGame.setState({ screen: "economy", economyPlanetId: null }));
      const eco = render(<Screen />).container;
      expect(eco.textContent).not.toMatch(/NaN|undefined|\[object|Infinity/);
      expect(eco.querySelector(".eco__content")).not.toBeNull(); // default planet = the player's own
      expect(eco.textContent).not.toContain("No planet selected");
      h.terminate();
    });
  }
});
