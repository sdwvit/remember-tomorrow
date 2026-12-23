import { expect, it } from "vitest";
import { ARENA } from "../../../src/game/engine/battle/ship";
import { BATTLE_MS } from "../../../src/game/engine/battle/session";
import { createDemoBattle, DEMO_COUNTS } from "../../../src/screens/battle/demoBattle";

it("the demo fight: two races in opposite corners, 2^(8 - size) real designs of each hull, spread out", () => {
  let clock = 0;
  const s = createDemoBattle(() => clock);
  const v0 = s.view();
  expect(DEMO_COUNTS).toEqual([256, 128, 64, 32, 16, 8, 4, 2, 1]);
  expect(v0.sides).toEqual({ player: [0], enemy: [1] });
  const corner: Record<number, { x: number; y: number }> = {
    0: { x: 0, y: 0 },
    1: { x: ARENA.width, y: ARENA.height },
  };
  for (const race of [0, 1]) {
    const mine = v0.ships.filter((x) => x.race === race);
    const bySize = DEMO_COUNTS.map((_, size) => mine.filter((x) => x.bodyId! % 16 === size).length);
    expect(bySize, `race ${race}`).toEqual(DEMO_COUNTS);
    for (const x of mine) {
      expect(x.name).toMatch(/G1$/); // an AI design name
      // in its own quarter of the field, at its corner
      expect(Math.abs(x.pos.x - corner[race].x)).toBeLessThan(ARENA.width / 2);
      expect(Math.abs(x.pos.y - corner[race].y)).toBeLessThan(ARENA.height / 2);
    }
  }
  const ships = v0.ships;
  for (const a of ships) {
    expect(a.pos.x - a.radius!).toBeGreaterThanOrEqual(0);
    expect(a.pos.y - a.radius!).toBeGreaterThanOrEqual(0);
    expect(a.pos.x + a.radius!).toBeLessThanOrEqual(ARENA.width);
    expect(a.pos.y + a.radius!).toBeLessThanOrEqual(ARENA.height);
  }
  let overlaps = 0;
  for (let i = 0; i < ships.length; i++) {
    for (let j = i + 1; j < ships.length; j++) {
      const a = ships[i],
        b = ships[j];
      if (Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) < a.radius! + b.radius!) {
        overlaps++;
      }
    }
  }
  expect(overlaps).toBe(0);
  const dread = ships.find((x) => x.bodyId! % 16 === 8)!,
    fighter = ships.find((x) => x.bodyId! % 16 === 0)!;
  expect(dread.radius! / fighter.radius!).toBeGreaterThan(10); // sizes keep the native proportions
  let projectiles = 0,
    restarted = false,
    last = v0.tick;
  for (let i = 0; i < 7000 && !restarted; i++) {
    if (i === 6500) {
      expect(s.view().result).toBeNull(); // no tick cap: 6500 ticks in, the fight goes on
      clock = BATTLE_MS; // until the real-time cut
    } else if (i > 6500) {
      clock += 100; // then the real-time linger before the next fight
    }
    const v = s.step(1);
    projectiles += v.projectiles.length;
    restarted = v.tick < last;
    last = v.tick;
  }
  expect(projectiles).toBeGreaterThan(50);
  expect(restarted).toBe(true);
  const a = createDemoBattle(),
    b = createDemoBattle();
  a.step(300);
  b.step(300);
  expect(JSON.stringify(a.view().ships)).toBe(JSON.stringify(b.view().ships)); // deterministic
}, 30000); // ~4 s of a 1022-ship fight
