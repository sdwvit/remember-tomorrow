// One frame step of the tactical battle (native frame loop 0045ac70: ship AI 004575d0, weapons 0047fb10, projectiles 00465cc0, impacts 004720f0, removal 0045d230).
// A simplified, data-driven port: the native numbers of the design (ranges, reload, damage, shield) drive the fight, the geometry is scaled to our smaller arena.
// The arena shows the battle's whole native field (fieldScaleOf, 0045d970), so ranges, ship sizes and projectile speeds keep their native proportions.
// APPROXIMATION: projectile flight is tuned, not read from the native code; the field wraps at its edges as the native one (00469680, ship.ts wrapPos / delta).
import type { BattleRng } from "./ship";
import { ARENA, delta, topSpeedOf, wrapDist, wrapPos } from "./ship";
import { createFieldGrid, createRangeGrid } from "./field";
import type { DesignCombat } from "./combat";
import type { BattleDamage, BattleEffect, BattleOrderKind, BattleProjectile, BattleShip, BattleShotStats, BattleSound, ShipId, Vec2 } from "./types";
import { hullBound, hullOnWay } from "./hullMask";
import { WEAPON_IMPULSE, WEAPON_LASER, WEAPON_ROCKET } from "../ai/equip";
import type { WeaponMount } from "./combat";
import { HEADINGS, headingIndex, muzzleByHeading } from "./muzzle";

/** One sim tick = this many native frames: one, so the screen (which steps the sim from requestAnimationFrame) moves ships every native frame. */
export const NATIVE_FRAMES_PER_TICK = 1;
/** Native frames a real second at speed 1. */
export const NATIVE_FPS = 40;
/** The tuned numbers below (speeds, periods in ticks) were set for a tick of 4 native frames: this share of them makes one tick. */
export const TUNED_TICK_SHARE = NATIVE_FRAMES_PER_TICK / 4;
/** Arena distance per tick before a match-speed cap. */
export const shipSpeedOf = (combat: DesignCombat, scale: number): number =>
  Math.max(0, topSpeedOf(combat)) * scale * NATIVE_FRAMES_PER_TICK;
/** The tightest circle a ship can fly, in native field units (NOT NATIVE: tuned): a ship turns at most its step / this radius a tick, so it never turns on the spot. */
export const TURN_RADIUS = 50;
/** The widest arc a ship flies towards a point, in native field units (NOT NATIVE: tuned): a point far off to the side would otherwise give an arc as big as
 * the field; past this the ship turns at step / this radius until it faces the point, then flies straight. */
export const MAX_TURN_RADIUS = 4 * TURN_RADIUS;
/** A weapon whose projectile speed is at least this is a beam: it hits the moment it fires. */
const BEAM_SPEED = 1000;
/** A docked fighter of an independent carrier launches when an enemy comes this close to the carrier. */
const AUTO_LAUNCH_RANGE = 160;
/** A fighter this close to its carrier can dock; an escort stays this many radii from its charge. */
const DOCK_DISTANCE = 12;
const ESCORT_RADII = 3;
const RETARGET_EVERY_TICKS = Math.round(8 / TUNED_TICK_SHARE); // 004575d0 retargets every 8 frames of its own timer (tuned: 8 ticks of 4 frames)
const HOLD_FRACTION = 0.8;
/** Body type from which a hull is big (the native `< 4` test on the body type: fighters, interceptors, heavy fighters and shuttles are small). */
export const FIRST_LARGE_TYPE = 4;
/** A circling ship weaves between this fraction of its holding distance and all of it, once every WEAVE_TICKS. */
const WEAVE_MIN = 0.6;
const WEAVE_TICKS = Math.round(60 / TUNED_TICK_SHARE);
/** Point defence bolts overshoot the predicted interception point by this fraction.
 * While no big ship (body type >= FIRST_LARGE_TYPE) with guns is left on the field (checked once a real second), bolts home instead: circling small craft would otherwise never hit each other. */
const BOLT_OVERSHOOT = 0.25;

export type ShipOrder =
  | { kind: "move"; to: Vec2; vector: Vec2; remaining?: Vec2 }
  | { kind: "attack"; target: ShipId }
  | { kind: "escort"; target: ShipId; wards: ShipId[]; members: Set<ShipId> }
  /** Stay put but keep fighting: turn on the spot to the target and fire (NOT NATIVE: the native has no such order). */
  | { kind: "hold" }
  /** Native Wait (00472e00 case 6): stay put, act on command; the ship fires at what comes into its arcs but does not turn to it. */
  | { kind: "wait" }
  | { kind: "toHangars" }
  /** Leave the battle (native state 8 / 9, 0045e760): fly at `heading` off the field, gaining speed. */
  | { kind: "retreat"; heading: number }
  | null;

/** A ship plus the numbers the sim needs but the screen does not. */
export type SimShip = {
  ship: BattleShip;
  combat: DesignCombat;
  /** Hit points left (native ship record +0x44, the group's +0x24 health, 0045bcc0); the ship is destroyed below 1. */
  pool: number;
  radius: number;
  reloads: number[];
  shieldClock: number;
  order: ShipOrder;
  /** Orders waiting behind `order`, next first: when the current order is done (or its target is gone) the next one starts. Absent = none. */
  queue?: Exclude<ShipOrder, null>[];
  /** Speed limit in world units per tick set by "match speed"; null = the ship's own top speed. */
  speedCap: number | null;
  /** The native body type number (design sizeIndex, 0 fighter .. 10 platform): a beam lives longer at a big hull, explosions take its width. Absent = 0. */
  typeNo?: number;
  /** The design's health: one ship's worth of the group's health (a new group's +0x24 is design.health), so the ships in it = ceil(pool / health). Absent = 1. */
  health?: number;
  /** A retreating ship's speed this tick, in world units; it grows every tick (absent until the retreat starts). */
  fleeSpeed?: number;
};

type Flight = {
  id: number;
  sim: SimShip;
  /** null: a MIRV warhead that found no ship in reach; it flies on along `vel` until its range is spent. */
  target: SimShip | null;
  kind: BattleProjectile["kind"];
  damage: number;
  pos: Vec2;
  speed: number;
  weapon?: BattleProjectile["weapon"];
  born: number;
  /** Earlier positions, newest first (a rocket's smoke). */
  trail: Vec2[];
  /** Last unit heading, retained if guidance loses its target. */
  dir: Vec2;
  homing?: boolean;
  /** The distance a straight bolt still flies before it is a miss. */
  left?: number;
  /** A rocket a gun has fired at (native missile +1, 00457d40): no other gun takes it. */
  claimed?: "beam" | "bolt";
  /** A point-defence bolt: the rocket it was fired at (target is null); it flies straight and destroys the rockets it meets. */
  rocket?: Flight;
  /** The weapon that fired it (sound1, warheads, damage2, half size). */
  mount?: WeaponMount;
  /** A rocket's flight left in world units (missile +0x14, spent by distance travelled after coast): at the end it plays Sound1 and a MIRV splits (00465450). */
  rangeLeft?: number;
  /** What a MIRV's warheads get as their own range (missile +0x18: Range2, plus what the first stage was cut short by). */
  range2Left?: number;
  /** A warhead (004647e0): it does not split again. */
  warhead?: boolean;
  /** A warhead's drift right after the split (missile +0xcc frames at +0xc / +0x10, 004647e0); the range is not spent meanwhile. */
  coast?: number;
  vel?: Vec2;
  /** A bolt's first stage (bolt +0x1c): when it has flown this far it plays Sound1 and hits with Damage2 from then on (0047fb10 / 0047dc50). */
  stage1?: number;
  /** Only the lead component plays the stage change sound. */
  silentStage?: boolean;
  /** Destroyed this tick (missile +0 = 1). */
  dead?: boolean;
};
type Beam = BattleProjectile & { life: number; left: number };

/** What one ship did in the fight, counted by the sim for the after-battle report (no native counterpart). */
export type ShipTally = {
  shots: Record<BattleProjectile["kind"], BattleShotStats>;
  dealt: BattleDamage;
  taken: BattleDamage;
  kills: number;
  killedBy?: ShipId;
  /** It was on the field at some point (not docked the whole fight). */
  fielded: boolean;
};
const newTally = (): ShipTally => ({
  shots: { beam: { fired: 0, hit: 0 }, bolt: { fired: 0, hit: 0 }, rocket: { fired: 0, hit: 0 } },
  dealt: { shield: 0, hull: 0 },
  taken: { shield: 0, hull: 0 },
  kills: 0,
  fielded: false,
});

/** Frames an effect of each kind shows (the explosion kinds table 0047a150: counter from 1, removed at the count). */
export const EFFECT_FRAMES: Record<BattleEffect["kind"], number> = { 0: 9, 1: 9, 2: 16, 4: 25 };
/** Rocket trail points kept, one a tick: enough for 10 native frames of smoke (shots.ts smokePoints). */
const TRAIL_TICKS = Math.ceil(9 / NATIVE_FRAMES_PER_TICK);

