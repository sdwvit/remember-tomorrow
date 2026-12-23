import { describe, expect, it } from "vitest";
import { toMask } from "../../../../src/game/engine/ai/empireSet";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScenarioFull } from "../../../../src/game/scenarios/scenarioFull";
import { buildGalaxy, raceRows, roundEven } from "../../../../src/game/engine/ai/galaxy";
import native from "../../../../tools/native-save/fixtures/king/king_galaxy.json";

const scn = parseScenarioFull(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));

describe("galaxy graph (g_00492910, g_00492fe0)", () => {
  it("round half to even like x87 fistp", () => {
    expect([0.5, 1.5, 2.5, 2.4, 2.6].map(roundEven)).toEqual([0, 2, 2, 2, 3]);
  });
  it("star list is in file order (native dump); links are symmetric, unique, head-inserted", () => {
    const g = buildGalaxy(scn);
    expect(g.stars.map((s) => s.id)).toEqual(scn.stars.map((_, i) => i));
    const n = g.stars.reduce((a, s) => a + s.links.length, 0);
    const pairs = new Set(scn.tunnels.map((t) => Math.min(t.a, t.b) + "," + Math.max(t.a, t.b)));
    expect(n).toBe(pairs.size * 2);
    for (const s of g.stars) {
      for (const l of s.links) {
        const back = l.star.links.find((x) => x.star === s);
        expect(back?.dist).toBe(l.dist);
      }
    }
    // head insertion: the last connect line touching a star is its first link
    const t = scn.tunnels;
    const last = [...t].reverse().find((x) => x.a === 0 || x.b === 0)!;
    expect(g.stars.find((s) => s.id === 0)!.links[0].star.id).toBe(last.a === 0 ? last.b : last.a);
  });
  it("matches the native star list, link lists and distances (king_galaxy.json, tick 0)", () => {
    const g = buildGalaxy(scn);
    const nat = native.snapshots["0"].stars;
    expect(g.stars.length).toBe(nat.length);
    g.stars.forEach((s, i) => {
      const mine = s.links.map((l) => ({
        to: g.stars.indexOf(l.star),
        dist: l.dist,
      }));
      expect(mine).toEqual(nat[i].links);
    });
  });
  it("start masks and slots match the native records (+0x84, +0x90, +0x94, +0xa4, owner bytes +0xad+8k)", () => {
    const g = buildGalaxy(scn);
    g.stars.forEach((s, i) => {
      const b = Buffer.from(native.snapshots["0"].stars[i].rawHex, "hex");
      expect([toMask(s.knownBy), toMask(s.fleetOwners), toMask(s.presence)]).toEqual([
        b.readUInt32LE(0x84),
        b.readUInt32LE(0x90),
        b.readUInt32LE(0x94),
      ]);
      expect(s.slots.length).toBe(b[0xa4]);
      s.slots.forEach((x, k) => expect(x.owner).toBe(b[0xad + 8 * k]));
    });
  });
  it("race rows match the native table 0x608c80 (enemies +0, allies +4, knownBy +0xc, scientific +0x10)", () => {
    const b = Buffer.from(native.snapshots["0"].races608c80, "hex");
    raceRows(scn).forEach((r, e) => {
      expect([toMask(r.enemies), toMask(r.allies), toMask(r.knownBy), toMask(r.scientific)]).toEqual([
        b.readUInt32LE(0x38 * e),
        b.readUInt32LE(0x38 * e + 4),
        b.readUInt32LE(0x38 * e + 0xc),
        b.readUInt32LE(0x38 * e + 0x10),
      ]);
    });
  });
  it("Star::Normalize link statistics match DAT_005a727c / DAT_005a950c / DAT_005a9510", () => {
    const g = buildGalaxy(scn);
    expect(g.linkStats.min).toBe(0x495);
    expect(g.linkStats.max).toBe(0xdfe);
    expect(g.linkStats.mean).toBeCloseTo(2000, 9);
    // the farthest star ends on the radius 5000 sphere (g_00494130)
    expect(Math.max(...g.stars.map((s) => Math.hypot(s.x, s.y, s.z)))).toBeCloseTo(5000, 6);
  });
});
