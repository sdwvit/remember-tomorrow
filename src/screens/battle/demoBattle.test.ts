import { expect, it } from "vitest";
import { createDemoBattle } from "./demoBattle";

it("the demo fight has every hull class on both sides, fires, and restarts when a side is gone", () => {
  const s = createDemoBattle();
  const v0 = s.view();
  for (const side of ["player", "enemy"] as const)
    expect(
      new Set(v0.ships.filter((x) => x.side === side).map((x) => x.hullClass)),
    ).toEqual(
      new Set(["base", "carrier", "cruiser", "defender", "frigate", "fighter"]),
    );
  expect(v0.ships.length).toBeGreaterThan(150);
  let projectiles = 0,
    restarted = false,
    alive = v0.ships.length;
  for (let i = 0; i < 6000; i++) {
    const v = s.step(1);
    projectiles += v.projectiles.length;
    const a = v.ships.filter((x) => x.action !== "destroyed").length;
    if (a > alive) restarted = true;
    alive = a;
  }
  expect(projectiles).toBeGreaterThan(50);
  expect(restarted).toBe(true);
  const a = createDemoBattle(),
    b = createDemoBattle();
  a.step(300);
  b.step(300);
  expect(JSON.stringify(a.view().ships.slice(0, 20))).toBe(
    JSON.stringify(b.view().ships.slice(0, 20)),
  ); // deterministic
});
