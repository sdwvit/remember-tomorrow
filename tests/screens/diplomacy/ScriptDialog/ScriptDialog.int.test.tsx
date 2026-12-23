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
import { render, screen, fireEvent, act } from "@testing-library/react";
import { Screen } from "../../../../src/components/Screen/Screen";
import { useGame } from "../../../../src/app/state/store";
import { host } from "../../../../src/host/host";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({ screen: "menu", inGame: false, dialog: null });
});

describe("script conversation modal", () => {
  it("is absent without a conversation", () => {
    render(<Screen />);
    expect(document.querySelector(".script-dialog")).toBeNull();
  });
  it("shows the text and sends the chosen option as an answerDialog command", () => {
    const dispatch = vi.spyOn(host, "dispatch").mockReturnValue(null);
    useGame.setState({
      dialog: {
        text: "Pick",
        parts: ["Pick"],
        speaker: 2,
        speakerRace: null,
        speakerCode: null,
        options: [
          { label: "A", labelParts: ["A"], value: 1 },
          { label: "B", labelParts: ["B"], value: 2 },
        ],
        waitForChoice: true,
      },
    });
    render(<Screen />);
    expect(screen.getByText("Pick")).toBeTruthy();
    fireEvent.click(screen.getByText("B"));
    expect(dispatch).toHaveBeenCalledWith({ type: "answerDialog", choice: 2 });
  });
  it("a show-only conversation has one dismiss button", () => {
    const dispatch = vi.spyOn(host, "dispatch").mockReturnValue(null);
    useGame.setState({
      dialog: {
        text: "Hi",
        parts: ["Hi"],
        speaker: 2,
        speakerRace: null,
        speakerCode: null,
        options: [],
        waitForChoice: false,
      },
    });
    render(<Screen />);
    fireEvent.click(screen.getByText("OK"));
    expect(dispatch).toHaveBeenCalledWith({ type: "answerDialog", choice: 0 });
  });
  it("a conversation with a speaking race opens the diplomacy screen with its options, a second click on the picked answer sends it, and the previous screen returns after the answer", () => {
    const dispatch = vi.spyOn(host, "dispatch").mockReturnValue(null);
    useGame.setState({
      screen: "starmap",
      diplomacy: { me: "Humans", entries: [] } as never,
      dialog: {
        text: "Hello",
        parts: ["Hello"],
        speaker: 2,
        speakerRace: 1,
        speakerCode: "VAGAL",
        options: [{ label: "Yes", labelParts: ["Yes"], value: 7 }],
        waitForChoice: true,
      },
    });
    render(<Screen />);
    expect(document.querySelector(".script-dialog")).toBeNull();
    expect(useGame.getState().screen).toBe("diplomacy");
    fireEvent.click(screen.getByText(/Yes/));
    expect(dispatch).not.toHaveBeenCalledWith({ type: "answerDialog", choice: 7 }); // the first click only picks the answer
    fireEvent.click(screen.getByText(/Yes/));
    expect(dispatch).toHaveBeenCalledWith({ type: "answerDialog", choice: 7 });
    act(() => useGame.setState({ dialog: null }));
    expect(useGame.getState().screen).toBe("starmap");
  });
});
