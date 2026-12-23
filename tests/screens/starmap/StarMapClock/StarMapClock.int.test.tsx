import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StarMapClock } from "../../../../src/screens/starmap/StarMapClock/StarMapClock";

describe("StarMapClock", () => {
  it("sets speed with number keys", () => {
    const onSpeed = vi.fn();
    render(<StarMapClock paused speed={3} date="2030-02-04" onSpeed={onSpeed} />);
    fireEvent.keyDown(window, { key: "3" });
    expect(onSpeed).toHaveBeenCalledWith(7);
  });

  it("shows PAUSED and toggles on click", () => {
    const onPause = vi.fn();
    render(<StarMapClock paused speed={3} date="2030-02-04" onPause={onPause} />);
    fireEvent.click(screen.getByText("PAUSED"));
    expect(onPause).toHaveBeenCalledWith(false);
    expect(
      [
        screen.getByText("4"),
        screen.getByText("February"),
        screen.getByText("2030"),
      ].map((e) => e.className),
    ).toEqual(["timew__day", "timew__month", "timew__year"]);
  });
  it("shows the speed and steps with - and +", () => {
    const onSpeed = vi.fn();
    render(
      <StarMapClock
        paused={false}
        speed={3}
        date="2030-01-01"
        onSpeed={onSpeed}
      />,
    );
    expect(screen.getByText("TIME")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Faster"));
    fireEvent.click(screen.getByLabelText("Slower"));
    expect(onSpeed.mock.calls).toEqual([[4], [2]]);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    expect(onSpeed).toHaveBeenLastCalledWith(4);
  });
});
