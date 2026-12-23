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
