// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
});
import { render, screen, fireEvent, act } from "@testing-library/react";
import { Journal } from "../../../../src/screens/starmap/Journal/Journal";
import { readFileSync } from "node:fs";
import { game, useGame } from "../../../../src/app/state/store";
import { host } from "../../../../src/host/host";
import { mapState } from "../../../../src/screens/starmap/mapState";
import type { EventView } from "../../../../src/game/engine";

const ev = (id: number, kind: number, extra: Partial<EventView> = {}): EventView => ({
  id,
  kind,
  date: { tick: 0, year: 2100, month: 1, day: id },
  text: `event ${id}`,
  args: [],
  read: false,
  ...extra,
});

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  useGame.setState({
    screen: "starmap",
    journalOpen: false,
    events: [],
    notifications: {},
    pausedByEvent: null,
  });
});

describe("message journal", () => {
  it("wraps long messages and preserves line breaks within one event", () => {
    const journalCss = readFileSync("src/screens/starmap/Journal/Journal.css", "utf8");
    const uiCss = readFileSync("src/components/common/ui.css", "utf8");
    render(<style>{uiCss + journalCss}</style>);
    const text = `Fleet arrived\n${"A".repeat(100)}`;
    useGame.setState({ journalOpen: true, events: [ev(1, 5, { text })] });
    render(<Journal />);
    const row = screen.getByRole("listitem");
    expect(getComputedStyle(row).width).toBe("100%");
    expect(getComputedStyle(row).boxSizing).toBe("border-box");
    const message = row.lastElementChild!;
    expect(message.textContent).toBe(text);
    expect(getComputedStyle(message).flexShrink).toBe("1");
    expect(getComputedStyle(message).whiteSpace).toBe("pre-line");
    expect(getComputedStyle(message).overflowWrap).toBe("anywhere");
  });
  it("shows the race for Temporal Engineering unlocks from older saves", () => {
    useGame.setState({
      journalOpen: true,
      playerRace: "Humans",
      events: [ev(1, 0, { args: ["TEMPORAL_ENGINEERING"], text: "Temporal Engineering 0/26600." })],
    });
    render(<Journal />);
    expect(screen.getByText("Humans discovered Temporal Engineering.")).toBeTruthy();
  });
  it("an event of a kind without the pause setting only adds a row: the journal stays closed", () => {
    useGame.setState({ events: [ev(1, 5)] });
    render(<Journal />);
    expect(document.querySelector(".journal")).toBeNull();
  });
  it("the journal opens when an event stopped the clock (pausedByEvent); every event is listed, oldest first; closing marks all read", () => {
    const dispatch = vi.spyOn(host, "dispatch").mockReturnValue(null);
    useGame.setState({
      events: [ev(1, 5), ev(2, 10)],
      notifications: { 10: true },
      pausedByEvent: 2,
    });
    render(<Journal />);
    const rows = [...document.querySelectorAll(".journal__row")].map((r) => r.textContent);
    expect(rows[0]).toContain("event 1");
    expect(rows[1]).toContain("event 2");
    fireEvent.click(document.querySelector(".journal")!);
    expect(useGame.getState().journalOpen).toBe(true); // a click does not close it
    game.toggleJournal(); // the Journal button does
    expect(dispatch).toHaveBeenCalledWith({ type: "markEventsRead" });
    expect(useGame.getState().journalOpen).toBe(false);
  });
  it("a click on a star event selects the star on the map; a fleet event focuses the fleet", () => {
    useGame.setState({
      journalOpen: true,
      events: [ev(1, 5, { starId: 7 }), ev(2, 7, { fleetId: 3 })],
    });
    render(<Journal />);
    fireEvent.click(screen.getByText("event 1"));
    expect(mapState.sel).toEqual([7]);
    expect(useGame.getState().journalOpen).toBe(false); // a click on an entry also closes the journal
    act(() => useGame.setState({ journalOpen: true }));
    fireEvent.click(screen.getByText("event 2"));
    expect(mapState.focusFleet).toBe(3);
  });
});
