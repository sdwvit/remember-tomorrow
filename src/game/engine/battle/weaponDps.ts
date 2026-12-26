import type { EquipItem } from "../ai/equip";
import { weaponExtras, type WeaponMount } from "./combat";
import { createSim, fieldScaleOf, NATIVE_FPS, NATIVE_FRAMES_PER_TICK, radiusOf, type SimShip } from "./sim";

/** One barrel with no turret bonuses. Use the same projectile properties as saved and newly designed ships. */
export const testMount = (item: EquipItem): WeaponMount => ({
  hullSlot: 0, count: 1, arcA: 0, arcB: 64,
  weaponKind: item.kind!, damage: item.damage!, damage2: item.damage2!,
  range: item.range!, range2: item.range2!, speed: item.speed!, reload: item.reload!,
  ...weaponExtras(item),
});

const HP = 1_000_000_000;
const stationary = (typeNo: number, x: number, scale: number, mounts: WeaponMount[]): SimShip => {
  const shooter = mounts.length > 0;
  return {
    typeNo, radius: radiusOf(typeNo, scale), pool: HP, shieldClock: 0,
    speedCap: 0, order: { kind: "wait" }, reloads: mounts.map(() => 0),
    combat: {
      hullPoints: 0, armour: 0, shield: 0, shieldInterval: 0, shieldReload: 0,
      shieldPass: 1, speed: 0, mounts,
    },
    ship: {
      id: shooter ? 1 : 2, side: shooter ? "player" : "enemy", race: 0, name: "Range",
      hullClass: typeNo < 3 ? "frigate" : "cruiser", bodyId: shooter ? undefined : typeNo,
      pos: { x, y: 288 }, facing: shooter ? 0 : Math.PI, speed: 0, hp: HP, maxHp: HP,
      shield: 0, maxShield: 0, targetId: null, action: "idle", destination: null, carrierId: null,
    },
  };
};

/** Sustained single-target damage. Warm up for a full flight, then measure whole reload cycles. */
export const simulateDps = (mount: WeaponMount, typeNo: 2 | 4): number => {
  const scale = fieldScaleOf([{ typeNo: 3, mounts: [mount] }, { typeNo, mounts: [] }]);
  const gun = stationary(3, 100, scale, [mount]);
  const target = stationary(typeNo, 100 + mount.range * 0.9 * scale, scale, []);
  let seed = 47;
  const sim = createSim([gun, target], () => {
    seed = (Math.imul(214013, seed) + 2531011) >>> 0;
    return (seed >>> 16) & 32767;
  }, scale);
  const reload = Math.max(1, Math.round(mount.reload / NATIVE_FRAMES_PER_TICK));
  const cycles = mount.scatter || mount.warheads ? 128 : 4;
  const ticks = reload * cycles;
  const warmup = Math.ceil((mount.range + mount.range2) * (mount.warheads ? 4 : 1) / Math.max(1, mount.speed)) + 110;
  for (let i = 0; i < warmup; i++) {
    sim.step();
  }
  const before = target.pool;
  for (let i = 0; i < ticks; i++) {
    sim.step();
  }
  return (before - target.pool) * NATIVE_FPS / (ticks * NATIVE_FRAMES_PER_TICK);
};
