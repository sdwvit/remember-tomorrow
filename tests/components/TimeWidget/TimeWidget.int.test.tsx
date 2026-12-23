import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TimeWidget, longDate } from "../../../src/components/TimeWidget/TimeWidget";
import { FleetPanel, compositionKey } from "../../../src/screens/starmap/FleetPanel/FleetPanel";

const id = (s: string) => s;
describe("TimeWidget", () => {
  it("formats the date", () =>
    expect(longDate("2177-01-01", id)).toBe("1 January 2177"));
  it("shows PAUSED and toggles on click", () => {
    const onPause = vi.fn();
    render(<TimeWidget paused speed={3} date="2030-02-04" onPause={onPause} />);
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
      <TimeWidget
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
describe("FleetPanel", () => {
  const f = {
    id: 1,
    owner: "Gavaks",
    starId: 1,
    destStarId: null,
    name: "Earth Interceptor",
    shipCount: 49,
    ships: [
      { class: 0, count: 1 },
      { class: 2, count: 7 },
    ],
    x: 0,
    y: 0,
    z: 0,
  };
  it("own fleet", () => {
    render(<FleetPanel f={f} own model="Small2" speed={24} />);
    expect(screen.getByText("Fleet Earth Interceptor")).toBeTruthy();
    expect(screen.getByText("49")).toBeTruthy();
    expect(screen.getByText('Model "Small2" x49')).toBeTruthy();
    expect(screen.getByText("Speed 24")).toBeTruthy();
  });
  it("enemy fleet is vague", () => {
    render(<FleetPanel f={f} own={false} />);
    expect(screen.getByText("Gavak fleet.")).toBeTruthy();
    expect(
      screen.getByText("The fleet does not respond to the request"),
    ).toBeTruthy();
    expect(screen.getByText("One combat satellite")).toBeTruthy();
    expect(screen.getByText("Several small ships")).toBeTruthy();
    expect(compositionKey(3, 16)).toBe("A great many large ships");
    expect(compositionKey(2, 15)).toBe("Many small ships");
    expect(compositionKey(0, 5)).toBe("Many combat satellites");
  });
});
