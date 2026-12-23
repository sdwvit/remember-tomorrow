// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  for (const k of ["clientWidth", "clientHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  }
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }

    disconnect() {}
  } as never;
});
import { act, render } from "@testing-library/react";
import { Screen } from "../../../src/components/Screen/Screen";
import { useGame, game } from "../../../src/app/state/store";
import { mapScene, mapStar } from "../../helpers/starMap";
import { bgDim, depthIndex, dimFactor, laneWidth, liftColor, shadeColor } from "../../../src/screens/starmap/mapStyle";

const S = (id: number, z: number, owner = "Humans") => ({
  id,
  name: `S${id}`,
  x: 0.3 + id * 0.1,
  y: 0.5,
  z,
  owner,
  planets: 1,
  pop: "0",
  note: "",
  explored: true,
});
const set = <K extends keyof ReturnType<typeof useGame.getState>["settings"]>(
  k: K,
  v: ReturnType<typeof useGame.getState>["settings"][K],
) => act(() => game.setSetting(k, v));
const sys = (i: number) => mapStar(i); // star S<i> as drawn (the scene is ordered by depth, not by id)

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "starmap",
    inGame: true,
    scenarioFile: "TheKingOnAHill.SCN",
    systems: [S(0, 0.3), S(1, -0.3), S(2, 0)],
    tunnels: [{ a: 0, b: 1, cost: 1 }],
  });
  game.setSetting("depthShade", 50);
  game.setSetting("mapContrast", 1);
  game.setSetting("background", 0);
});

describe("mapStyle (native formulas)", () => {
  it("dim factor: 1 at index 0 or shade 0, 1 - 0.85 * shade at index 9", () => {
    expect(dimFactor(0, 100)).toBe(1);
    expect(dimFactor(9, 0)).toBe(1);
    expect(dimFactor(9, 100)).toBeCloseTo(0.15);
    expect(dimFactor(9, 50)).toBeCloseTo(0.575);
    expect(depthIndex(1)).toBe(0);
    expect(depthIndex(0)).toBe(9);
  });
  it("contrast lifts a dark colour, keeps a bright one, level 0 changes nothing; High lifts more", () => {
    expect(liftColor("#0a1a40", 0)).toBe("#0a1a40");
    expect(liftColor("#ffffff", 2)).toBe("#ffffff");
    const med = liftColor("#0a1a40", 1),
      high = liftColor("#0a1a40", 2);
    expect(med).not.toBe("#0a1a40");
    expect(high).not.toBe(med);
    expect(laneWidth(0)).toBe(1);
    expect(laneWidth(1)).toBe(1);
    expect(laneWidth(2)).toBe(1.5);
  });
});

describe("depth shade setting", () => {
  it("far stars dim by the setting, near ones never; 0 turns it off", () => {
    render(<Screen />);
    const dim = (i: number) => sys(i).dim;
    const farFirst = [0, 1].sort((a, b) => dim(a) - dim(b));
    expect(dim(farFirst[0])).toBeLessThan(dim(farFirst[1]));
    set("depthShade", 100);
    expect(dim(farFirst[0])).toBeLessThan(dimFactor(0, 100) * 0.9);
    set("depthShade", 0);
    expect([dim(0), dim(1), dim(2)]).toEqual([1, 1, 1]);
    expect(mapScene().lanes[0].color).toBe("#b060ff"); // lanes follow: undimmed at shade 0
  });
});

describe("map contrast setting", () => {
  const lane = () => mapScene().lanes[0];
  const hex = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const lum = (h: string) =>
    hex(h)
      .map((v) => v / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);

  it("a race's colour is never changed by the contrast level; an unowned far star's dimmed grey is lifted", () => {
    useGame.setState({ systems: [S(0, 0.3), S(1, -0.3, ""), S(2, 0)] });
    render(<Screen />);
    set("depthShade", 100);
    const col = (id: number, lvl: number) => {
      set("mapContrast", lvl);
      return sys(id).color;
    };
    const race = [0, 1, 2].map((lvl) => col(0, lvl));
    expect(race[0]).toBe(shadeColor("#6464B0", sys(0).dim, 0));
    expect(new Set(race).size).toBe(1);
    const dim = sys(1).dim;
    const [off, med, high] = [0, 1, 2].map((lvl) => col(1, lvl));
    expect(off).toBe(shadeColor("#c8c8c8", dim, 0));
    expect(med).toBe(shadeColor("#c8c8c8", dim, 1));
    expect(high).toBe(shadeColor("#c8c8c8", dim, 2));
    expect(new Set([off, med, high]).size).toBe(3);
    expect(lum(med)).toBeGreaterThanOrEqual(0.215); // lifted to 3:1 (luminance 0.22)
    expect(lum(high)).toBeGreaterThan(lum(med));
  });

  it("an unexplored far star is dimmed further and lifted too; lanes, width and backdrop follow the level", () => {
    useGame.setState({
      systems: [S(0, 0.3), { ...S(1, -0.3), explored: false }, S(2, 0)],
    });
    render(<Screen />);
    const dim1 = sys(1).dim;
    set("mapContrast", 0);
    expect(sys(1).color).toBe(shadeColor("#c8c8c8", dim1, 0)); // unexplored: neutral grey, not the owner colour
    const labelColour = () => sys(1).color;
    const offL = labelColour(),
      offLane = lane().color;
    expect(lane().width).toBe(1);
    expect(mapScene().bg!.shade).toBe(bgDim(0));
    set("mapContrast", 1);
    expect(labelColour()).not.toBe(offL);
    expect(mapScene().bg!.shade).toBe(0.7);
    set("mapContrast", 2);
    expect(lane().width).toBe(1.5);
    expect(mapScene().bg!.shade).toBe(0.8);
    expect(lane().color).not.toBe(offLane);
  });
});

describe("background setting", () => {
  const img = () => mapScene().bg?.src ?? null;
  it("off = none, a number = that picture, auto = the scenario hash", () => {
    render(<Screen />);
    const auto = img();
    expect(auto).toMatch(/\/starmap\/bg\/[1-9]\.jpg$/);
    set("background", 5);
    expect(img()).toBe("/ui/starmap/bg/5.jpg");
    set("background", -1);
    expect(img()).toBeNull();
    set("background", 0);
    expect(img()).toBe(auto);
  });
});
