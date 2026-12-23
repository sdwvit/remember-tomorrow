import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FloatingGameClock } from "../../../src/components/GameClock/GameClock";
import { game, useGame } from "../../../src/app/state/store";

beforeEach(() =>
  useGame.setState({
    date: "2030-02-04",
    paused: true,
    settings: { ...useGame.getState().settings, language: "en" },
  }),
);

describe("game clock", () => {
  it("sets speed with plain digits and leaves typing alone", async () => {
    const setSpeed = vi.spyOn(game, "setSpeed").mockImplementation(() => {});
    render(
      <>
        <FloatingGameClock />
        <input />
      </>,
    );
    await userEvent.keyboard("123{Control>}1{/Control}");
    await userEvent.type(screen.getByRole("textbox"), "123");
    expect(setSpeed.mock.calls).toEqual([[0], [3], [7]]);
  });

  it("shows the date and a click or Space toggles the pause", async () => {
    const setPaused = vi.spyOn(game, "setPaused").mockImplementation(() => {});
    render(<FloatingGameClock />);
    expect(screen.getByText("February")).toBeTruthy();
    await userEvent.click(screen.getByRole("button"));
    expect(setPaused).toHaveBeenLastCalledWith(false);
    await userEvent.keyboard(" ");
    expect(setPaused).toHaveBeenCalledTimes(2);
  });
});
