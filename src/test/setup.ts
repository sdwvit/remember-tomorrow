import "fake-indexeddb/auto";
import { afterEach, beforeEach, vi } from "vitest";

// location is needed by store.ts at import time (node env has none).
if (typeof location === "undefined")
  (globalThis as any).location = { hash: "", pathname: "/", search: "" };

if (typeof document !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
  const { cleanup } = await import("@testing-library/react");
  afterEach(cleanup);
  (globalThis as any).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// /api/* answers empty by default; tests override with vi.stubGlobal("fetch", ...).
export const emptyFetch = async (url: string) =>
  new Response(
    JSON.stringify(
      String(url).startsWith("/api/saves") ||
        String(url).startsWith("/api/scenarios")
        ? []
        : {},
    ),
  );
vi.stubGlobal("fetch", emptyFetch); // before store.ts is imported: it fetches at load
beforeEach(() => {
  vi.stubGlobal("fetch", emptyFetch);
});

// Fresh zustand state for every test (store.ts is imported lazily so pure tests that don't need it stay light).
const { useGame } = await import("../app/store");
const initial = useGame.getState();
beforeEach(() => useGame.setState(initial, true));
