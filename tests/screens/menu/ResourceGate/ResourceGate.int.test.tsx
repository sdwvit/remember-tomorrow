// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ResourceGate } from "../../../../src/screens/menu/ResourceGate/ResourceGate";
import { PreparedFolderSource } from "../../../../src/resources/source";
import { useGame } from "../../../../src/app/state/store";

const picked = vi.hoisted(() => ({ source: null as unknown }));
vi.mock("../../../../src/resources/pick", () => ({ pickFolder: async () => picked.source }));

const store = new Map<string, Response>();
const fakeCaches = {
  has: async () => store.size > 0,
  delete: async () => {
    store.clear();
    return true;
  },
  open: async () => ({
    put: async (u: string, r: Response) => void store.set(u, r),
    match: async (u: string) => store.get(u),
  }),
};
const folder = (manifest: unknown, files: Record<string, string>) =>
  new PreparedFolderSource(
    new Map<string, Blob>([
      ["manifest.json", new Blob([JSON.stringify(manifest)])],
      ...Object.entries(files).map(([k, v]) => [k, new Blob([v], { type: "x/y" })] as [string, Blob]),
    ]),
  );
const respond =
  (ok: boolean, type = "text/html") =>
  () =>
    Promise.resolve(
      new Response(ok ? "x" : "", {
        status: ok ? 200 : 404,
        headers: { "content-type": type },
      }),
    );

beforeEach(() => {
  store.clear();
  useGame.setState((g) => ({ settings: { ...g.settings, language: "en" } }));
  vi.stubGlobal("caches", fakeCaches);
  const register = vi.fn(async () => ({}));
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register, ready: Promise.resolve({}) },
  });
});
afterEach(() => vi.unstubAllGlobals());

it("shows the game when the key asset is served (dev server, resources present)", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn((u: string) => {
      if (u === "/ui/common/plates/normal.png") {
        return respond(true, "image/png")();
      }
      if (u === "/json/TECH.json") {
        return respond(true, "application/octet-stream")();
      }
      return respond(true)();
    }),
  );
  render(
    <ResourceGate>
      <p>the game</p>
    </ResourceGate>,
  );
  expect(await screen.findByText("the game")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("asks for the folder when the resources are missing, refuses a wrong one, installs a good one and reloads", async () => {
  vi.stubGlobal("fetch", vi.fn(respond(false)));
  const reload = vi.fn();
  render(
    <ResourceGate reload={reload}>
      <p>the game</p>
    </ResourceGate>,
  );
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Game resources not found");
  expect(screen.queryByText("the game")).toBeNull();
  const user = userEvent.setup();

  picked.source = folder(
    { version: 1, files: { "ui/common/plates/normal.png": 3, "gone.png": 1 } },
    { "ui/common/plates/normal.png": "abc" },
  );
  await user.click(screen.getByText("Choose folder"));
  expect((await screen.findByRole("alert")).textContent).toContain("1 files are missing");
  expect(store.size).toBe(0);
  expect(reload).not.toHaveBeenCalled();

  picked.source = folder(
    { version: 1, files: { "ui/common/plates/normal.png": 3 } },
    { "ui/common/plates/normal.png": "abc" },
  );
  await user.click(screen.getByText("Choose folder"));
  await waitFor(() => expect(reload).toHaveBeenCalled());
  expect([...store.keys()].sort()).toEqual(["/manifest.json", "/ui/common/plates/normal.png"]);
  expect(store.get("/ui/common/plates/normal.png")!.headers.get("content-type")).toBe("image/png");
  expect(await store.get("/ui/common/plates/normal.png")!.text()).toBe("abc");
  expect(navigator.serviceWorker.register).toHaveBeenCalledWith("/sw.js", {
    scope: "/",
  });
});

it("talks Ukrainian and keeps the prompt when the user cancels the picker", async () => {
  useGame.setState((g) => ({ settings: { ...g.settings, language: "uk" } }));
  vi.stubGlobal("fetch", vi.fn(respond(false)));
  render(
    <ResourceGate>
      <p>the game</p>
    </ResourceGate>,
  );
  await screen.findByText("Ресурси гри не знайдено");
  picked.source = null;
  await userEvent.setup().click(screen.getByText("Обрати теку"));
  expect(screen.getByText("Обрати теку")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("accepts the original game folder, one level up, and installs its data as /api on top of the cache", async () => {
  vi.stubGlobal("fetch", vi.fn(respond(false)));
  const reload = vi.fn();
  render(
    <ResourceGate reload={reload}>
      <p>the game</p>
    </ResourceGate>,
  );
  await screen.findByRole("dialog");
  store.set("/ui/common/plates/normal.png", new Response("art"));
  picked.source = new PreparedFolderSource(
    new Map<string, Blob>([
      ["game/TECH.ALL", new Blob(["tech"])],
      ["game/PTN77F.ttf", new Blob(["font"])],
      ["game/SCENARIO/TheKingOnAHill.SCN", new Blob(["Name King"])],
    ]),
  );
  await userEvent.setup().click(screen.getByText("Choose folder"));
  await waitFor(() => expect(reload).toHaveBeenCalled());
  expect([...store.keys()].sort()).toEqual([
    "/api/scenario/TheKingOnAHill.SCN",
    "/api/scenarios",
    "/fonts/PTN77F.ttf",
    "/json/TECH.json",
    "/ui/common/plates/normal.png",
  ]);
  expect(await store.get("/json/TECH.json")!.text()).toBe("[]");
});
