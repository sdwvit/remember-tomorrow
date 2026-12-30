import { expect, it } from "vitest";
import { BATTLE_MS } from "../../../src/game/engine/battle/session";
import { NATIVE_FPS } from "../../../src/game/engine/battle/sim";
import { ARENA } from "../../../src/game/engine/battle/ship";
import { createDemoBattle, DEMO_COUNTS, demoSides } from "../../../src/screens/battle/demoBattle";

it("arms every demo design and launches each ship at its scaled design speed", () => {
  const sides = demoSides();
  const view = createDemoBattle().step(1);
  const entries = [...sides.player, ...sides.enemy];
  for (const design of new Set(entries.map((entry) => entry.design))) {
    expect(design.combat!.mounts.some((m) => m.count > 0 && m.range > 0 && m.damage > 0), design.name).toBe(true);
  }
  view.ships.forEach((ship, i) => {
    const speed = entries[i].design.combat!.hullPoints / 10;
    expect(speed).toBeGreaterThan(0);
    expect(ship.speed).toBeCloseTo(speed * view.fieldScale!, 8);
  });
});

it("the demo fight: two races near midfield, 2^(8 - size) real designs of each hull, spread out", () => {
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
      expect(x.hp).toBe(x.maxHp);
      expect(x.shipCount).toBe(1);
      expect(Math.abs(x.pos.x - corner[race].x)).toBeGreaterThan(ARENA.width / 4);
      expect(Math.abs(x.pos.y - corner[race].y)).toBeGreaterThan(ARENA.height / 4);
      expect(Math.abs(x.pos.x - corner[race].x)).toBeLessThan(ARENA.width * 0.6);
      expect(Math.abs(x.pos.y - corner[race].y)).toBeLessThan(ARENA.height * 0.6);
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
  // Advance the session clock too so the once-per-second guidance checks run.
  let peakProjectiles = 0;
  let current = v0;
  while (clock < BATTLE_MS && !current.result) {
    clock += 1000;
    current = s.step(NATIVE_FPS);
    peakProjectiles = Math.max(peakProjectiles, current.projectiles.length);
  }
  expect(peakProjectiles).toBeGreaterThan(50);
  if (current.result?.outcome === "retreated") {
    // Surviving small craft can outlast the opposing fleet's scanners.
    expect(current.timeLeft).toBe(0);
  } else {
    expect(["won", "lost"]).toContain(current.result?.outcome);
  }
  expect(s.step(1).result).not.toBeNull(); // linger while the real-time clock is stopped
  clock += 30_000;
  const next = s.step(1);
  expect(next.tick).toBe(0);
  expect(next.result).toBeNull();
  const a = createDemoBattle(),
    b = createDemoBattle();
  a.step(300);
  b.step(300);
  expect(JSON.stringify(a.view().ships)).toBe(JSON.stringify(b.view().ships)); // deterministic
}, 30000);
