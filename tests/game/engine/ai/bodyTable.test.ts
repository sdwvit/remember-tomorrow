import { describe, expect, it } from "vitest";
import dump from "../../../../tools/native-save/fixtures/king/king_bodies.json";
import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";

const hex = (s: string) => new DataView(Uint8Array.from(s.match(/../g)!.map((h) => parseInt(h, 16))).buffer);

describe("body table vs native dump (king_bodies.json)", () => {
  const bodies = (
    dump as unknown as {
      bodies: Record<
        string,
        {
          rawHex: string;
          recHex: string;
          slotCount: number;
          slotsHex: string;
        } | null
      >;
    }
  ).bodies;
  it("has the same 94 occupied slots", () => {
    const ours = BODY_TABLE.flatMap((b, i) => (b ? [i] : []));
    const theirs = Object.entries(bodies).flatMap(([k, b]) => (b ? [Number(k)] : []));
    expect(ours).toEqual(theirs);
    expect(ours.length).toBe(94);
  });
  it("matches grid, tallies, ids, hull class/type and turret slots", () => {
    for (const [k, nat] of Object.entries(bodies)) {
      if (!nat) {
        continue;
      }
      const mine = BODY_TABLE[Number(k)]!;
      const raw = hex(nat.rawHex),
        rec = hex(nat.recHex);
      expect([mine.gridW, mine.gridH, mine.layers, mine.race, mine.id]).toEqual([
        raw.getInt32(0x10, true),
        raw.getInt32(0x14, true),
        raw.getInt32(0x18, true),
        raw.getInt32(0x154, true),
        raw.getInt32(0x158, true),
      ]);
      expect([mine.tallies[0], mine.tallies[1], mine.tallies[2]]).toEqual([
        raw.getInt32(0x28, true),
        raw.getInt32(0x2c, true),
        raw.getInt32(0x30, true),
      ]);
      expect([mine.class, mine.typeNo]).toEqual([rec.getInt32(0x20, true), rec.getInt32(0x24, true)]);
      expect(mine.slots.length).toBe(nat.slotCount);
      const s = hex(nat.slotsHex);
      mine.slots.forEach((sl, i) => {
        const o = i * 0x10c;
        expect([sl.x, sl.y, sl.a, sl.b]).toEqual([
          s.getInt16(o, true),
          s.getInt16(o + 2, true),
          s.getInt32(o + 4, true),
          s.getInt32(o + 8, true),
        ]);
      });
    }
  });
});
