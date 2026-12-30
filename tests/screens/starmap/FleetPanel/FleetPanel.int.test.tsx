import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FleetPanel, compositionKey } from "../../../../src/screens/starmap/FleetPanel/FleetPanel";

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
  it("hides speed and fuel rows when their displayed values are zero", () => {
    render(<FleetPanel f={{ ...f, designSpeed: 0, fuelTank: 0, fuelReserve: 0 }} own />);
    expect(screen.queryByText(/^Speed/)).toBeNull();
    expect(screen.queryAllByText(/^Fuel/)).toHaveLength(0);
  });
  it("keeps the tank volume when the reserve rounds to zero", () => {
    render(<FleetPanel f={{ ...f, fuelTank: 100, fuelReserve: 0.3 }} own />);
    expect(screen.getByText("Fuel tank volume 100")).toBeTruthy();
    expect(screen.queryByText(/^Fuel reserve/)).toBeNull();
  });
  it("shows docked craft on their carrier card only", () => {
    const cards = [
      { model: "Carrier", shipCount: 1, hp: 50, maxHp: 50, hangarSpace: { used: 60, capacity: 300 }, hangar: [{ project: "Swift", hullClass: "Interceptor", count: 6 }] },
      { model: "Cruiser", shipCount: 1, hp: 50, maxHp: 50 },
    ];
    render(<FleetPanel f={{ ...f, cards }} own />);
    expect(screen.getByText("Hangar 60/300")).toBeTruthy();
    expect(screen.getByText("· Swift (Interceptor) x6")).toBeTruthy();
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
