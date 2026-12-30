import { WEAPON_ROCKET, type EquipItem } from "../ai/equip";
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
      scannerRange: shooter ? mounts[0].range * scale : 0, // Assume a detected target on the firing range.
      pos: { x, y: 288 }, facing: shooter ? 0 : Math.PI, speed: 0, hp: HP, maxHp: HP,
      shield: 0, maxShield: 0, targetId: null, action: "idle", destination: null, carrierId: null,
    },
  };
};

/** Sustained single-target damage. Warm up for a full flight, then measure whole reload cycles. */
export const simulateDps = (mount: WeaponMount, typeNo: 2 | 4): number => {
  const scale = fieldScaleOf([{ typeNo: 3, mounts: [mount] }, { typeNo, mounts: [] }]);
  // The constructor measures firing rate with a continuous supply of rockets.
  const supplied = mount.weaponKind === WEAPON_ROCKET ? { ...mount, count: Infinity } : mount;
  const gun = stationary(3, 100, scale, [supplied]);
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

export const hasGroupEffect = (mount: WeaponMount): boolean =>
  Boolean(mount.multiply || mount.scatter || mount.warheads);

/** Effective damage per reload against a fresh formation. Let secondary shots
 * finish even when they outlive the reload. Overkill earns no extra damage. */
export const simulateGroupDps = (mount: WeaponMount): number => {
  const formation = [[0, 0], [0, -1], [0, 1], [1, -1.5], [1, -0.5], [1, 0.5], [1, 1.5]];
  const scale = fieldScaleOf([{ typeNo: 3, mounts: [mount] }, ...formation.map(() => ({ typeNo: 2, mounts: [] }))]);
  const trials = mount.scatter || mount.warheads ? 128 : 1;
  let seed = 47;
  let total = 0;
  for (let trial = 0; trial < trials; trial++) {
    const gun = stationary(3, 100, scale, [mount]);
    const targets = formation.map(([x, y], index) => {
      const target = stationary(2, 100 + (mount.range * 0.9 + x * 60) * scale, scale, []);
      target.ship.id = index + 2;
      target.ship.pos.y += y * 60 * scale;
      target.pool = target.ship.hp = target.ship.maxHp = 80;
      return target;
    });
    const sim = createSim([gun, ...targets], () => {
      seed = (Math.imul(214013, seed) + 2531011) >>> 0;
      return (seed >>> 16) & 32767;
    }, scale);
    sim.step();
    gun.reloads[0] = Infinity;
    while (sim.projectiles().length) {
      sim.step();
    }
    total += sim.tallies().get(gun.ship.id)!.dealt.hull;
  }
  return total * NATIVE_FPS / (trials * mount.reload);
};
