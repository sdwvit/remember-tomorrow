// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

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
import { act, render } from "@testing-library/react";
import { Screen } from "../../components/Screen/Screen";
import { useGame, game } from "../../app/store";
import {
  bgDim,
  depthIndex,
  dimFactor,
  laneWidth,
  liftColor,
  shadeColor,
} from "../starmap/mapStyle";

const S = (id: number, z: number, owner = "Чуловеки") => ({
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
const sys = (i: number) =>
  document.querySelectorAll<HTMLElement>(".starmap__system")[i];

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "starmap",
    inGame: true,
    scenarioFile: "KING.SCN",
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
    const dim = (i: number) =>
      parseFloat(sys(i).style.getPropertyValue("--dim"));
    const farFirst = [0, 1].sort((a, b) => dim(a) - dim(b));
    expect(dim(farFirst[0])).toBeLessThan(dim(farFirst[1]));
    set("depthShade", 100);
    expect(dim(farFirst[0])).toBeLessThan(dimFactor(0, 100) * 0.9);
    set("depthShade", 0);
    expect([dim(0), dim(1), dim(2)]).toEqual([1, 1, 1]);
    expect(
      document
        .querySelector<HTMLElement>(".starmap__tunnels line")!
        .style.getPropertyValue("--lane"),
    ).toBe("#b060ff"); // lanes follow: undimmed at shade 0
  });
});

describe("map contrast setting", () => {
  const lane = () =>
    document.querySelector<HTMLElement>(".starmap__tunnels line")!.style;
  const hex = (h: string) =>
    [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const lum = (h: string) =>
    hex(h)
      .map((v) => v / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);

  it("the lift is applied to the final dimmed colour: a far dim star differs between Off, Medium and High", () => {
    render(<Screen />);
    set("depthShade", 100);
    const far = [0, 1, 2].sort(
      (a, b) =>
        parseFloat(sys(a).style.getPropertyValue("--dim")) -
        parseFloat(sys(b).style.getPropertyValue("--dim")),
    )[0];
    const dim = parseFloat(sys(far).style.getPropertyValue("--dim"));
    const col = (lvl: number) => {
      set("mapContrast", lvl);
      return sys(far).style.getPropertyValue("--c");
    };
    const [off, med, high] = [col(0), col(1), col(2)];
    expect(off).toBe(shadeColor("#7dff7d", dim, 0));
    expect(med).toBe(shadeColor("#7dff7d", dim, 1));
    expect(high).toBe(shadeColor("#7dff7d", dim, 2));
    expect(new Set([off, med, high]).size).toBe(3);
    expect(lum(off)).toBeLessThan(0.22); // dimmed below 3:1
    expect(lum(med)).toBeGreaterThanOrEqual(0.215); // lifted to 3:1 (luminance 0.22)
    expect(lum(high)).toBeGreaterThanOrEqual(0.35); // 4.5:1 (0.355)
    expect(lum(high)).toBeGreaterThan(lum(med));
  });

  it("an unexplored far star is dimmed further and lifted too; lanes, width and backdrop follow the level", () => {
    useGame.setState({
      systems: [S(0, 0.3), { ...S(1, -0.3), explored: false }, S(2, 0)],
    });
    render(<Screen />);
    const dim1 = parseFloat(sys(1).style.getPropertyValue("--dim"));
    set("mapContrast", 0);
    expect(sys(1).style.getPropertyValue("--c")).toBe(
      shadeColor("#c8c8c8", dim1, 0),
    ); // unexplored: neutral grey, not the owner colour
    const labelColour = () => sys(1).style.getPropertyValue("--c");
    const offL = labelColour(),
      offLane = lane().getPropertyValue("--lane");
    expect(lane().getPropertyValue("--lw")).toBe("1px");
    expect(
      document
        .querySelector<HTMLElement>(".starmap__bg")!
        .style.getPropertyValue("--shade"),
    ).toBe(String(bgDim(0)));
    set("mapContrast", 1);
    expect(labelColour()).not.toBe(offL);
    expect(
      document
        .querySelector<HTMLElement>(".starmap__bg")!
        .style.getPropertyValue("--shade"),
    ).toBe("0.7");
    set("mapContrast", 2);
    expect(lane().getPropertyValue("--lw")).toBe("1.5px");
    expect(
      document
        .querySelector<HTMLElement>(".starmap__bg")!
        .style.getPropertyValue("--shade"),
    ).toBe("0.8");
    expect(lane().getPropertyValue("--lane")).not.toBe(offLane);
  });
});

describe("background setting", () => {
  const img = () =>
    document.querySelector<HTMLImageElement>(".starmap__bg img");
  it("off = none, a number = that picture, auto = the scenario hash", () => {
    render(<Screen />);
    const auto = img()!.getAttribute("src");
    expect(auto).toMatch(/\/starmap\/bg\/[1-9]\.jpg$/);
    set("background", 5);
    expect(img()!.getAttribute("src")).toBe("/ui/starmap/bg/5.jpg");
    set("background", -1);
    expect(img()).toBeNull();
    set("background", 0);
    expect(img()!.getAttribute("src")).toBe(auto);
  });
});