/** Native ship extent (width, 00464470) by body type number 0..10, in 1/32 field units: fighter 32, interceptor 35, heavy fighter 38, shuttle 50, corvette 640 (= combat satellite), light cruiser 800, heavy cruiser 960, battlecruiser 1200, dreadnought 1760 (= orbital platform). */
const NATIVE_WIDTH = [32, 35, 38, 50, 640, 800, 960, 1200, 1760, 640, 1760];
export const widthOf = (typeNo: number): number => NATIVE_WIDTH[Math.min(Math.max(typeNo, 0), 10)];
/** Radius in arena units: half the native width at the battle's field scale (fieldScaleOf), with a floor so the small hulls stay hittable. */
export const radiusOf = (typeNo: number, scale: number): number => Math.max(0.5, (widthOf(typeNo) / 2) * scale);

/** The native field width of a battle (0045d970): the sum over the ship records of 3/2 of the width (small craft, body type < 4) or 5/2 (big ships, which are
 * also counted), at least 4x the longest weapon reach (range + range2); then 0xc00 at least, 0xc000 above 0x9000, else (sum / 1024 / 3) times 0x1000 with
 * 0x1000 (or 0x2000 for more than two big ships) at least. The height is 3/4 of it, the shape of our arena.
 * APPROXIMATION: the native also grows the field until the ships fit the screen scale (DAT_0051a428 / DAT_0051a438); not ported. */
export const nativeFieldWidth = (
  records: { typeNo: number; mounts: { range: number; range2: number }[] }[],
): number => {
  let sum = 0;
  let big = 0;
  let reach = 0;
  for (const r of records) {
    const w = widthOf(r.typeNo);
    if (r.typeNo < FIRST_LARGE_TYPE) {
      sum += Math.trunc((w * 3) / 2);
    } else {
      sum += Math.trunc((w * 5) / 2);
      big++;
    }
    for (const m of r.mounts) {
      reach = Math.max(reach, m.range + m.range2);
    }
  }
  sum = Math.max(sum, 4 * reach);
  if (sum < 0xc00) {
    sum = 0xc00;
  } else if (sum > 0x9000) {
    return 0xc000;
  }
  let k = Math.trunc((sum >> 10) / 3);
  if (k <= 1) {
    k = big > 2 ? 2 : 1;
  }
  return k * 0x1000;
};
/** Arena units per native unit for a battle of these ship records: our arena shows the whole native field. */
export const fieldScaleOf = (records: Parameters<typeof nativeFieldWidth>[0]): number =>
  ARENA.width / nativeFieldWidth(records);

const dist = wrapDist;
const alive = (s: SimShip): boolean => s.ship.action !== "destroyed";
/** On the field: alive and not parked in a hangar. */
const onField = (s: SimShip): boolean => present(s) && !s.ship.docked;
/** Alive and still in the battle: not destroyed and not retreated off the field (a docked ship is present, in its carrier). */
const present = (s: SimShip): boolean => alive(s) && !s.ship.retreated;
/** 00457d40 state 9: a retreating ship's speed grows by 0.5% each native frame. */
const FLEE_GROWTH = 1.005 ** NATIVE_FRAMES_PER_TICK;
/** The weapon kind byte when it names one (laser, impulse, rocket), else a guess from the numbers (a stub design without kind bytes). */
const KIND_OF_BYTE: Record<number, BattleProjectile["kind"]> = {
  [WEAPON_LASER]: "beam",
  [WEAPON_IMPULSE]: "bolt",
  [WEAPON_ROCKET]: "rocket",
};
const kindOf = (m: Pick<WeaponMount, "damage" | "speed" | "weaponKind">): BattleProjectile["kind"] => {
  const byByte = KIND_OF_BYTE[m.weaponKind];
  if (byByte) {
    return byByte;
  }
  if (m.speed >= BEAM_SPEED) {
    return "beam";
  }
  return m.damage >= 20 ? "rocket" : "bolt";
};

const boltCount = (mount: WeaponMount): number => Math.max(1, mount.bolts ?? mount.warheads ?? 1);

// Tuned standard deviation for RandomNormal (BehType2 3). Box–Muller uses
// two battle RNG draws per component, with a strictly positive first sample.
const BOLT_SCATTER_SIGMA = Math.PI / 12;
const scatterDirection = (dir: Vec2, rng: BattleRng): Vec2 => {
  const u = ((rng() & 0x7fff) + 0.5) / 32768;
  const v = (rng() & 0x7fff) / 32768;
  const normal = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  const angle = Math.atan2(dir.y, dir.x) + normal * BOLT_SCATTER_SIGMA;
  return { x: Math.cos(angle), y: Math.sin(angle) };
};

/** 00465a9a: roll once per rocket. A blocked hit spills excess damage into the hull. */
const applyDamage = (target: SimShip, damage: number, rocket: boolean, rng: BattleRng): number => {
  const ship = target.ship;
  const bypass = rocket && rng() % 100 < 100 * Math.fround(target.combat.shieldPass ?? 0);
  const absorbed = bypass ? 0 : Math.min(ship.shield, damage);
  ship.shield -= absorbed;
  target.pool -= damage - absorbed;
  ship.hp = Math.max(0, target.pool);
  if (target.pool < 1) {
    ship.hp = 0;
    ship.action = "destroyed";
    ship.speed = 0;
    ship.targetId = null;
  }
  return absorbed;
};

export type Sim = {
  step(): void;
  projectiles(): BattleProjectile[];
  effects(): BattleEffect[];
  sideAlive(side: "player" | "enemy"): number;
  /** Ticks since a hit last did damage (to shield or hull), or since the start when none has. */
  sinceDamage(): number;
  /** Bolts home from now on while no big ship with guns is on the field (BOLT_OVERSHOOT); the session calls it once a real second. */
  checkHoming(): void;
  /** Takes a fighter out of its hangar at the carrier's position. */
  launch(s: SimShip): void;
  /** Orders a ship off the field (native Retreat): it turns to the farthest corner and flies away gaining speed. */
  retreat(s: SimShip): void;
  /** What each ship has done so far, by id (copies). */
  tallies(): Map<ShipId, ShipTally>;
  /** The shots' sounds since the last call (and empties the list). */
  takeSounds(): BattleSound[];
};

