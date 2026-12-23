import "fake-indexeddb/auto";
import { afterEach, beforeEach, vi } from "vitest";

// location is needed by store.ts at import time (node env has none).
if (typeof location === "undefined") {
  (globalThis as any).location = { hash: "", pathname: "/", search: "" };
}

if (typeof document !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
  const { cleanup } = await import("@testing-library/react");
  afterEach(cleanup);
  (globalThis as any).ResizeObserver ??= class {
    observe() {}

    disconnect() {}
  };
}

// /api/* answers empty by default; tests override with vi.stubGlobal("fetch", ...).
export const emptyFetch = async (url: string) =>
  new Response(
    JSON.stringify(String(url).startsWith("/api/scenarios") ? [] : {}),
  );
vi.stubGlobal("fetch", emptyFetch); // before store.ts is imported: it fetches at load
beforeEach(() => {
  vi.stubGlobal("fetch", emptyFetch);
});

// The UI and script texts (main.tsx fetches them in the app).
const { readFileSync } = await import("node:fs");
const { resolve } = await import("node:path");
const lang = (l: string) => JSON.parse(readFileSync(resolve(__dirname, `../../public/json/lang/${l}.json`), "utf8"));
(await import("../../src/i18n/i18n")).setLang(lang("en"), lang("uk"));
// The engine's tables (main.tsx fetches them in the app).
await (await import("../../src/game/engine/data")).loadEngineData(async (path) =>
  JSON.parse(readFileSync(resolve(__dirname, `../../public${path}`), "utf8")),
);

// Fresh zustand state for every test (store.ts is imported lazily so pure tests that don't need it stay light).
const { useGame } = await import("../../src/app/state/store");
const initial = useGame.getState();
beforeEach(() => useGame.setState(initial, true));
