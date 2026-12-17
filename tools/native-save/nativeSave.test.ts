import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../../src/engine";
import { loadNativeSave } from "./nativeSave";

const slot = (dir: string) => {
  const base = resolve(__dirname, "fixtures", dir);
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(
      b.byteOffset,
      b.byteOffset + b.byteLength,
    ) as ArrayBuffer;
  }
  return files;
};

describe("loadNativeSave (SAVE1 of the original game)", () => {
  const n = loadNativeSave(slot("native_save1"), 12345);
  it("reads the scenario, the owner and the economy", () => {
    expect(n.init.seed).toBe(12345);
    expect(n.race).toBeTruthy();
    const s = createEngine(n.init).snapshot();
    const sol = s.stars.find((x) => x.name === "Солнце")!;
    expect(sol.planetIds).toHaveLength(3);
    expect(s.planets.filter((p) => p.econ?.empire === 6)).toHaveLength(1);
  });
  it("a month ticks on it", () => {
    const e = createEngine(n.init);
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
  });
  it("without a seed argument the host draws one", () => {
    expect(loadNativeSave(slot("native_save1")).init.seed).toBeGreaterThan(1);
  });
});

describe("loadNativeSave (SAVE8: a game in progress)", () => {
  const n = loadNativeSave(slot("native_save8"), 7);
  const snap = createEngine(n.init).snapshot();
  it("keeps the research of the file (not the KING start values)", () => {
    const r = snap.research!;
    expect(r.share).toBeCloseTo(0.4751, 6);
    expect(r.scientistsTotal).toBe(43); // the player's race (Humans, slot 6): its own 37 plus a quarter of its best joint-research partner
    expect(r.techs.THERMONUC).toMatchObject({ open: true });
    expect(Object.values(r.techs).filter((t) => t.open).length).toBeGreaterThan(
      5,
    );
    expect(n.state.science.scientists[6].count).toBe(37);
  });
  it("keeps the fleets of the file", () => {
    expect(n.init.fleets).toHaveLength(37);
    expect(snap.fleets).toHaveLength(37);
    expect(snap.fleets![0]).toMatchObject({
      name: "N234",
      owner: 8,
      starId: expect.any(Number),
    });
    const moving = snap.fleets!.filter((f) => f.starId === null);
    expect(moving.length).toBeGreaterThan(0);
    for (const f of moving) {
      expect(f.progress).toBeGreaterThanOrEqual(0);
      expect(f.progress).toBeLessThan(1);
    }
  });
  it("restores who has met whom, the alliances, partnerships and joint research from the saved [Relations]", () => {
    const d = createEngine(n.init).snapshot().diplomacy!;
    expect(d.me).toBe("Humans");
    expect(d.entries).toHaveLength(8);
    // the saved human block lists knownby for all 8 others (the Eryans included, GALAXY.SCN [Relations])
    expect(d.entries.filter((x) => !x.met).map((x) => x.race)).toEqual([]);
    const by = Object.fromEntries(d.entries.map((x) => [x.race, x]));
    expect(by["Drils"].sharedScience).toBe(true); // "scientific "Чуловеки"" in the Drills' block
    expect(by["Drils"].partner).toBe(false); // Drills' partners list names Urgans only; the human's own list partners nobody else but itself
  });
  it("hands the other files over decoded", () => {
    expect(n.state.version).toBe(104);
    expect(n.state.ai.idCounter).toBe(930);
    expect(n.state.monitor.lines.length).toBeGreaterThan(0);
    expect(n.state.fleets).toHaveLength(37);
    expect(n.state.dipsav.world.objects.length).toBeGreaterThan(0);
  });
  it("a month ticks on it", () => {
    expect(createEngine(n.init).dispatch({ type: "advanceTick" }).ok).toBe(
      true,
    );
  });
});