/** `scale`: arena units per native unit (fieldScaleOf); weapon ranges and projectile speeds are native numbers. */
export const createSim = (ships: SimShip[], rng: BattleRng, scale: number): Sim => {
  const byId = new Map(ships.map((s) => [s.ship.id, s]));
  let tick = 0;
  let lastDamage = 0; // tick of the last hit that did damage
  let boltsHome = false; // no big ship with guns on the field at the last checkHoming (BOLT_OVERSHOOT)
  const checkHoming = (): void => {
    boltsHome = !ships.some((s) => onField(s) && (s.typeNo ?? 0) >= FIRST_LARGE_TYPE && s.combat.mounts.length > 0);
  };
  checkHoming();
  let nextProjectile = 1;
  const flights: Flight[] = [];
  let beams: Beam[] = [];
  let effects: BattleEffect[] = [];
  let nextEffect = 1;
  let sounds: BattleSound[] = [];
  /** Explosion sounds made this tick: 0047a330 plays an explosion's sample on the frame after it is made. */
  let nextSounds: BattleSound[] = [];
  /** Laser impacts on rockets (004720f0 missile branch), made by 00471f50 with a 1-frame delay: applied at the start of the next tick, before anything moves. */
  const rocketImpacts: Vec2[] = [];
  const wrecks = new Map<number, { ship: BattleShip; speed: number }>();
  const typeOf = (s: SimShip): number => s.typeNo ?? 0;
  const tally = new Map(ships.map((s) => [s.ship.id, newTally()]));
  const tallyOf = (s: SimShip): ShipTally => tally.get(s.ship.id)!;
  /** A hit: a shield flash on a shielded ship (0047a2f0), else a small explosion (kind 0 rocket, 1 shot or beam, 0047a2b0); a kill adds the ship's explosion (0047a4e0). */
  const hit = (shooter: SimShip, kind: BattleProjectile["kind"], target: SimShip, damage: number, at: Vec2): void => {
    const rocket = kind === "rocket";
    const shielded = target.ship.shield > 0,
      poolBefore = Math.max(0, target.pool),
      wasAlive = alive(target);
    const speed = target.ship.speed;
    const toShield = applyDamage(target, damage, rocket, rng),
      toHull = Math.min(poolBefore, damage - toShield),
      by = tallyOf(shooter),
      on = tallyOf(target);
    by.shots[kind].hit++;
    by.dealt.shield += toShield;
    by.dealt.hull += toHull;
    on.taken.shield += toShield;
    on.taken.hull += toHull;
    if (wasAlive && !alive(target)) {
      place(target);
      by.kills++;
      on.killedBy = shooter.ship.id;
    }
    if (damage > 0) {
      lastDamage = tick;
    }
    const t = typeOf(target);
    effects.push(
      shielded
        ? {
            id: nextEffect++,
            kind: 2,
            pos: { ...at },
            center: { ...target.ship.pos },
            age: 1,
            half: widthOf(t) / 2,
            shipId: target.ship.id,
            typeNo: t,
          }
        : { id: nextEffect++, kind: rocket ? 0 : 1, pos: { ...at }, age: 1, half: rocket ? 10 : 5 },
    );
    if (wasAlive && !alive(target)) {
      if (speed > 0) {
        wrecks.set(nextEffect, { ship: target.ship, speed });
      }
      // 0047a4e0 -> 0047a050: the ship's explosion plays sample rand % 7 + 7 (width under 201) or rand % 6 + 3, of the table 0045d6f0 fills
      // (3 expl, 4..13 expl0..expl9); 0047a330 plays it at the explosion's place
      const n = widthOf(t) < 201 ? (rng() % 7) + 7 : (rng() % 6) + 3;
      nextSounds.push({ name: n === 3 ? "expl" : `expl${n - 4}`, pos: { ...target.ship.pos } });
      effects.push({
        id: nextEffect++,
        kind: 4,
        pos: { ...target.ship.pos },
        age: 1,
        half: widthOf(t) / 2 + 1,
        shipId: target.ship.id,
        typeNo: t,
      });
    }
  };

  // Deployment can reposition ships before the first tick. After that, movement,
  // launch, docking, retreat and destruction update membership as they happen.
  const numberOf = new Map(ships.map((s, i) => [s, i]));
  const posOf = (i: number): Vec2 => ships[i].ship.pos;
  const grids = { player: createFieldGrid(ships.length, posOf), enemy: createFieldGrid(ships.length, posOf) };
  const place = (s: SimShip): void => grids[s.ship.side].place(numberOf.get(s)!, onField(s) ? s.ship.pos : null);
  const onFieldNo = (i: number): boolean => onField(ships[i]);
  const opponentsOf = (s: SimShip) => grids[s.ship.side === "player" ? "enemy" : "player"];
  /** The opponent on the field nearest to `s` (ties: the first in the ship list). */
  const nearestOpponent = (s: SimShip): SimShip | null => {
    const i = opponentsOf(s).nearest(s.ship.pos, onFieldNo);
    return i === null ? null : ships[i];
  };
  // Hull slots, mount ranges and arena scale are fixed for the battle.
  const weapons = ships.map(({ ship, combat }) => {
    const ranges = combat.mounts.map((m) => m.range);
    return {
      rockets: combat.mounts.map((m) => m.count),
      directional: combat.mounts.find((m) => kindOf(m) !== "rocket" && m.arcB < HEADINGS / 2),
      longest: Math.max(0, ...ranges) * scale,
      defenceRange: combat.mounts.reduce((r, m) => kindOf(m) === "rocket" ? r : Math.max(r, m.range * scale), 0),
      shortest: ranges.length ? Math.min(...ranges) * scale : 0,
      muzzles: combat.mounts.map((m) => muzzleByHeading(ship.bodyId, m.hullSlot)),
    };
  });
  type Weapons = (typeof weapons)[number];

  /** The current order is done: the next queued one (if any) takes its place. */
  const nextOrder = (s: SimShip): void => {
    s.order = s.queue?.shift() ?? null;
  };

  const chooseTarget = (s: SimShip): SimShip | null => {
    if (s.order?.kind === "attack") {
      const ordered = byId.get(s.order.target);
      if (ordered && present(ordered)) {
        return ordered;
      }
      nextOrder(s);
      if (s.order?.kind === "attack") {
        return chooseTarget(s);
      }
    }
    const current = s.ship.targetId === null ? undefined : byId.get(s.ship.targetId);
    if (current && present(current) && (tick + s.ship.id) % RETARGET_EVERY_TICKS !== 0) {
      return current;
    }
    return nearestOpponent(s);
  };

  const maxSpeedOf = (s: SimShip): number => {
    const ownTop = shipSpeedOf(s.combat, scale);
    return s.speedCap === null ? ownTop : Math.min(ownTop, s.speedCap);
  };
  const turnRadius = TURN_RADIUS * scale,
    maxTurnRadius = MAX_TURN_RADIUS * scale;
  /** The turn (radians, + = towards +y from +x) of a ship stepping `step` towards a point `v` away. It flies the arc through the point that leaves along its
   * facing, so the point stays on its path; an arc tighter than the turn radius cannot be flown: a point behind turns the ship at its tightest, a point
   * inside its turning circle makes it fly straight on until it can reach it; an arc wider than MAX_TURN_RADIUS is flown on that radius instead. */
  const turnOf = (s: SimShip, v: Vec2, step: number): number => {
    let diff = Math.atan2(v.y, v.x) - s.ship.facing;
    diff -= 2 * Math.PI * Math.round(diff / (2 * Math.PI));
    const sin = Math.sin(Math.abs(diff));
    if (sin < 1e-9) {
      return Math.abs(diff) < 1 ? diff : step / turnRadius; // dead ahead: face it; dead behind: turn the tightest
    }
    const r = Math.hypot(v.x, v.y) / (2 * sin);
    if (r < turnRadius * (1 - 1e-9)) {
      return 0;
    }
    if (Math.abs(diff) > Math.PI / 2) {
      return Math.sign(diff) * (step / turnRadius);
    }
    // an arc wider than the widest: turn on the widest arc, never past facing the point
    return Math.sign(diff) * (r > maxTurnRadius ? Math.min(Math.abs(diff), step / maxTurnRadius) : step / r);
  };
  /** Moves the ship `step` along its turn (along the chord of the arc) and faces it at the arc's end. */
  const advance = (s: SimShip, turn: number, step: number, wrap: boolean): void => {
    const mid = s.ship.facing + turn / 2;
    s.ship.facing += turn;
    const p = { x: s.ship.pos.x + Math.cos(mid) * step, y: s.ship.pos.y + Math.sin(mid) * step };
    s.ship.pos = wrap ? wrapPos(p) : p;
  };
  const ARRIVE_EPS = 1e-6;
  const moveToward = (s: SimShip, to: Vec2, stopAt: number, direction = delta(s.ship.pos, to)): void => {
    const d = Math.hypot(direction.x, direction.y);
    if (d <= stopAt + ARRIVE_EPS) {
      // within rounding of the stop distance: arrived (a step of d - stopAt there is ~1e-15, never quite 0, and the ship would hang)
      s.ship.speed = 0;
      return;
    }
    const maxSpeed = maxSpeedOf(s);
    const step = Math.min(maxSpeed, d - stopAt);
    advance(s, turnOf(s, direction, step), step, true);
    s.ship.speed = step;
    place(s);
  };

  /** A holding ship turns on the spot towards `to`, as fast as it turns at its top speed on its tightest turn; a ship that cannot move does not turn. */
  const turnInPlace = (s: SimShip, to: Vec2, arcA?: number): void => {
    const most = maxSpeedOf(s) / turnRadius;
    const v = delta(s.ship.pos, to);
    const bearing = Math.atan2(v.y, v.x);
    // Aim at the centre of the firing sector to avoid rounding across a heading boundary.
    const facing = arcA === undefined ? bearing : Math.PI / 2 - ((headingIndex(bearing) - arcA - 0.5) * 2 * Math.PI) / HEADINGS;
    let diff = facing - s.ship.facing;
    diff -= 2 * Math.PI * Math.round(diff / (2 * Math.PI));
    s.ship.facing += Math.max(-most, Math.min(most, diff));
  };

  const orderKind = (s: SimShip): BattleOrderKind => s.order?.kind ?? "none";

  const engage = (s: SimShip, target: SimShip, guns: Weapons): void => {
    let hold = s.radius + guns.shortest * HOLD_FRACTION;
    // Radar measures centre to centre. Close until we have contact, even with long-range guns.
    const radar = s.ship.scannerRange ?? 0;
    if (radar > 0 && radar < hold && !detected(s, target)) {
      hold = radar * HOLD_FRACTION;
    }
    if (s.typeNo !== undefined && s.typeNo < FIRST_LARGE_TYPE) {
      circle(s, target, hold);
    } else {
      moveToward(s, target.ship.pos, hold);
      // Keep tracking after stopping, including ships with side or rear guns.
      if (s.ship.speed === 0 && guns.directional) {
        turnInPlace(s, target.ship.pos, guns.directional.arcA);
      }
    }
    s.ship.action = "attacking";
  };

  /** Carries out the standing order; returns the target to fire at (null = none). */
  const act = (s: SimShip, guns: Weapons): SimShip | null => {
    const order = s.order;
    if (order?.kind === "retreat") {
      // 00457d40 states 8 / 9 return before the weapons: a retreating ship does not fire
      s.ship.targetId = null;
      s.ship.attackId = null;
      s.ship.destination = null;
      s.ship.order = "retreat";
      flee(s, order.heading);
      return null;
    }
    const attacker = order?.kind === "escort" && guns.longest > 0 ? threatTo(s, order.members) : null;
    const target = attacker ?? chooseTarget(s);
    s.ship.targetId = target?.ship.id ?? null;
    s.ship.speed = 0;
    s.ship.order = orderKind(s);
    s.ship.destination = null;
    s.ship.attackId = s.order?.kind === "attack" ? s.order.target : null; // chooseTarget has dropped a dead target's order
    if (order?.kind === "move") {
      const before = s.ship.pos;
      let remaining = order.remaining ?? delta(before, order.to);
      // Extend from the exact waypoint, avoiding drift from the arrival tolerance.
      if (s.ship.continueStraight && Math.hypot(remaining.x, remaining.y) <= 2 + ARRIVE_EPS && Math.hypot(order.vector.x, order.vector.y) > 2) {
        order.to = wrapPos({ x: order.to.x + order.vector.x, y: order.to.y + order.vector.y });
        remaining = { x: remaining.x + order.vector.x, y: remaining.y + order.vector.y };
      }
      moveToward(s, order.to, 2, remaining);
      if (order.remaining) {
        // Subtract only the step flown, even when the ship crossed a seam.
        const flown = delta(before, s.ship.pos);
        order.remaining = { x: remaining.x - flown.x, y: remaining.y - flown.y };
      }
      s.ship.action = "moving";
      s.ship.destination = order.to;
      if (s.ship.speed === 0) {
        nextOrder(s);
        s.ship.destination = null;
        s.ship.action = "idle";
        s.ship.order = orderKind(s);
      }
    } else if (order?.kind === "toHangars") {
      returnToHangar(s);
    } else if (order?.kind === "escort") {
      if (attacker) {
        engage(s, attacker, guns);
      } else {
        escort(s, order);
      }
    } else if (order?.kind === "hold") {
      if (target) {
        turnInPlace(s, target.ship.pos);
      }
      s.ship.action = target ? "attacking" : "idle";
    } else if (order?.kind === "wait" || (s.ship.autonomy === "on-command" && s.order?.kind !== "attack")) {
      s.ship.action = "idle";
    } else if (target && guns.longest > 0) {
      engage(s, target, guns);
    } else {
      s.ship.action = "idle";
    }
    return target;
  };

  /** A small craft in a fight: it closes to `hold`, then flies round its target at full speed (every other ship the other way), weaving in and out of that distance. */
  const circle = (s: SimShip, target: SimShip, hold: number): void => {
    const c = target.ship.pos,
      d = dist(s.ship.pos, c);
    if (d > hold * 1.25) {
      moveToward(s, c, hold);
      return;
    }
    const weave =
      WEAVE_MIN + ((1 - WEAVE_MIN) * (1 + Math.sin(((tick + s.ship.id * 17) * 2 * Math.PI) / WEAVE_TICKS))) / 2;
    const r = Math.max(hold * weave, target.radius + s.radius);
    const turn = s.ship.id % 2 === 0 ? 1 : -1;
    const ahead = Math.min(1.5, Math.max(0.5, (3 * maxSpeedOf(s)) / TUNED_TICK_SHARE / r)); // aim a little ahead on the circle so the ship keeps its speed
    const out = delta(c, s.ship.pos),
      a = (d > 1e-9 ? Math.atan2(out.y, out.x) : 0) + turn * ahead;
    moveToward(s, { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }, 0);
  };

  /** 00457d40 state 9: the ship flies straight on, not wrapping at the edges, its speed growing each frame, until its box is wholly off the field
   * (004502a0); then it has left the battle (+2 set, +1 cleared), and the fighters docked in it with it.
   * APPROXIMATION: state 8 first turns the ship to the heading at its turn rate (00453ed0) at top speed; ours turns to it on its turn radius while gaining speed. */
  const flee = (s: SimShip, heading: number): void => {
    const v = s.fleeSpeed ?? maxSpeedOf(s);
    s.fleeSpeed = v * FLEE_GROWTH;
    s.ship.speed = v;
    s.ship.action = "retreating";
    let diff = heading - s.ship.facing;
    diff -= 2 * Math.PI * Math.round(diff / (2 * Math.PI));
    const most = v / turnRadius;
    advance(s, Math.max(-most, Math.min(most, diff)), v, false);
    const p = s.ship.pos;
    s.ship.pos = p;
    const r = s.radius;
    if (p.x + r > 0 && p.y + r >= 0 && p.x - r < ARENA.width && p.y - r < ARENA.height) {
      place(s);
      return;
    }
    for (const t of [s, ...ships.filter((c) => c.ship.docked && c.ship.carrierId === s.ship.id)]) {
      t.ship.retreated = true;
      t.ship.speed = 0;
      t.order = null;
      t.queue = undefined;
      place(t);
    }
  };

  /** 0045e760 / 00472580: the ship turns to the field corner farthest from it (so it crosses the field) and flies off; it takes its top speed again
   * (+0x2c = +0x30, a "match speed" cap goes). APPROXIMATION: the native measures from the box's top left corner, ours from the centre. */
  const retreat = (s: SimShip): void => {
    const p = s.ship.pos;
    let far = { x: 0, y: 0 },
      best = -1;
    for (const c of [
      { x: 0, y: 0 },
      { x: ARENA.width, y: 0 },
      { x: 0, y: ARENA.height },
      { x: ARENA.width, y: ARENA.height },
    ]) {
      const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
      if (d > best) {
        best = d;
        far = c;
      }
    }
    s.order = { kind: "retreat", heading: Math.atan2(far.y - p.y, far.x - p.x) };
    s.queue = undefined;
    s.speedCap = null;
    s.fleeSpeed = undefined;
  };

  const returnToHangar = (s: SimShip): void => {
    const carrier = s.ship.carrierId === null ? undefined : byId.get(s.ship.carrierId);
    if (!carrier || !present(carrier)) {
      nextOrder(s);
      s.ship.action = "idle";
      return;
    }
    moveToward(s, carrier.ship.pos, 0);
    s.ship.action = "retreating";
    if (dist(s.ship.pos, carrier.ship.pos) <= DOCK_DISTANCE) {
      dock(s, carrier);
    }
  };

  const dock = (s: SimShip, carrier: SimShip): void => {
    s.ship.docked = true;
    s.ship.pos = { ...carrier.ship.pos };
    s.ship.speed = 0;
    s.ship.targetId = null;
    s.ship.action = "idle";
    s.ship.order = "none";
    s.order = null;
    s.queue = undefined; // a docked fighter waits in the hangar for a new order
    place(s);
  };

  // Remember actual fire through reloads. Merely acquiring a distant target isn't an attack.
  const recentFire = new Map<SimShip, { victim: ShipId; until: number }>();
  const threatTo = (guard: SimShip, members: Set<ShipId>): SimShip | null => {
    let closest = Infinity;
    let threat: SimShip | null = null;
    for (const [enemy, shot] of recentFire) {
      if (shot.until < tick || !onField(enemy)) {
        recentFire.delete(enemy);
      } else if (members.has(shot.victim) && enemy.order?.kind !== "retreat") {
        const distance = dist(guard.ship.pos, enemy.ship.pos);
        if (distance < closest) {
          closest = distance;
          threat = enemy;
        }
      }
    }
    return threat;
  };

  const escort = (s: SimShip, order: Extract<ShipOrder, { kind: "escort" }>): void => {
    let ward = byId.get(order.target);
    if (!ward || !onField(ward)) {
      ward = order.wards.map((id) => byId.get(id)!).find(onField);
      if (!ward) {
        nextOrder(s);
        s.ship.action = "idle";
        return;
      }
      order.target = ward.ship.id;
    }
    // Leave room for the tightest turn even at the inward edge of the weave.
    const orbit = Math.max((s.radius + ward.radius) * ESCORT_RADII, turnRadius / WEAVE_MIN);
    circle(s, ward, orbit);
    s.ship.action = s.ship.speed > 0 ? "moving" : "idle";
  };

  const launch = (s: SimShip): void => {
    const carrier = s.ship.carrierId === null ? undefined : byId.get(s.ship.carrierId);
    s.ship.docked = false;
    // 00473800: the fighter appears at the carrier's centre, scattered 15..59 units by 00454220 (rand % 0x2d + 0xf).
    if (carrier) {
      const angle = ((rng() % 360) * Math.PI) / 180;
      const distance = (rng() % 45) + 15;
      s.ship.pos = wrapPos({
        x: carrier.ship.pos.x + Math.cos(angle) * distance,
        y: carrier.ship.pos.y + Math.sin(angle) * distance,
      });
    }
    place(s);
  };

  const carrierThreats = new Map<SimShip, boolean>();
  /** Only AI craft launch on proximity. Both sides evacuate a destroyed carrier. */
  const autoLaunch = (s: SimShip): void => {
    if (!s.ship.docked || !present(s)) {
      return;
    }
    const carrier = s.ship.carrierId === null ? undefined : byId.get(s.ship.carrierId);
    if (!carrier || !alive(carrier)) {
      launch(s);
      // A player evacuation can put a new opponent in range between two AI launches.
      if (s.ship.side === "player") {
        for (const [other, threatened] of carrierThreats) {
          if (!threatened && dist(other.ship.pos, s.ship.pos) <= AUTO_LAUNCH_RANGE) {
            carrierThreats.set(other, true);
          }
        }
      }
      return;
    }
    if (s.ship.side !== "enemy" || s.ship.autonomy === "on-command") {
      return;
    }
    let threatened = carrierThreats.get(carrier);
    if (threatened === undefined) {
      threatened = opponentsOf(s).anyWithin(carrier.ship.pos, AUTO_LAUNCH_RANGE, onFieldNo);
      carrierThreats.set(carrier, threatened);
    }
    if (threatened) {
      launch(s);
    }
  };

  const missileAllowed = (s: SimShip): boolean => (s.ship.missiles ?? "allow") !== "forbid";

  // Flights stay in launch order and only append while ships fire. Include launches
  // earlier this tick, even when another ship has already queried the grid.
  const rocketGrids = () => ({ player: createRangeGrid<number>(ARENA), enemy: createRangeGrid<number>(ARENA) });
  let rockets = rocketGrids();
  // Counts are only used during firing. Bolt collisions still need claimed rockets in the grid.
  const unclaimed = { player: 0, enemy: 0 };
  let indexed = 0;

  const indexFlights = () => {
    for (; indexed < flights.length; indexed++) {
      const f = flights[indexed];
      if (f.kind === "rocket") {
        rockets[f.sim.ship.side].add(f.pos, indexed);
        if (!f.dead && !f.claimed) {
          unclaimed[f.sim.ship.side]++;
        }
      }
    }
  };
  const enemySide = (s: SimShip) => (s.ship.side === "player" ? "enemy" : "player");

  // Enemy flights stay put while one ship fires. Reuse distances, but check
  // claims and predict aim per mount: a preceding shot can destroy a target.
  const candidates: number[] = [];
  const distances: number[] = [];
  let scanned = false;
  const nearRocket = (s: SimShip, mount: WeaponMount, muzzle: Vec2, heading: number): Flight | undefined => {
    if (!scanned) {
      scanned = true;
      candidates.length = distances.length = 0;
      const range = weapons[numberOf.get(s)!].defenceRange;
      rockets[enemySide(s)].some(s.ship.pos, range + s.radius, (i) => {
        const f = flights[i];
        if (!f.dead && !f.claimed) {
          const d = dist(s.ship.pos, f.pos) - s.radius;
          if (d <= range) {
            candidates.push(i);
            distances.push(d);
          }
        }
        return false;
      });
    }
    const reach = mount.range * scale;
    let best = -1, bd = Infinity;
    for (let j = 0; j < candidates.length; j++) {
      const i = candidates[j], d = distances[j];
      if (d > reach || d > bd || (d === bd && i > best)) {
        continue;
      }
      const f = flights[i];
      if (f.claimed || turnTo(heading, mount, delta(muzzle, nextPosOf(f))) > mount.arcB) {
        continue;
      }
      best = i;
      bd = d;
    }
    return flights[best];
  };
  const direction = (v: Vec2, fallback: Vec2): Vec2 => {
    const d = Math.hypot(v.x, v.y);
    return d > 1e-9 ? { x: v.x / d, y: v.y / d } : fallback;
  };

  const guidanceTarget = (f: Flight): SimShip | null =>
    f.homing && f.target && present(f.target) ? f.target : null;

  // Only losing an assigned target triggers a search. A targetless warhead keeps flying.
  const rocketTarget = (f: Flight): SimShip | null => {
    if (!f.target || present(f.target)) {
      return f.target;
    }
    if (!f.homing) {
      return null;
    }
    const i = opponentsOf(f.sim).nearest(f.pos, onFieldNo);
    return i !== null && dist(f.pos, ships[i].ship.pos) <= (f.rangeLeft ?? 0) ? ships[i] : null;
  };

  // 00465450: +0xc4 is the thrust heading, independent of momentum (+0xc/+0x10).
  // Weapon BehType 1 (+0xe0) steers. 00453e80 takes the shorter arc, up to three steps.
  const rocketStep = (f: Flight, target: SimShip | null) => {
    let dir = f.dir;
    const vel = f.vel ?? { x: dir.x * f.speed, y: dir.y * f.speed }; // 00464590 launches at full speed
    if (f.coast) {
      return { dir, vel };
    }
    if (f.homing && target) {
      const aim = delta(f.pos, target.ship.pos);
      const step = (2 * Math.PI) / HEADINGS;
      const current = Math.round(Math.atan2(dir.y, dir.x) / step);
      const desired = Math.round(Math.atan2(aim.y, aim.x) / step);
      const turn = (desired - current + HEADINGS) % HEADINGS;
      const angle = (current + (turn < HEADINGS / 2 ? Math.min(turn, 3) : Math.max(turn - HEADINGS, -3))) * step;
      dir = { x: Math.cos(angle), y: Math.sin(angle) };
      if (dir.x * aim.x + dir.y * aim.y < 0) {
        return { dir, vel }; // no thrust while facing away
      }
    }
    const x = vel.x + dir.x * f.speed / 8,
      y = vel.y + dir.y * f.speed / 8;
    const speed = Math.hypot(x, y);
    const k = speed > f.speed ? f.speed / speed : 1;
    return { dir, vel: { x: x * k, y: y * k } };
  };

  /** Predict the same step for point defence that the rocket will take. */
  const nextPosOf = (f: Flight): Vec2 => {
    const move = rocketStep(f, rocketTarget(f)).vel;
    return { x: f.pos.x + move.x, y: f.pos.y + move.y };
  };

  const beamOf = (s: SimShip, mount: WeaponMount, from: Vec2, to: Vec2, life: number): Beam => ({
    id: nextProjectile++,
    side: s.ship.side,
    kind: "beam",
    pos: from,
    facing: s.ship.facing,
    to,
    weapon: mount.weaponName ? { name: mount.weaponName, forClass: mount.weaponClass ?? 1 } : undefined,
    age: 0,
    life,
    left: life,
    count: mount.count,
  });
  const muzzleOf = (s: SimShip, off: Vec2 | undefined): Vec2 => {
    return off ? { x: s.ship.pos.x + off.x * scale, y: s.ship.pos.y + off.y * scale } : { ...s.ship.pos };
  };
  const sound = (mount: WeaponMount, at: Vec2): void => {
    if (mount.sound) {
      sounds.push({ name: mount.sound, pos: { ...at } });
    }
  };
  const sound1 = (mount: WeaponMount | undefined, at: Vec2): void => {
    if (mount?.sound1) {
      sounds.push({ name: mount.sound1, pos: { ...at } });
    }
  };
  /** 00453b50 / 00453490: how many 64ths of a turn the turret (arcA turned by the ship's heading) is off the way `v`. */
  const turnTo = (heading: number, mount: WeaponMount, v: Vec2): number => {
    const dir = headingIndex(Math.atan2(v.y, v.x)),
      mountDir = (mount.arcA + heading) % HEADINGS,
      off = Math.abs(dir - mountDir);
    return Math.min(off, HEADINGS - off);
  };
  /** 00453490, guns and beams: the turret must face where the target will be when the shot gets there (its position plus its velocity times the flight
   * time); a fixed gun (arc under 1) at a big hull (body type >= 4) fires when its line of fire crosses the hull (00469ad0). Rockets are not checked. */
  const canFace = (heading: number, mount: WeaponMount, from: Vec2, target: SimShip): boolean => {
    const t = target.ship,
      d = dist(from, t.pos),
      flight = mount.speed > 0 ? d / (mount.speed * scale) : 0,
      aim = { x: t.pos.x + Math.cos(t.facing) * t.speed * flight, y: t.pos.y + Math.sin(t.facing) * t.speed * flight },
      v = delta(from, aim);
    if (mount.arcB < 1 && typeOf(target) >= 4) {
      // the turret's heading as an angle (headingIndex: 0 faces +y, a quarter turn = 16 through +x)
      const h = (mount.arcA + heading) % HEADINGS,
        a = Math.PI / 2 - ((h - 0.5) * 2 * Math.PI) / HEADINGS,
        ux = Math.cos(a),
        uy = Math.sin(a),
        along = v.x * ux + v.y * uy;
      return along > 0 && Math.abs(v.x * uy - v.y * ux) <= target.radius;
    }
    return turnTo(heading, mount, v) <= mount.arcB;
  };

  /** 00453490 / 0047ea20 / 0047dc50: each gun launches its own group of independent bolts. */
  const launchBolts = (mount: WeaponMount, shot: Omit<Flight, "id" | "damage" | "trail">): void => {
    const components = boltCount(mount);
    const [start, step, period] = mount.boltOffset ?? [0, 0, 1];
    const { dir, pos, sim } = shot;
    for (let gun = 0; gun < mount.count; gun++) {
      const across = (gun - Math.floor(mount.count / 2)) * (2 * (mount.halfX ?? 0) + 5) * scale;
      for (let i = components - 1; i >= 0; i--) {
        const forward = (start + (i % period) * step) * scale;
        flights.push({
          ...shot,
          id: nextProjectile++,
          damage: mount.damage / components,
          trail: [],
          silentStage: gun !== 0 || i !== components - 1,
          pos: wrapPos({
            x: pos.x + dir.x * forward - dir.y * across,
            y: pos.y + dir.y * forward + dir.x * across,
          }),
        });
        tallyOf(sim).shots.bolt.fired++;
      }
    }
  };

  /** Point defence (NOT NATIVE, see nearRocket): a ready laser fires at the nearest enemy rocket it can face before it fires at ships, a ready gun
   * (impulse: blasters, plasma) only when it has no ship to shoot (out of range or the turret cannot face it). A laser hits
   * it (00471f50: the weapon's sound, a beam to the rocket's next position, the impact lands next tick); a gun fires a straight bolt led onto the rocket's
   * path, which destroys the rockets it flies through (boltMeetsRockets). The rocket is claimed so no other gun takes it; a missed bolt frees it.
   * Returns whether the mount fired. */
  const defend = (s: SimShip, mount: WeaponMount, i: number, from: Vec2, heading: number): boolean => {
    const kind = kindOf(mount);
    if (kind === "rocket") {
      return false;
    }
    const rocket = nearRocket(s, mount, from, heading);
    if (!rocket) {
      return false;
    }
    rocket.claimed = kind;
    unclaimed[rocket.sim.ship.side]--;
    s.reloads[i] = Math.max(1, Math.round(mount.reload / NATIVE_FRAMES_PER_TICK));
    sound(mount, from);
    const t = tallyOf(s);
    if (kind === "beam") {
      const v = delta(from, nextPosOf(rocket)),
        to = { x: from.x + v.x, y: from.y + v.y };
      beams.push(beamOf(s, mount, from, to, 5));
      t.shots.beam.fired++;
      t.shots.beam.hit++;
      rocketImpacts.push(to);
      return true;
    }
    // lead the rocket: where it will be when the bolt gets there (its velocity this tick held)
    const speed = mount.speed * scale * NATIVE_FRAMES_PER_TICK,
      next = nextPosOf(rocket),
      rv = delta(rocket.pos, next);
    let aim = rocket.pos;
    for (let k = 0; k < 3; k++) {
      const ticks = speed > 0 ? Math.hypot(delta(from, aim).x, delta(from, aim).y) / speed : 0;
      aim = { x: rocket.pos.x + rv.x * ticks, y: rocket.pos.y + rv.y * ticks };
    }
    const v = delta(from, aim),
      d = Math.hypot(v.x, v.y) || 1;
    launchBolts(mount, {
      sim: s,
      target: null,
      rocket,
      kind: "bolt",
      pos: from,
      speed,
      weapon: mount.weaponName ? { name: mount.weaponName, forClass: mount.weaponClass ?? 1 } : undefined,
      born: tick,
      mount,
      dir: { x: v.x / d, y: v.y / d },
      left: d * (1 + BOLT_OVERSHOOT) + 10 * scale,
    });
    return true;
  };
  /** 004720f0, missile branch: the rocket is destroyed whatever the damage (missile +0 = 1) and a shot-size explosion (kind 1) shows, silent (sample -1). */
  const landRocketImpacts = (): void => {
    if (!rocketImpacts.length) {
      return;
    }
    // All beam claims land together before this tick's firing phase.
    let count = 0;
    for (const f of flights) {
      if (f.claimed !== "beam") {
        flights[count++] = f;
      }
    }
    flights.length = count;
    for (const at of rocketImpacts) {
      effects.push({ id: nextEffect++, kind: 1, pos: { ...at }, age: 1, half: 5 });
    }
    rocketImpacts.length = 0;
  };

  // Recheck fleet radar after movement, including for cached and ordered targets.
  const maxScannerRange = ships.reduce((max, s) => Math.max(max, s.ship.scannerRange ?? 0), 0);
  const detected = (s: SimShip, target: SimShip): boolean => {
    if ((target.typeNo ?? FIRST_LARGE_TYPE) >= FIRST_LARGE_TYPE) {
      return true;
    }
    const pos = target.ship.pos;
    return grids[s.ship.side].anyWithin(pos, maxScannerRange, (i) => {
      const range = ships[i].ship.scannerRange ?? 0;
      return range > 0 && onFieldNo(i) && dist(posOf(i), pos) <= range;
    });
  };

  const fire = (s: SimShip, guns: Weapons, target: SimShip | null): void => {
    const now = target;
    let contact: boolean | undefined;
    const fleeing = s.order?.kind === "retreat"; // 00457d40 states 8 / 9 return before the weapons
    scanned = false;
    let heading: number | undefined;
    const targetDistance = now ? dist(s.ship.pos, now.ship.pos) - s.radius : Infinity;
    s.combat.mounts.forEach((mount, i) => {
      s.reloads[i] -= 1;
      if (s.reloads[i] > 0 || fleeing) {
        return;
      }
      const kind = kindOf(mount);
      if (kind === "rocket" && (guns.rockets[i] <= 0 || !missileAllowed(s))) {
        return;
      }
      // The shooter's hull edge determines range. Only aiming needs the muzzle.
      const inRange = now && targetDistance <= mount.range * scale && (contact ??= detected(s, now));
      if (kind !== "rocket") {
        indexFlights();
      }
      const canDefend = kind !== "rocket" && unclaimed[enemySide(s)] > 0;
      if (!inRange && !canDefend) {
        return;
      }
      heading ??= headingIndex(s.ship.facing);
      const from = muzzleOf(s, guns.muzzles[i]?.[heading]);
      // Lasers take rockets before ships. Guns defend only without a ship shot.
      if (canDefend && kind === "beam" && defend(s, mount, i, from, heading)) {
        return;
      }
      if (!now || !inRange || (kind !== "rocket" && !canFace(heading, mount, from, now))) {
        if (canDefend && kind === "bolt") {
          defend(s, mount, i, from, heading);
        }
        return;
      }
      s.reloads[i] = Math.max(1, Math.round(mount.reload / NATIVE_FRAMES_PER_TICK));
      if (s.ship.side === "enemy") {
        recentFire.set(s, { victim: now.ship.id, until: tick + Math.max(RETARGET_EVERY_TICKS, s.reloads[i]) });
      }
      if (kind === "rocket" && s.ship.missiles === "allow-one") {
        s.ship.missiles = "forbid";
      }
      // 00453490 spends one round. Only large hulls refill an empty launcher (00457d40).
      if (kind === "rocket" && --guns.rockets[i] === 0 && typeOf(s) >= FIRST_LARGE_TYPE) {
        guns.rockets[i] = mount.count;
        s.reloads[i] *= 15;
      }
      const damage = kind === "rocket" ? mount.damage : mount.damage * mount.count;
      if (kind !== "bolt") {
        tallyOf(s).shots[kind].fired++;
      }
      // 00453490: the shot leaves the turret's place on the hull at the ship's heading (muzzle.ts), and is aimed at the target's centre
      const weapon = mount.weaponName ? { name: mount.weaponName, forClass: mount.weaponClass ?? 1 } : undefined;
      sound(mount, from); // 00471f50 / 00465090: the weapon's sound at each shot
      if (kind === "beam") {
        // 00471f50: a beam shows 5 frames, 10 at a big hull (body type 4 and up)
        const life = typeOf(now) < 4 ? 5 : 10;
        // 00453490 -> 00471d90: the beam ends at the target's centre less a fifth of its half width toward the muzzle
        // `to` and the hit point are kept next to the muzzle and the target (not wrapped), so the beam is drawn the short way round
        const v = delta(from, now.ship.pos),
          d = Math.hypot(v.x, v.y),
          back = d > 1e-9 ? Math.min(d, (widthOf(typeOf(now)) / 2) * 0.2 * scale) / d : 0;
        beams.push(beamOf(s, mount, from, { x: from.x + v.x * (1 - back), y: from.y + v.y * (1 - back) }, life));
        // the beam's way in on the target's hull, toward the muzzle (the flash or explosion shows there)
        const k = d > 1e-9 ? Math.min(1, now.radius / d) : 0;
        hit(s, "beam", now, damage, {
          x: now.ship.pos.x - v.x * k,
          y: now.ship.pos.y - v.y * k,
        });
      } else {
        const v = delta(from, now.ship.pos),
          d = Math.hypot(v.x, v.y);
        const big = typeOf(now) >= 4,
          range = mount.range * scale,
          range2 = mount.range2 * scale;
        // 00453490: a MIRV aimed at a ship closer than its range (measured as the fire check measures it, NOT NATIVE) splits short of it, at half the way (3/4 at a big hull); the rest goes to the warheads
        const split = kind === "rocket" && (mount.warheads ?? 1) > 1 && range2 > 0 && d - s.radius <= range ? d * (big ? 0.75 : 0.5) : range;
        // 00453490 -> 0047dc50: a bolt with a second stage (Range2, not homing) ends its first one at the target's distance (a volley of several, /1.3;
        // at a big hull 3/4 of that), then plays Sound1 and carries Damage2
        let stage1: number | undefined;
        if (kind === "bolt" && !mount.multiply && range2 > 0 && mount.damage2 > 0) {
          const flight1 = d / (boltCount(mount) > 1 ? 1.3 : 1);
          stage1 = flight1 < range ? flight1 * (big ? 0.75 : 1) : range;
        }
        const shot = {
          sim: s,
          target: now,
          kind,
          pos: from,
          speed: mount.speed * scale * NATIVE_FRAMES_PER_TICK,
          weapon,
          born: tick,
          mount,
          dir: direction(v, { x: 1, y: 0 }),
        };
        if (kind === "bolt") {
          // 00453490 leads a moving ship by the bolt's flight time.
          const lead = shot.speed > 0 ? (d / shot.speed) * now.ship.speed : 0;
          const aim = { x: v.x + Math.cos(now.ship.facing) * lead, y: v.y + Math.sin(now.ship.facing) * lead };
          launchBolts(mount, {
            ...shot,
            dir: direction(aim, shot.dir),
            homing: mount.homing || boltsHome,
            stage1,
            left: range + (mount.multiply ? 0 : range2),
          });
        } else {
          flights.push({
            ...shot,
            id: nextProjectile++,
            damage,
            trail: [],
            homing: mount.homing,
            rangeLeft: split,
            range2Left: range2 + (range - split),
          });
        }
      }
    });
  };

  const overlaps: number[] = [];
  /** 0047f9f0: a bolt runs into the other side's rockets: every rocket whose 5-unit box meets the bolt's box (HalfX / HalfY) is destroyed (a silent
   * shot-size explosion) and takes 1 off the bolt's damage; the bolt is spent below 1. Returns whether the bolt is spent.
   * (0047fb10 also has a branch taking the bolt's damage off a rocket's hit points, but its finder 0047f800 never returns a rocket: dead code.) */
  const boltMeetsRockets = (f: Flight): boolean => {
    const hx = (5 + (f.mount?.halfX ?? 0)) * scale,
      hy = (5 + (f.mount?.halfY ?? 0)) * scale;
    overlaps.length = 0;
    indexFlights();
    rockets[enemySide(f.sim)].some(f.pos, Math.max(hx, hy), (i) => {
      const r = flights[i];
      if (!r.dead && r.claimed !== "beam") {
        const v = delta(f.pos, r.pos);
        if (Math.abs(v.x) < hx && Math.abs(v.y) < hy) {
          overlaps.push(i);
        }
      }
      return false;
    });
    // Across cell boundaries, spend the bolt's damage in original launch order.
    if (overlaps.length > 1) {
      overlaps.sort((a, b) => a - b);
    }
    for (const i of overlaps) {
      const r = flights[i];
      r.dead = true;
      effects.push({ id: nextEffect++, kind: 1, pos: { ...r.pos }, age: 1, half: 5 });
      f.damage -= 1;
      if (f.damage < 1) {
        return true;
      }
    }
    return false;
  };

  /** A bolt's flight this tick; returns whether it flies on. */
  const advanceBolt = (f: Flight): boolean => {
    if (f.rocket) {
      if (boltMeetsRockets(f)) {
        return false;
      }
      f.pos = wrapPos({ x: f.pos.x + f.dir.x * f.speed, y: f.pos.y + f.dir.y * f.speed });
      f.left = (f.left ?? 0) - f.speed;
      if (f.left > 0 && !boltMeetsRockets(f)) {
        return true;
      }
      if (!f.rocket.dead) {
        f.rocket.claimed = undefined; // missed: another gun may take it
      }
      return false;
    }
    if (boltMeetsRockets(f)) {
      return false;
    }
    if (f.stage1 !== undefined && f.mount) {
      f.stage1 -= f.speed;
      if (f.stage1 < scale) {
        f.stage1 = undefined;
        if (!f.silentStage) {
          sound1(f.mount, f.pos);
        }
        f.damage = f.mount.damage2 / boltCount(f.mount);
        if (f.mount.scatter) {
          f.homing = false;
          f.dir = scatterDirection(f.dir, rng);
        }
      }
    }
    const target = guidanceTarget(f);
    f.left = (f.left ?? 0) - f.speed;
    return (target ? homeIn(f, target) : flyStraight(f)) && f.left > 0;
  };

  /** The first point of the way a -> b (offsets from the target's centre) on its drawn hull, or null. */
  const hullAt = (target: SimShip, a: Vec2, b: Vec2): Vec2 | null =>
    hullOnWay(target.ship.bodyId, target.ship.facing, target.radius, a, b);
  const bounds = ships.map((s) => hullBound(s.ship.bodyId, s.radius));
  const largest = bounds.reduce((max, r) => Math.max(max, r), 0);

  // 0047f5a0: a lethal MultiplyHoming hit creates two bolts. Prefer separate enemies.
  const children: Flight[] = [];
  const multiplyBolt = (f: Flight, at: Vec2, health: number): void => {
    const reach = (f.mount?.range2 ?? 0) * scale;
    const targets = ships.filter((s) => s.ship.side !== f.sim.ship.side && onField(s) && dist(at, s.ship.pos) <= reach);
    targets.sort((a, b) => dist(at, a.ship.pos) - dist(at, b.ship.pos));
    if (!targets.length) {
      return;
    }
    const damage = Math.trunc((health + f.damage) / 2);
    for (const target of [targets[0], targets[1] ?? targets[0]]) {
      children.push({
        ...f,
        id: nextProjectile++,
        pos: wrapPos(at),
        dir: direction(delta(at, target.ship.pos), f.dir),
        target,
        damage,
        left: reach,
        born: tick,
        trail: [],
      });
      tallyOf(f.sim).shots.bolt.fired++;
    }
  };

  const impact = (f: Flight, target: SimShip, at: Vec2): void => {
    const health = target.pool + target.ship.shield;
    hit(f.sim, f.kind, target, f.damage, at);
    if (f.mount?.multiply && !alive(target) && health <= f.damage) {
      multiplyBolt(f, at, health);
    }
  };

  /** Grid order differs from flight order. Resolve only the first hull crossed this tick. */
  const hitsShip = (f: Flight, move: Vec2): boolean => {
    let first = -1;
    let at: Vec2 = f.pos;
    let reach = Math.hypot(move.x, move.y);
    opponentsOf(f.sim).along(f.pos, move, largest, (i) => {
      const enemy = ships[i];
      const pos = enemy.ship.pos;
      const v = delta(f.pos, pos);
      if (!onField(enemy) || Math.hypot(v.x, v.y) > reach + bounds[i]) {
        return;
      }
      const on = hullAt(enemy, { x: -v.x, y: -v.y }, { x: move.x - v.x, y: move.y - v.y });
      if (on) {
        const distance = Math.hypot(v.x + on.x, v.y + on.y);
        if (first < 0 || distance < reach || (distance === reach && i < first)) {
          first = i;
          reach = distance;
          at = { x: pos.x + on.x, y: pos.y + on.y };
        }
      }
    });
    if (first < 0) {
      return false;
    }
    impact(f, ships[first], at);
    return true;
  };

  const flyStraight = (f: Flight): boolean => {
    const move = { x: f.dir.x * f.speed, y: f.dir.y * f.speed };
    if (hitsShip(f, move)) {
      return false;
    }
    moveFlight(f, move);
    return true;
  };

  const homeIn = (f: Flight, target: SimShip): boolean => {
    const v = delta(f.pos, target.ship.pos);
    const d = Math.hypot(v.x, v.y);
    f.dir = direction(v, f.dir);
    if (d > f.speed) {
      return flyStraight(f);
    }
    if (!hitsShip(f, v)) {
      impact(f, target, { ...target.ship.pos });
    }
    return false;
  };

  const moveFlight = (f: Flight, v: Vec2): void => {
    if (f.kind === "rocket") {
      f.trail.unshift(f.pos);
      f.trail.length = Math.min(f.trail.length, TRAIL_TICKS);
    }
    const next = { x: f.pos.x + v.x, y: f.pos.y + v.y },
      wrapped = wrapPos(next),
      sx = wrapped.x - next.x,
      sy = wrapped.y - next.y;
    f.pos = wrapped;
    if (sx || sy) {
      // the smoke moves across the edge with the rocket, so the trail stays one piece
      f.trail = f.trail.map((p) => ({ x: p.x + sx, y: p.y + sy }));
    }
  };

  /** Warheads coast before spending their range. All stages can strike intervening hulls. */
  const advanceRocket = (f: Flight, spawned: Flight[]): boolean => {
    f.target = rocketTarget(f);
    const { dir, vel } = rocketStep(f, f.target);
    // A laser has already hit. Show the last trail segment until landRocketImpacts
    // removes the rocket next frame, without allowing a ship hit or MIRV split.
    if (f.claimed === "beam") {
      moveFlight(f, vel);
      return true;
    }
    if (hitsShip(f, vel)) {
      return false;
    }
    f.dir = dir;
    f.vel = vel;
    moveFlight(f, vel);
    if (f.coast) {
      f.coast--;
      return true;
    }
    if (f.rangeLeft === undefined) {
      return true;
    }
    f.rangeLeft -= Math.hypot(vel.x, vel.y);
    if (f.rangeLeft >= 1 * scale) {
      return true;
    }
    sound1(f.mount, f.pos);
    if (!f.warhead && f.mount && (f.mount.warheads ?? 1) > 1) {
      split(f, f.mount, spawned);
    }
    return false;
  };

  /** 00465170 / 004647e0: a MIRV's warheads. Each gets Damage2, a third of the speed, the MIRV's Range2 (plus what its first stage was cut short by) as
   * range, a random heading of 64 it drifts along at a quarter of its speed for rand % (100 / speed) + 2 frames, and as target the enemy ship within that
   * range of the split nearest to where its drift ends, a different one for each warhead while there are any (00469be0), else one already taken. */
  const split = (f: Flight, mount: WeaponMount, spawned: Flight[]): void => {
    const reach = f.range2Left ?? mount.range2 * scale,
      foes = ships.filter((t) => t.ship.side !== f.sim.ship.side && onField(t) && dist(t.ship.pos, f.pos) <= reach),
      taken: SimShip[] = [],
      speed = f.speed / 3,
      nativeSpeed = mount.speed / 3;
    const nearest = (list: SimShip[], p: Vec2): SimShip | null => {
      let best: SimShip | null = null,
        bd = Infinity;
      for (const t of list) {
        const d = dist(t.ship.pos, p);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      return best;
    };
    for (let k = 0; k < (mount.warheads ?? 1); k++) {
      const a = ((rng() % HEADINGS) * 2 * Math.PI) / HEADINGS,
        vel = { x: Math.cos(a) * speed * 0.25, y: Math.sin(a) * speed * 0.25 },
        coast = Math.ceil(((rng() % Math.max(1, Math.trunc(100 / nativeSpeed))) + 2) / NATIVE_FRAMES_PER_TICK),
        end = { x: f.pos.x + vel.x * coast, y: f.pos.y + vel.y * coast };
      let target = nearest(foes, end);
      if (target) {
        foes.splice(foes.indexOf(target), 1);
        taken.push(target);
      } else {
        target = nearest(taken, end);
      }
      tallyOf(f.sim).shots.rocket.fired++;
      spawned.push({
        id: nextProjectile++,
        sim: f.sim,
        target,
        kind: "rocket",
        damage: mount.damage2,
        pos: { ...f.pos },
        speed,
        weapon: f.weapon,
        born: tick,
        trail: [],
        mount,
        rangeLeft: reach,
        warhead: true,
        homing: mount.homing,
        dir: { x: Math.cos(a), y: Math.sin(a) },
        coast,
        vel,
      });
    }
  };

  // Keep indices stable until every bolt has checked the rocket grid. Compact
  // survivors in launch order, then append new bolts and warheads for next tick.
  const survives: boolean[] = [];
  const spawned: Flight[] = [];
  const advanceFlights = (): void => {
    for (let i = 0; i < flights.length; i++) {
      const f = flights[i];
      if (f.kind !== "rocket") {
        survives[i] = advanceBolt(f);
      }
    }
    let count = 0;
    for (let i = 0; i < flights.length; i++) {
      const f = flights[i];
      if (f.kind === "rocket" ? !f.dead && advanceRocket(f, spawned) : survives[i]) {
        flights[count++] = f;
      }
    }
    flights.length = count;
    for (const child of children) {
      flights.push(child);
    }
    for (const warhead of spawned) {
      flights.push(warhead);
    }
    children.length = spawned.length = 0;
  };

  /** 00457d40: the ship's countdown (+0x50) drops by one a frame; once it was below 1 it restarts at the design's interval (+0x50) and the shield gains
   * the design's reload value (+0x54), up to its full strength (+0x4c). So the shield returns +0x54 points every interval + 1 frames. */
  const rechargeShield = (s: SimShip): void => {
    for (let f = 0; f < NATIVE_FRAMES_PER_TICK; f++) {
      if (s.shieldClock-- < 1) {
        s.shieldClock = s.combat.shieldInterval;
        s.ship.shield = Math.min(s.ship.maxShield, s.ship.shield + (s.combat.shieldReload || 0));
      }
    }
  };

  const step = (): void => {
    tick++;
    sounds.push(...nextSounds);
    nextSounds = [];
    rockets = rocketGrids();
    indexed = 0;
    unclaimed.player = unclaimed.enemy = 0;
    landRocketImpacts(); // 004720f0 runs before the ships (0045d230) in the native frame
    // a beam shows its life out (NATIVE_FRAMES_PER_TICK frames a tick), effects run their frames
    beams = beams.filter((b) => {
      b.left -= NATIVE_FRAMES_PER_TICK;
      b.age = (b.age ?? 0) + NATIVE_FRAMES_PER_TICK;
      return b.left > 0;
    });
    effects = effects.filter((e) => {
      e.age += NATIVE_FRAMES_PER_TICK;
      // Coast along the last heading, easing to rest over the first 0.4 seconds.
      const wreck = wrecks.get(e.id);
      if (wreck) {
        const remaining = 1 - (e.age - 1 - NATIVE_FRAMES_PER_TICK) / (0.4 * NATIVE_FPS);
        if (remaining > 0) {
          const { ship, speed } = wreck;
          ship.pos = wrapPos({
            x: ship.pos.x + Math.cos(ship.facing) * speed * remaining,
            y: ship.pos.y + Math.sin(ship.facing) * speed * remaining,
          });
          e.pos = ship.pos;
        } else {
          wrecks.delete(e.id);
        }
      }
      return e.age < EFFECT_FRAMES[e.kind];
    });
    if (tick === 1) {
      ships.forEach(place);
    }
    carrierThreats.clear();
    for (const s of ships) {
      autoLaunch(s);
    }
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (onField(s)) {
        tallyOf(s).fielded = true;
        fire(s, weapons[i], act(s, weapons[i]));
      }
    }
    advanceFlights();
    for (const s of ships) {
      if (alive(s)) {
        rechargeShield(s);
      }
    }
  };
  const projectiles = (): BattleProjectile[] => {
    const out = new Array<BattleProjectile>(beams.length + flights.length);
    let i = 0;
    for (const b of beams) {
      out[i++] = { ...b };
    }
    for (const f of flights) {
      const dir = f.vel ?? f.dir;
      const facing = Math.atan2(dir.y, dir.x);
      const shot: BattleProjectile = {
        id: f.id,
        side: f.sim.ship.side,
        kind: f.kind,
        pos: { ...f.pos },
        facing,
        to: null,
        weapon: f.weapon,
        age: (tick - f.born) * NATIVE_FRAMES_PER_TICK,
      };
      if (f.kind === "rocket") {
        shot.trail = f.trail.map((p) => ({ ...p }));
      }
      out[i++] = shot;
    }
    return out;
  };
  const effectsView = (): BattleEffect[] => effects.map((e) => ({ ...e, pos: { ...e.pos } }));
  const sideAlive = (side: "player" | "enemy"): number => {
    let count = 0;
    for (const s of ships) {
      if (s.ship.side === side && present(s)) {
        count++;
      }
    }
    return count;
  };
  const tallies = (): Map<ShipId, ShipTally> =>
    new Map(
      [...tally].map(([id, t]) => [
        id,
        {
          ...t,
          shots: { beam: { ...t.shots.beam }, bolt: { ...t.shots.bolt }, rocket: { ...t.shots.rocket } },
          dealt: { ...t.dealt },
          taken: { ...t.taken },
        },
      ]),
    );
  const takeSounds = (): BattleSound[] => {
    const out = sounds;
    sounds = [];
    return out;
  };
  return { step, projectiles, effects: effectsView, sideAlive, sinceDamage: () => tick - lastDamage, checkHoming, launch, retreat, tallies, takeSounds };
};
