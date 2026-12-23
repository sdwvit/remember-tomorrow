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
import { readFileSync } from "node:fs";
import { render, screen, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Screen } from "../../../../src/components/Screen/Screen";
import { useGame, game } from "../../../../src/app/state/store";
import { mapScene } from "../../../helpers/starMap";

const S = (id: number) => ({
  id,
  name: `S${id}`,
  x: 0.3 + id * 0.1,
  y: 0.5,
  z: 0,
  owner: "Humans",
  planets: 1,
  pop: "0",
  note: "",
  explored: true,
});
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "starmap",
    inGame: true,
    systems: [S(0), S(1)],
    settingsOpen: false,
  });
});

describe("Settings over the star map", () => {
  it("F10 opens it on top of the live map; Esc closes it and stays on the map", async () => {
    render(<Screen />);
    fireEvent.keyDown(window, { key: "F10" });
    expect(useGame.getState().settingsOpen).toBe(true);
    const dlg = document.querySelector(".starmap .settings")!;
    expect(dlg).not.toBeNull();
    expect(mapScene().stars).toHaveLength(2); // the map is still drawn underneath
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useGame.getState().settingsOpen).toBe(false);
    expect(useGame.getState().screen).toBe("starmap"); // the Esc went to the dialog, not to the map's "back to menu"
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useGame.getState().screen).toBe("menu");
  });

  it("the map underneath is inert while the dialog is open (keys ignored)", () => {
    render(<Screen />);
    act(() => game.options());
    fireEvent.keyDown(window, { key: "Home" });
    fireEvent.keyDown(window, { key: " " });
    expect(useGame.getState().screen).toBe("starmap");
  });

  it("only the panel is translucent (alpha 0.8); no dimming layer hides the map", () => {
    const css = readFileSync(`${process.cwd()}/src/screens/menu/Settings/Settings.css`, "utf8");
    expect(css).toMatch(/\.settings__panel \{[^}]*background: rgba\(5, 26, 24, 0\.8\)/);
    expect(css).toMatch(/\.settings \{[^}]*background: none/);
  });

  it("on the Map tab over the real map there is no separate preview", async () => {
    const u = userEvent.setup();
    render(<Screen />);
    act(() => game.options());
    await u.click(screen.getByText("Map"));
    expect(document.querySelector(".settings__preview")).toBeNull();
  });
});
