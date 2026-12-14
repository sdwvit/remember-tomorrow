// Fleets from the native dump (engine/fixtures/king_fleets.json, 2051-08: 24 fleets) through the real engine, the host mapping and the star map.
import { readFileSync } from "node:fs";
// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  for (const k of ["clientWidth", "clientHeight"] as const)
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }
    unobserve() {}
    disconnect() {}
  } as never;
});
import { render } from "@testing-library/react";
import { createEngine } from "../engine";
import type { FleetInit } from "../engine/types";
import { parseScenarioFull } from "../game/scenarioFull";
import { useGame } from "../app/store";
import { Screen } from "../components/Screen/Screen";
import { toFleets, toSystems } from "./host";

const dump = JSON.parse(
  readFileSync(`${process.cwd()}/src/engine/fixtures/king_fleets.json`, "utf8"),
);
const late = dump.snapshots.at(-1).fleets as {
  name: string;
  owner: number;
  star: number;
  moving: boolean;
  ships: { design: number }[];
}[];
const bytes = new Uint8Array(
  readFileSync(`${process.cwd()}/../game/SCENARIO/KING.SCN`),
);
const init: FleetInit[] = late.map((f, i) => ({
  id: i,
  owner: f.owner,
  starId: f.moving ? null : f.star,
  name: f.name,
  ships: f.ships.map((s) => ({ class: s.design, count: 1 })),
}));

describe("fleets from the native dump", () => {
  it("map into the star frame and land on their stars", () => {
    const snap = createEngine({
      scenario: bytes,
      seed: 1,
      fleets: init,
    }).snapshot();
    const scn = parseScenarioFull(bytes);
    const fl = toFleets(snap, scn),
      sys = toSystems(snap, scn);
    expect(fl).toHaveLength(late.length);
    for (const f of fl) {
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x).toBeLessThanOrEqual(1);
      if (f.starId != null)
        expect([f.x, f.y, f.z]).toEqual([
          sys[f.starId].x,
          sys[f.starId].y,
          sys[f.starId].z,
        ]);
    }
  });

  it("the star map draws a marker for each", () => {
    const snap = createEngine({
      scenario: bytes,
      seed: 1,
      fleets: init,
    }).snapshot();
    const scn = parseScenarioFull(bytes);
    useGame.setState({
      screen: "starmap",
      inGame: true,
      playerRace: toFleets(snap, scn)[0].owner, // fleets show for the player or at explored stars
      systems: toSystems(snap, scn),
      fleets: toFleets(snap, scn),
      tunnels: scn.tunnels,
      scenarioFile: "KING.SCN",
    });
    render(<Screen />);
    expect(document.querySelectorAll(".starmap__fleet").length).toBeGreaterThan(
      0,
    ); // those inside the viewport
  });
});
