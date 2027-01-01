// 0045bcc0 / 0045bb90: one ship record of the battle from a side-list entry. Names follow the native record: +0x2c / +0x30 hit points now / full, +0x38 regeneration step,
// +0x48 armour, +0x4c / +0x50 shield strength and recharge interval, +0x54 shield pass share, +0x44 hit points (the group's +0x24 health).
import { isHangarCraft } from "../ai/model";
import type { DesignCombat } from "./combat";
import type { SideEntry } from "./sides";
import type { BattleHullClass, BattleShip, BattleSide, Vec2 } from "./types";

/** The random source of the battle: integers 0..32767 like the C runtime's rand(); one injectable function, no global state. */
export type BattleRng = () => number;

export const ARENA = { width: 768, height: 576 } as const; // shows the whole native field of a battle (4096 x 3072 and up, sim.ts fieldScaleOf)

// The field wraps at its edges, left to right and top to bottom (native 00469680): a ship that leaves one edge comes in at the other, and distances and
// headings go the short way round.
const wrap1 = (v: number, size: number): number => {
  const r = v % size;
  return r < 0 ? r + size : r;
};
/** A coordinate difference the short way round (-size / 2 .. size / 2). */
const short1 = (d: number, size: number): number => d - size * Math.round(d / size);
/** The same point inside the arena (0 <= x < width, 0 <= y < height). */
export const wrapPos = (p: Vec2): Vec2 => ({ ...p, x: wrap1(p.x, ARENA.width), y: wrap1(p.y, ARENA.height) });
/** From a to b the short way round the wrapping field. */
export const delta = (a: Vec2, b: Vec2): Vec2 => ({
  x: short1(b.x - a.x, ARENA.width),
  y: short1(b.y - a.y, ARENA.height),
});
/** Distance the short way round the wrapping field. */
export const wrapDist = (a: Vec2, b: Vec2): number =>
  Math.hypot(short1(b.x - a.x, ARENA.width), short1(b.y - a.y, ARENA.height));

/** The hull classes by the design's hull class number (ShipDesign.shipClass) and size index. */
export const hullClassOf = (shipClass: number, sizeIndex: number, hasHangars: boolean): BattleHullClass => {
  if (hasHangars) {
    return "carrier";
  }
  if (sizeIndex === 0) {
    return "fighter";
  }
  if (sizeIndex < 3) {
    return "frigate";
  }
  if (shipClass === 3 || sizeIndex >= 9) {
    return "base";
  }
  return "cruiser";
};

/** The weapons of a design grouped by name; a turret's `count` barrels all count. */
export const weaponsOf = (combat: DesignCombat): { name: string; count: number }[] => {
  const totals = new Map<string, number>();
  for (const m of combat.mounts) {
    if (m.weaponName) {
      totals.set(m.weaponName, (totals.get(m.weaponName) ?? 0) + m.count);
    }
  }
  return [...totals].map(([name, count]) => ({ name, count }));
};

/** Top speed in native field units per frame: the native +0x2c, design +0x44 / 10 (0045bcc0). */
export const topSpeedOf = (combat: DesignCombat): number => combat.hullPoints / 10;

const EMPTY_COMBAT: DesignCombat = {
  hullPoints: 100,
  armour: 0,
  shield: 0,
  shieldInterval: 0,
  shieldReload: 0,
  shieldPass: 1,
  speed: 3,
  mounts: [],
};

/** Spawn position of 0045bcc0 (the player's list at x = -1, the enemy's at a random x; ours draws the same two numbers the other way round):
 * a throwaway spot, the native places every ship again once the field is sized (0045cc80, placement.ts). */
export const spawnPosition = (side: BattleSide, rng: BattleRng): Vec2 => ({
  x: side === "player" ? rng() % ARENA.width : -1,
  y: rng() % ARENA.height,
});

export const createShip = (
  id: number,
  side: BattleSide,
  entry: SideEntry,
  carrierId: number | null,
  rng: BattleRng,
): BattleShip => {
  const combat = entry.design.combat ?? EMPTY_COMBAT;
  // 004720f0: impacts take down the group's health (+0x24, our count). maxHp is the full health of the group's ships (design +0x48 each),
  // so a group that comes in damaged starts below it.
  const hp = entry.count;
  const per = entry.design.health;
  const maxHp = per > 0 ? Math.max(hp, Math.ceil(hp / per) * per) : hp;
  const shieldTotal = combat.shield;
  return {
    id,
    side,
    race: entry.fleet.owner,
    name: entry.design.name,
    bodyId: entry.design.bodyId,
    weapons: weaponsOf(combat),
    hullClass: hullClassOf(entry.design.shipClass, entry.design.sizeIndex, entry.group.children.some(isHangarCraft)),
    pos: entry.pos ? { ...entry.pos } : spawnPosition(side, rng),
    facing: side === "player" ? 0 : Math.PI,
    speed: 0,
    designSpeed: entry.design.combat?.hullPoints ?? (entry.design.speed ?? 0) / 3,
    hangarLimit: entry.design.hangarLimit,
    hp,
    maxHp,
    shield: shieldTotal,
    maxShield: shieldTotal,
    targetId: null,
    action: "idle",
    destination: null,
    carrierId,
    canRetreat: entry.canRetreat,
  };
};
