import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ListWindow } from "../../../src/components/ListWindow/ListWindow";

const items = [
  { key: "a", label: "A" },
  { key: "b", label: "B" },
];

describe("ListWindow", () => {
  beforeEach(() => {
    const m = new Map<string, string>(); // happy-dom's localStorage is not usable under this runner
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
      clear: () => m.clear(),
    });
  });
  it("lists the rows, lights one, and reports picks and close", () => {
    const pick = vi.fn(),
      close = vi.fn();
    render(<ListWindow title="Choose" items={items} onPick={pick} onClose={close} closeLabel="Close" />);
    expect(screen.getAllByRole("option").map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    fireEvent.click(screen.getByText("B"));
    expect(pick).toHaveBeenCalledWith("b");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalled();
  });
  it("moves with the title bar drag (the close box does not start a drag)", () => {
    render(<ListWindow title="Choose" items={items} onPick={() => {}} onClose={() => {}} closeLabel="Close" />);
    const win = screen.getByRole("dialog");
    const bar = screen.getByText("Choose").parentElement!;
    // happy-dom has no layout: everything is 0x0 at the origin, so the parent bounds allow no movement; check the plumbing with a roomy parent rect
    const rect = (l: number, t: number, r: number, b: number) =>
      ({
        left: l,
        top: t,
        right: r,
        bottom: b,
        width: r - l,
        height: b - t,
        x: l,
        y: t,
        toJSON: () => ({}),
      }) as DOMRect;
    win.getBoundingClientRect = () => rect(100, 100, 200, 150);
    win.parentElement!.getBoundingClientRect = () => rect(0, 0, 500, 400);
    bar.setPointerCapture = () => {};
    fireEvent.pointerDown(bar, { clientX: 110, clientY: 105, pointerId: 1 });
    fireEvent.pointerMove(bar, { clientX: 150, clientY: 125, pointerId: 1 });
    expect(win.style.left).toBe("40px");
    expect(win.style.top).toBe("20px");
    fireEvent.pointerMove(bar, { clientX: 9999, clientY: 9999, pointerId: 1 }); // clamped to the parent's right/bottom edge
    expect(win.style.left).toBe("300px");
    expect(win.style.top).toBe("250px");
    fireEvent.pointerUp(bar, { pointerId: 1 });
    fireEvent.pointerMove(bar, { clientX: 0, clientY: 0, pointerId: 1 });
    expect(win.style.left).toBe("300px"); // released: no more movement
    fireEvent.pointerDown(screen.getByRole("button", { name: "Close" }), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(bar, { clientX: 50, clientY: 50, pointerId: 1 });
    expect(win.style.left).toBe("300px"); // the close box did not start a drag
  });
  it("remembers the last position under its id and opens there next time", () => {
    const rect = (l: number, t: number, r: number, b: number) =>
      ({
        left: l,
        top: t,
        right: r,
        bottom: b,
        width: r - l,
        height: b - t,
        x: l,
        y: t,
        toJSON: () => ({}),
      }) as DOMRect;
    const first = render(<ListWindow id="w" title="Choose" items={items} onPick={() => {}} onClose={() => {}} />);
    const win = screen.getByRole("dialog");
    const bar = screen.getByText("Choose").parentElement!;
    win.getBoundingClientRect = () => rect(100, 100, 200, 150);
    win.parentElement!.getBoundingClientRect = () => rect(0, 0, 500, 400);
    bar.setPointerCapture = () => {};
    fireEvent.pointerDown(bar, { clientX: 110, clientY: 105, pointerId: 1 });
    fireEvent.pointerMove(bar, { clientX: 140, clientY: 135, pointerId: 1 });
    fireEvent.pointerUp(bar, { pointerId: 1 });
    first.unmount();
    render(<ListWindow id="w" title="Choose" items={items} onPick={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("dialog").style.left).toBe("30px");
    expect(screen.getByRole("dialog").style.top).toBe("30px");
  });
  it("a viewport change drops the remembered positions and centres the window again", () => {
    localStorage.setItem("rt.listwin.t", JSON.stringify({ x: 40, y: 30 }));
    render(<ListWindow id="t" title="Choose" items={items} onPick={() => {}} onClose={() => {}} />);
    const win = screen.getByRole("dialog");
    expect(win.style.left).toBe("40px");
    fireEvent(window, new Event("resize"));
    expect(win.style.left).toBe("0px");
    expect(win.style.top).toBe("0px");
    expect(localStorage.getItem("rt.listwin.t")).toBeNull();
  });
  it("scrolls to the current planet even with a saved scroll position", async () => {
    localStorage.setItem("rt.liststate.planets", JSON.stringify({ scroll: { top: 26, left: 0 } }));
    const { container } = render(
      <ListWindow
        id="planets"
        title="Planets"
        head={[{ key: "name", label: "Planet" }]}
        items={Array.from({ length: 100 }, (_, i) => ({ key: String(i), label: String(i) }))}
        selected="80"
        onPick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => expect(container.querySelector(".ag-grid-viewport")?.scrollTop).toBeGreaterThan(1000));
  });
  it("a table window is an AG Grid: a header click asks to sort, a row click picks", async () => {
    const pick = vi.fn(),
      head = vi.fn();
    render(
      <ListWindow
        title="Planets"
        head={[
          { key: "name", label: "Planet" },
          { key: "pop", label: "Population" },
        ]}
        items={[
          { key: "1", label: "Earth", cells: ["Earth", "10"] },
          { key: "2", label: "Mars", cells: ["Mars", "2"] },
        ]}
        onHead={head}
        onPick={pick}
        onClose={() => {}}
      />,
    );
    await waitFor(() => {
      fireEvent.click(screen.getByText("Population"));
      expect(head).toHaveBeenCalledWith("pop");
    });
    await waitFor(() => {
      fireEvent.click(screen.getByText("Mars"));
      expect(pick).toHaveBeenCalledWith("2");
    });
  });
  it("a column width the user dragged is kept across reopening; the other columns stay auto-sized", async () => {
    localStorage.setItem(
      "rt.liststate.t",
      JSON.stringify({ columnSizing: { columnSizingModel: [{ colId: "pop", width: 217 }] } }),
    );
    const open = () =>
      render(
        <ListWindow
          id="t"
          title="Planets"
          head={[
            { key: "name", label: "Planet" },
            { key: "pop", label: "Population" },
          ]}
          items={[{ key: "1", label: "Earth", cells: ["Earth", "10"] }]}
          onPick={() => {}}
          onClose={() => {}}
        />,
      );
    const width = (c: HTMLElement, col: string) =>
      (c.querySelector(`.ag-header-cell[col-id="${col}"]`) as HTMLElement | null)?.style.width;
    const first = open();
    await waitFor(() => expect(width(first.container, "pop")).toBe("217px"));
    await waitFor(() => expect(localStorage.getItem("rt.liststate.t")).toContain('"columnSizing"'));
    first.unmount();
    const saved = JSON.parse(localStorage.getItem("rt.liststate.t")!);
    expect(saved.columnSizing.columnSizingModel).toEqual([{ colId: "pop", width: 217 }]);
    const again = open();
    await waitFor(() => expect(width(again.container, "pop")).toBe("217px"));
  });
});
