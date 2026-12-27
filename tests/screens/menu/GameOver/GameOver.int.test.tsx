// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async (u: string) =>
    new Response(String(u).includes("win.en") ? "You rule the galaxy." : "")) as typeof fetch;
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
vi.mock("../../../../src/audio", async (orig) => ({
  ...(await orig<typeof import("../../../../src/audio")>()),
  setGameOverMusic: vi.fn(),
}));
import { render, screen, fireEvent, act } from "@testing-library/react";
import { Screen } from "../../../../src/components/Screen/Screen";
import { useGame } from "../../../../src/app/state/store";
import { host } from "../../../../src/host/host";
import { setGameOverMusic } from "../../../../src/audio";

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (async (u: string) => new Response(String(u).includes("win.en") ? "You rule the galaxy." : "")) as never,
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "starmap",
    inGame: true,
    gameOver: null,
    victory: undefined,
    settings: { ...useGame.getState().settings, language: "en" },
  });
});

describe("game-over screen", () => {
  it("names the empire that opened the Gate", () => {
    useGame.setState({ gameOver: "failure", victory: { winner: 0, condition: "technology" } });
    render(<Screen />);
    expect(screen.getByText("Sharatars — Technology victory")).toBeTruthy();
  });
  it("is absent while the game runs", () => {
    render(<Screen />);
    expect(document.querySelector(".gameover")).toBeNull();
  });
  it("victory: COL4NEW backdrop, story text, victory music; a click terminates the game and opens the menu", async () => {
    const terminate = vi.spyOn(host, "terminate").mockResolvedValue(undefined as never);
    useGame.setState({ gameOver: "victory" });
    render(<Screen />);
    expect(document.querySelector<HTMLImageElement>(".gameover__pic")!.src).toContain("/ui/menu/gameover/COL4NEW.jpg");
    expect(screen.getByText(/final battle/i)).toBeTruthy();
    expect(setGameOverMusic).toHaveBeenCalledWith("victory");
    await act(async () => {
      fireEvent.click(document.querySelector(".gameover")!);
    });
    expect(terminate).toHaveBeenCalled();
    expect(useGame.getState().screen).toBe("menu");
    expect(useGame.getState().gameOver).toBeNull();
    expect(document.querySelector(".gameover")).toBeNull();
    expect(setGameOverMusic).toHaveBeenLastCalledWith(null); // the click ends the game over music
  });
  it("failure: PERNEW backdrop", () => {
    useGame.setState({ gameOver: "failure" });
    render(<Screen />);
    expect(document.querySelector<HTMLImageElement>(".gameover__pic")!.src).toContain("/ui/menu/gameover/PERNEW.jpg");
    expect(setGameOverMusic).toHaveBeenCalledWith("failure");
  });
});
