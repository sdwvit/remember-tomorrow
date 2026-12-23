// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  globalThis.fetch = (async () => new Response("[]")) as typeof fetch;
});
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHost, RACE_NAME } from "../../src/host/host";
import { parseScenarioFull } from "../../src/game/scenarios/scenarioFull";
import { useGame } from "../../src/app/state/store";

const DIR = resolve(__dirname, "../../public/json/scenarios");
const FILES = readdirSync(DIR)
  .filter((f) => /\.scn\.json$/i.test(f))
  .map((f) => f.replace(/\.scn\.json$/i, ".SCN"))
  .sort();
const bytes = (f: string) => new Uint8Array(readFileSync(resolve(DIR, f.replace(/\.scn$/i, ".scn.json"))));

beforeEach(() =>
  useGame.setState({
    systems: [],
    tunnels: [],
    revision: null,
    engineError: null,
  }),
);

describe("all shipped scenarios", () => {
  it("there are ten", () => expect(FILES).toHaveLength(10));

  it.each(FILES)(
    "%s loads through the host and draws a consistent star map",
    async (f) => {
      const scn = parseScenarioFull(bytes(f));
      expect(scn.warnings).toEqual([]);
      const h = createHost({
        fetchScenario: async () => bytes(f),
        persist: {
          saveAuto: async () => {},
          loadAuto: async () => null,
          clearAuto: async () => {},
          saveSlot: async () => ({ n: 1, date: "" }),
          loadSlotRecord: async () => null,
        },
      });
      expect(await h.newGame({ scenario: f, race: "HUMAN" })).toBe(true);
      const g = useGame.getState();
      expect(g.engineError).toBeNull();
      expect(g.systems).toHaveLength(scn.stars.length);
      expect(g.tunnels).toHaveLength(scn.tunnels.length);
      for (const s of g.systems) {
        expect(s.name).toBe(scn.stars[s.id].name);
        expect(s.name).not.toMatch(/[�]/); // cp1251 decoded
        for (const v of [s.x, s.y]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
        expect(s.kind).toBeGreaterThanOrEqual(0);
        expect(s.kind).toBeLessThan(8);
        expect([0, 1, 2]).toContain(s.sizeClass);
        expect(s.body).toMatch(/^#[0-9a-f]{6}$/);
        expect(s.planetList).toHaveLength(scn.stars[s.id].planets.length);
      }
      for (const t of g.tunnels) {
        expect(g.systems[t.a]).toBeDefined();
        expect(g.systems[t.b]).toBeDefined();
      }
      // the player's race (Humans here) has exactly one home planet, if the scenario has that race at all
      const homes = g.systems
        .flatMap((s) => s.planetList ?? [])
        .filter((p) => p.home);
      expect(homes.length).toBe(
        scn.stars
          .flatMap((s) => s.planets)
          .filter((p) => p.owner === RACE_NAME.HUMAN).length,
      );
      expect(homes.length).toBeLessThanOrEqual(2);
    },
  );

  // the planets the host marks as the player's (home) for every race that can be chosen at New game, against the file's own lines
  const cases = FILES.flatMap((f) =>
    [
      ...new TextDecoder("windows-1251")
        .decode(bytes(f))
        .matchAll(/^\s*allow\s+(\S+)/gim),
    ].map((m) => [f, m[1]] as const),
  );
  it.each(cases)(
    "%s as %s: the player's starting planets as shown by the host equal the file's count",
    async (f, raceRu) => {
      const code = Object.keys(RACE_NAME).find((c) => RACE_NAME[c] === raceRu)!;
      const want = parseScenarioFull(bytes(f))
        .stars.flatMap((st) => st.planets)
        .filter((p) => p.owner === raceRu).length;
      expect(want).toBeGreaterThanOrEqual(1);
      const h = createHost({
        fetchScenario: async () => bytes(f),
        persist: {
          saveAuto: async () => {},
          loadAuto: async () => null,
          clearAuto: async () => {},
          saveSlot: async () => ({ n: 1, date: "" }),
          loadSlotRecord: async () => null,
        },
      });
      expect(await h.newGame({ scenario: f, race: code })).toBe(true);
      const g = useGame.getState();
      expect(g.playerRace).toBe(raceRu);
      expect(
        g.systems.flatMap((st) => st.planetList ?? []).filter((p) => p.home),
      ).toHaveLength(want);
      expect(g.startStarId).not.toBeNull();
      // the engine has a start economy for every scenario: the player's own planets carry planetEcon, and a month can be advanced
      const homeIds = new Set(
        g.systems
          .flatMap((st) => st.planetList ?? [])
          .filter((p) => p.home)
          .map((p) => p.id),
      );
      const own = g.systems
        .flatMap((st) => st.planetEcon ?? [])
        .filter((p) => homeIds.has(p.id));
      expect(own).toHaveLength(want);
      expect(own.every((p) => p.econ.empire !== 9)).toBe(true);
      expect(h.dispatch({ type: "advanceTick" })).toMatchObject({ ok: true });
    },
  );

  it("KING: 41 stars, 50 planets, 92 tunnels, first star's real name and type", async () => {
    const h = createHost({
      fetchScenario: async () => bytes("TheKingOnAHill.SCN"),
      persist: {
        saveAuto: async () => {},
        loadAuto: async () => null,
        clearAuto: async () => {},
        saveSlot: async () => ({ n: 1, date: "" }),
        loadSlotRecord: async () => null,
      },
    });
    await h.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN" });
    const g = useGame.getState();
    expect(g.systems).toHaveLength(41);
    expect(g.systems.reduce((n, s) => n + s.planets, 0)).toBe(50);
    expect(g.systems.find((x) => x.name === "Sun")?.planets).toBe(3);
    expect(g.systems.find((x) => x.name === "Sun")?.planetList).toHaveLength(
      3,
    );
    expect(g.tunnels).toHaveLength(92);
    expect(g.systems[0]).toMatchObject({
      name: "Epsilon Leonis",
      starType: "Yellow dwarf",
    });
    expect(g.systems.filter((s) => s.home)).toHaveLength(1);
  });
});

describe("explored by the player's faction", () => {
  it("KING: explored stars are exactly those whose visited list holds the player's race; the race names match", async () => {
    const { parseScenarioFull } = await import("../../src/game/scenarios/scenarioFull");
    const { readFileSync } = await import("node:fs");
    const { toSystems } = await import("../../src/host/host");
    const bytes = new Uint8Array(
      readFileSync(`${process.cwd()}/public/json/scenarios/TheKingOnAHill.scn.json`),
    );
    const scn = parseScenarioFull(bytes);
    const snap = {
      revision: 0,
      seed: 0,
      scenario: { ru: "", en: "", races: [], technologyScale: 1 },
      stars: [],
      planets: [],
      fleets: [],
    } as never;
    const sys = toSystems(snap, scn, "Humans");
    const all = new Set(scn.stars.flatMap((s) => s.visited));
    expect(all.has("Humans")).toBe(true); // visited uses the same Russian race names as the planet owners
    scn.stars.forEach((s, i) =>
      expect(sys[i].explored).toBe(s.visited.includes("Humans")),
    );
    expect(sys.filter((s) => s.explored).length).toBeGreaterThan(0);
    expect(sys.filter((s) => !s.explored).length).toBeGreaterThan(0);
    // another race explores another set
    const other = toSystems(snap, scn, "Vagalars");
    expect(other.map((s) => s.explored)).not.toEqual(
      sys.map((s) => s.explored),
    );
  });
});

describe("starting star", () => {
  it("KING: startStarId is the first star with the player's home planet", async () => {
    const h = createHost({
      fetchScenario: async () => bytes("TheKingOnAHill.SCN"),
      persist: {
        saveAuto: async () => {},
        loadAuto: async () => null,
        clearAuto: async () => {},
        saveSlot: async () => ({ n: 1, date: "" }),
        loadSlotRecord: async () => null,
      },
    });
    await h.newGame({ scenario: "TheKingOnAHill.SCN", race: "HUMAN" });
    const g = useGame.getState();
    const first = g.systems.find((s) => s.home);
    expect(first).toBeDefined();
    expect(g.startStarId).toBe(first!.id);
    expect(
      g.systems
        .find((s) => s.id === g.startStarId)!
        .planetList!.some((p) => p.home),
    ).toBe(true);
  });
});
