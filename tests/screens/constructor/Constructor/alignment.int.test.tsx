import { act, fireEvent, renderHook } from "@testing-library/react";
import { expect, it, vi, beforeEach, afterEach } from "vitest";
import { useAlignment } from "../../../../src/screens/constructor/Constructor/alignment";
import { parseHulls } from "../../../../src/game/ships/hulls";
import { readFileSync } from "node:fs";

beforeEach(() => {
  vi.stubEnv("VITE_HULL_EDITOR", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("edits only the selected deck, persists changes and resets saved artwork to grid dimensions", () => {
  vi.useFakeTimers();
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
  const hulls = parseHulls(readFileSync("public/json/design/hulls.json", "utf8")).map((h) => ({
    ...h,
    adjustments: [{}, { x: 4, y: -6, scaleX: 1.1, scaleY: 1.2 }],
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
  expect(view.result.current).toMatchObject({ x: 4, y: -6, width: 363, height: 960 });
  key("ArrowUp");
  key("r");
  expect(view.result.current).toMatchObject({ x: 0, y: 0, width: 330, height: 800 });
  expect(hull.adjustments[1].x).toBe(4);
  view.unmount();
  const reopened = open();
  expect(reopened.result.current).toMatchObject({ x: 1, y: 1, width: 329, height: 801 });
  reopened.unmount();
});

it("retries unsaved browser edits and saves only the changed deck after a burst of keys", async () => {
  vi.useFakeTimers();
  let backup = '{"100/0":{"x":2}}';
  vi.stubGlobal("localStorage", {
    getItem: () => backup,
    setItem: (_: string, value: string) => {
      backup = value;
    },
  });
  const post = vi.fn().mockResolvedValueOnce({ status: 403 }).mockResolvedValue({ status: 204 });
  vi.stubGlobal("fetch", post);
  const hull = parseHulls(readFileSync("public/json/design/hulls.json", "utf8")).find((h) => h.id === 100)!;
  const view = renderHook(() => useAlignment(hull, 0, 10));
  const flush = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
  await flush();
  expect(view.result.current.status).toBe("Save failed");
  expect(JSON.parse(backup)).toEqual({ "100/0": { x: 2 } });
  act(() => view.result.current.retrySave());
  await flush();
  expect(view.result.current.status).toBe("Saved to hulls.json");
  expect(backup).toBe("{}");
  act(() => view.result.current.setEnabled(true));
  fireEvent.keyDown(window, { key: "ArrowRight" });
  fireEvent.keyDown(window, { key: "ArrowRight" });
  await flush();
  fireEvent.keyDown(window, { key: "к", code: "KeyR" });
  expect(view.result.current).toMatchObject({ x: 0, y: 0 });
  view.unmount();
  await flush();
  expect(post).toHaveBeenCalledTimes(4);
  expect(JSON.parse(post.mock.calls[3][1].body)).toEqual({ "100/0": {} });
  expect(JSON.parse(post.mock.calls[2][1].body)).toEqual({ "100/0": { x: 4 } });
  expect(backup).toBe("{}");
});
