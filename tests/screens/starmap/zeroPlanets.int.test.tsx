// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {} })) as never;
  for (const k of ["clientWidth", "clientHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, k, {
      configurable: true,
      get: () => (k === "clientWidth" ? 900 : 600),
    });
  }
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }

    disconnect() {}
  } as never;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Screen } from "../../../src/components/Screen/Screen";
import { createHost } from "../../../src/host/host";
import { useGame } from "../../../src/app/state/store";
import * as realPersist from "../../../src/app/state/persist";
import { mapScene, rightClickStar } from "../../helpers/starMap";

// A game where the player owns no planet at all (a new game with 0 owned planets): the real TheKingOnAHill.SCN stars, the player race is one nobody has.
const scn = (f: string) =>
  readFileSync(resolve(__dirname, "../../../public/json/scenarios", f.replace(/\.scn$/i, ".scn.json")));
const junk = (el: HTMLElement) => el.textContent!.match(/NaN|undefined|\[object|Infinity/g);
// the map is a canvas: its names and positions are checked in the scene it drew
const sceneJunk = (root: ParentNode) =>
  mapScene(root).stars.filter(
    (y) => /NaN|undefined|\[object|Infinity/.test(y.label) || !Number.isFinite(y.px + y.py + y.dim),
  );

const setup = async (explored: boolean, file = "TheKingOnAHill.SCN") => {
  const h = createHost({ fetchScenario: async () => scn(file) });
  await h.newGame({ scenario: file, race: "HUMAN", level: "NORM" });
  const g = useGame.getState();
  useGame.setState({
    playerRace: "Nobody",
    startStarId: null,
    fleets: [],
    systems: g.systems.map((s) => ({
      ...s,
      home: false,
      explored,
      planetList: s.planetList?.map((p) => ({ ...p, home: false })),
    })),
  });
  return h;
};

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
  cleanup();
});

describe("a player with 0 owned planets", () => {
  for (const [file, explored] of [
    ["TheKingOnAHill.SCN", true],
    ["TheKingOnAHill.SCN", false],
    ["Polypeptide.SCN", true],
    ["Polypeptide.SCN", false],
  ] as const) {
    it(`star map, star panel, neutral/enemy planet click, time widget (${file}, explored stars: ${explored})`, async () => {
      const h = await setup(explored, file);
      useGame.setState({ screen: "starmap" });
      const { container } = render(<Screen />);
      expect(mapScene(container).stars.length).toBeGreaterThan(5);
      expect(mapScene(container).stars.find((y) => y.home)).toBeUndefined();
      expect(junk(container)).toBeNull();
      expect(sceneJunk(container)).toEqual([]);
      // select every star in turn (right click selects), click every planet in its panel: nothing opens, nothing breaks
      for (const star of mapScene(container).stars.slice(0, 40)) {
        rightClickStar(star, { root: container });
        expect(mapScene(container).stars.find((y) => y.selected)?.id).toBe(star.id);
        for (const p of Array.from(container.querySelectorAll<HTMLElement>(".starpanel__planet"))) {
          fireEvent.click(p);
        }
        expect(junk(container)).toBeNull();
        expect(useGame.getState().screen).toBe("starmap"); // no own planet: a click opens nothing
      }
      expect(container.querySelector(".timew")).not.toBeNull();
      expect(junk(container.querySelector(".timew") as HTMLElement)).toBeNull();
      await h.terminate();
    });
  }

  it("the economy screen has nothing to show: no foreign planet is opened by default, no junk", async () => {
    const h = await setup(true);
    act(() => useGame.setState({ screen: "economy", economyPlanetId: null }));
    const { container } = render(<Screen />);
    expect(junk(container)).toBeNull();
    expect(container.querySelector(".eco__content")).toBeNull();
    expect(container.textContent).toContain("No planet selected");
    await h.terminate();
  });
});

describe("the PEPTIDE scenario as it starts (the player's own planet or none)", () => {
  it("the star map, every star panel and the economy screen show no junk", async () => {
    const h = createHost({ fetchScenario: async () => scn("Polypeptide.SCN") });
    await h.newGame({ scenario: "Polypeptide.SCN", race: "HUMAN", level: "NORM" });
    useGame.setState({ screen: "starmap" });
    const { container } = render(<Screen />);
    expect(mapScene(container).stars.length).toBeGreaterThan(100);
    expect(junk(container)).toBeNull();
    expect(sceneJunk(container)).toEqual([]);
    for (const star of mapScene(container).stars.slice(0, 60)) {
      rightClickStar(star, { root: container });
      expect(mapScene(container).stars.find((y) => y.selected)?.id).toBe(star.id);
      expect(junk(container)).toBeNull();
    }
    act(() => useGame.setState({ screen: "economy", economyPlanetId: null }));
    expect(junk(container)).toBeNull();
    await h.terminate();
  });
});
