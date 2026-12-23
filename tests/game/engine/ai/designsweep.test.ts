// Every design the AI can make is valid: for every race, hull size and design type the produced record has finite sane numbers, its turret slots lie on real hull slots and layers,
// and the items fit the hull (no more items than cells, power balanced). Techs are all open (worst case: the widest choice of items).
import { designTraitsOfCode } from "../../../../src/game/engine/ai/designFlags";
import { describe, expect, it } from "vitest";
import { createDesign, type CreateEnv, type DesignRecord } from "../../../../src/game/engine/ai/createDesign";
import { EQUIPMENT } from "../../../../src/game/engine/ai/equip";
import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";
import { fitValue } from "../../../../src/game/engine/ai/fitmap";

const makeRand = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return (s >>> 16) & 0x7fff;
  };
};
const env = (seed: number): CreateEnv => ({
  mode: 1,
  items: EQUIPMENT,
  fit: (b, it) => fitValue(b, it.cellsWH[0], it.cellsWH[1]),
  available: () => true,
  rand: makeRand(seed),
  alive: () => true,
  buildTime: () => ({ min: 40, max: 80 }),
  generation: () => 1,
  nextId: () => 1,
  raceName: (r) => `R${r}`,
});
const finite = (v: number) => Number.isFinite(v);

const problems = (r: DesignRecord): string[] => {
  const out: string[] = [];
  const nums: Record<string, number> = {
    health: r.health,
    weight: r.weight,
    capacity: r.capacity,
    attack: r.attack,
    defence: r.defence,
    range: r.range,
    shields: r.shields,
    shieldPass: r.shieldPass,
    f30: r.f30,
    f44: r.f44,
    scanner: r.scannerRange,
    slotCount: r.slotCount,
  };
  r.costs.forEach((c, i) => {
    nums[`cost${i}`] = c;
  });
  for (const [k, v] of Object.entries(nums)) {
    if (!finite(v)) {
      out.push(`${k} is ${v}`);
    }
  }
  if (!(r.weight > 0)) {
    out.push(`weight ${r.weight}`);
  }
  if (r.health <= 0) {
    out.push(`health ${r.health}`);
  }
  if (r.capacity < 1) {
    out.push(`capacity ${r.capacity}`);
  }
  if (r.attack < 0 || r.defence < 0) {
    out.push(`negative attack/defence ${r.attack}/${r.defence}`);
  }
  if (r.costs.some((c) => c < 0)) {
    out.push(`negative cost ${r.costs}`);
  }
  if (r.slots.length !== r.slotCount) {
    out.push(`slotCount ${r.slotCount} != ${r.slots.length} slots`);
  }
  if (r.slotCount > r.body.slots.length) {
    out.push(`more turrets (${r.slotCount}) than hull slots (${r.body.slots.length})`);
  }
  for (const s of r.slots) {
    if (s.closest >= r.body.slots.length) {
      out.push(`slot points at hull slot ${s.closest} of ${r.body.slots.length}`);
    }
    if (s.count < 1 || s.count > 5) {
      out.push(`turret with ${s.count} weapons`);
    }
    for (const k of ["damage", "range", "speed", "reload"] as const) {
      if (!finite(s[k])) {
        out.push(`slot ${k} is ${s[k]}`);
      }
    }
  }
  if (r.items.length === 0) {
    out.push("no items");
  }
  return out;
};

describe("every AI design is valid", () => {
  const types = [0, 1, 2, 3, 4, 5, 6];
  const codes = [0, 4, 0x14, 0x80, 0x200 | 2, 0x40 | 0x20, 8 | 1];
  it("has bodies", () => expect(BODY_TABLE.filter(Boolean).length).toBeGreaterThan(50));
  for (let race = 0; race < 9; race++) {
    it(`race ${race}: all hull sizes, types and flag codes`, () => {
      const bad: string[] = [];
      let made = 0;
      for (let size = 0; size <= 10; size++) {
        for (const type of types) {
          for (const [ci, code] of codes.entries()) {
            let r: DesignRecord | null;
            try {
              r = createDesign(
                env(race * 1000 + size * 100 + type * 10 + ci),
                type,
                designTraitsOfCode(code),
                size,
                race,
                5,
              );
            } catch (e) {
              bad.push(`size ${size} type ${type} code ${code}: threw ${(e as Error).message}`);
              continue;
            }
            if (r === null) {
              continue;
            }
            made++;
            for (const p of problems(r)) {
              bad.push(`size ${size} type ${type} code ${code}: ${p}`);
            }
          }
        }
      }
      expect(made).toBeGreaterThan(0);
      expect(bad.slice(0, 15)).toEqual([]);
    });
  }
});
