// @vitest-environment happy-dom
// Fleet flight through the path the browser uses: host (real engine, ai on) -> dispatch fleetOrder -> advanceStep -> store.fleets.
import { beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { createHost } from "../../src/host/host";
import { useGame } from "../../src/app/state/store";
import { BODY_TABLE } from "../../src/game/engine/ai/bodyTable";
import { autoLayout } from "../../src/game/engine/ai/designeditor";

/** Five Fuel cell I on the hull: 5000 of range. */
const tanks = (bodyId: number, cls: number) =>
  autoLayout(
    bodyId,
    Array.from({ length: 5 }, () => ({ tech: "SCCL0", forClass: cls })),
  )!;
import * as realPersist from "../../src/app/state/persist";

const bytes = readFileSync(resolve(__dirname, "../../public/json/scenarios/TheKingOnAHill.scn.json"));

beforeEach(async () => {
  await realPersist.closeDb();
  (globalThis as any).indexedDB = new IDBFactory();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

it("a built player ship departs, moves and arrives through the host (store.fleets follows)", async () => {
  const h = createHost({ fetchScenario: async () => bytes });
  expect(
    await h.newGame({
      scenario: "TheKingOnAHill.SCN",
      race: "HUMAN",
      level: "NORM",
      seed: 3,
    }),
  ).toBe(true);
  const st = () => useGame.getState();
  expect(st().fleets).toHaveLength(0); // a new game has no ships: the player builds them
  const planet = h.planetList(null)[0];
  expect(planet, "a player planet").toBeTruthy();
  const id = planet!.planetId;
  const g = (h as any).dispatch;
  expect(g({ type: "projectChoose", planetId: id, item: "cancelAutomaton" })?.ok).toBe(true);
  const bodies = BODY_TABLE.filter((b) => b && b.class >= 2 && b.typeNo <= 8); // the engine refuses the hulls of other races
  const body = bodies.find(
    (b) =>
      g({
        type: "saveDesign",
        draft: {
          name: "Flyer",
          bodyId: b!.id,
          layers: tanks(b!.id, b!.class), // the tanks set the range: 5000 covers the map's longest link
        },
      })?.ok,
  );
  expect(body, "a hull of the player's race").toBeTruthy();
  const pick = h.projectChoices(id, "ship").find((r) => r.label === "Flyer")!;
  expect(g({ type: "projectChoose", planetId: id, item: "ship", choice: pick.id })?.ok).toBe(true);
  let steps = 0;
  while (st().fleets.length === 0 && steps < 240) {
    g({ type: "advanceTick" }); // a month (10 steps) per call: every host dispatch publishes a snapshot and writes an autosave
    steps++;
  }
  expect(st().fleets.length).toBeGreaterThan(0);
  const fleet = st().fleets[0];
  expect(h.fleetMenu(fleet.id)).toContain("route");
  const stars = st().systems;
  const here = st().fleets[0].starId;
  expect(here).not.toBeNull();
  const link = [...(st().tunnels ?? [])].length;
  void link;
  // order the fleet to a neighbouring star (the star map's armed-route click): try every other star until the engine accepts one
  const target = stars.find(
    (s) => s.id !== here && g({ type: "fleetOrder", fleetId: fleet.id, order: "route", starId: s.id })?.ok,
  );
  expect(target, "a star in jump range").toBeTruthy();
  const mark = () => st().fleets.find((f) => f.id === fleet.id)!;
  expect(mark().starId).toBeNull(); // departed
  const x0 = mark().x,
    y0 = mark().y;
  let moved = false,
    n = 0;
  while (mark().starId === null && n < 80) {
    g({ type: "advanceTick" });
    n++;
    if (mark().x !== x0 || mark().y !== y0) {
      moved = true;
    }
  }
  expect(moved).toBe(true);
  expect(mark().starId).toBe(target!.id);
});
