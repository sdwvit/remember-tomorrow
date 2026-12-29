import { act, fireEvent, renderHook } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { adjustedHulls, useAlignment } from "../../../../src/screens/constructor/Constructor/alignment";
import { parseHulls } from "../../../../src/game/ships/hulls";
import { readFileSync } from "node:fs";

afterEach(() => vi.unstubAllGlobals());

it("edits only the selected deck, persists changes and exports a reloadable hull table", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
  const hulls = parseHulls(readFileSync("public/json/design/hulls.json", "utf8")).map((h) => ({
    ...h,
    adjustments: undefined,
  }));
  const hull = hulls.find((h) => h.cells === "Drils-HeavyCruiser.json")!;
  const open = () => renderHook((layer: number) => useAlignment(hull, layer, 10), { initialProps: 0 });
  const view = open();
  const key = (key: string, shiftKey = false) => fireEvent.keyDown(window, { key, shiftKey });
  key("ArrowLeft");
  act(() => view.result.current.setEnabled(true));
  key("ArrowRight");
  key("ArrowDown");
  key("ArrowLeft", true);
  key("ArrowDown", true);
  expect(view.result.current).toMatchObject({ x: 1, y: 1, width: 329, height: 801 });
  view.rerender(1);
  expect(view.result.current).toMatchObject({ x: 0, y: 0, width: 330, height: 800 });
  key("ArrowUp");
  key("r");
  const exported = parseHulls(JSON.stringify(adjustedHulls(hulls, view.result.current.edits)));
  expect(exported.find((h) => h.id === hull.id)?.adjustments).toEqual([
    { x: 1, y: 1, scaleX: 329 / 330, scaleY: 801 / 800 },
    {},
    {},
  ]);
  expect(hull.adjustments).toBeUndefined();
  view.unmount();
  const reopened = open();
  expect(reopened.result.current).toMatchObject({ x: 1, y: 1, width: 329, height: 801 });
  reopened.unmount();
});
