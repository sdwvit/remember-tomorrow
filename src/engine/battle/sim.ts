// One frame step of the tactical battle (native frame loop 0045ac70: ship AI 004575d0, weapons 0047fb10, projectiles 00465cc0, impacts 004720f0, removal 0045d230).
// A simplified, data-driven port: the native numbers of the design (ranges, reload, damage, shield) drive the fight, the geometry is scaled to our smaller arena.
// The arena shows the battle's whole native field (fieldScaleOf, 0045d970), so ranges, ship sizes and projectile speeds keep their native proportions.
// APPROXIMATION: ship speed and projectile flight are tuned, not read from the native code; the field wraps at its edges as the native one (00469680, ship.ts wrapPos / delta).
import type { BattleRng } from "./ship";
import { ARENA, delta, topSpeedOf, wrapDist, wrapPos } from "./ship";
import { createFieldGrid } from "./field";
import type { DesignCombat } from "./combat";
import type { BattleDamage, BattleEffect, BattleOrderKind, BattleProjectile, BattleShip, BattleShotStats, BattleSound, ShipId, Vec2 } from "./types";
import { hullOnWay } from "./hullMask";
import { WEAPON_IMPULSE, WEAPON_LASER, WEAPON_ROCKET } from "../ai/equip";
import type { WeaponMount } from "./combat";
import { HEADINGS, headingIndex, muzzleOffset } from "./muzzle";

/** One sim tick = this many native frames: one, so the screen (which steps the sim from requestAnimationFrame) moves ships every native frame. */
export const NATIVE_FRAMES_PER_TICK = 1;
/** Native frames a real second at speed 1. */
export const NATIVE_FPS = 40;
/** The tuned numbers below (speeds, periods in ticks) were set for a tick of 4 native frames: this share of them makes one tick. */
export const TUNED_TICK_SHARE = NATIVE_FRAMES_PER_TICK / 4;
/** Ship speed: at least MIN_SPEED world units per 4 native frames, else the design's top speed times SPEED_SCALE. A design with no speed (no engines:
 * combat satellites and orbital platforms, 0045bcc0 +0x2c = design +0x44 / 10 = 0) stays where it was placed. */
export const MIN_SPEED = 0.4;
export const SPEED_SCALE = 0.1;
/** A design's top speed in world units per tick (before a "match speed" cap). */
export const shipSpeedOf = (combat: DesignCombat): number =>
  topSpeedOf(combat) > 0 ? Math.max(MIN_SPEED, topSpeedOf(combat) * SPEED_SCALE) * TUNED_TICK_SHARE : 0;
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
/** Body types below this (fighter, interceptor, heavy fighter; smaller than the assault shuttle) do not hold still in a fight: they circle their target (NOT NATIVE). */
const AGILE_BELOW_TYPE = 3;
/** A circling ship weaves between this fraction of its holding distance and all of it, once every WEAVE_TICKS. */
const WEAVE_MIN = 0.6;
const WEAVE_TICKS = Math.round(60 / TUNED_TICK_SHARE);
/** A bolt flies on this far past the point it was aimed at before it is gone (a miss), in target radii plus a share of the shot's length (NOT NATIVE: native shots home).
 * While no big ship (body type >= AGILE_BELOW_TYPE) with guns is left on the field (checked once a real second), bolts home instead: circling small craft would otherwise never hit each other. */
const BOLT_OVERSHOOT = 0.25;

export type ShipOrder =
  | { kind: "move"; to: Vec2 }
  | { kind: "attack"; target: ShipId }
  | { kind: "escort"; target: ShipId }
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
  /** A bolt flies straight (unit direction) at where the target was when it fired, so a moving target can dodge it; absent = it homes (a rocket). */
  dir?: Vec2;
  /** The distance a straight bolt still flies before it is a miss. */
  left?: number;
  /** A rocket a gun has fired at (native missile +1, 00457d40): no other gun takes it. */
  claimed?: boolean;
  /** A point-defence bolt: the rocket it was fired at (target is null); it flies straight and destroys the rockets it meets. */
  rocket?: Flight;
  /** The weapon that fired it (sound1, warheads, damage2, half size). */
  mount?: WeaponMount;
  /** A rocket's flight left in world units (missile +0x14, spent by its speed each frame): at the end it plays Sound1 and a MIRV splits (00465450). */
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
    if (r.typeNo < 4) {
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
const facingTo = (from: Vec2, to: Vec2): number => {
  const v = delta(from, to);
  return Math.atan2(v.y, v.x);
};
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
const isMissile = (m: Pick<WeaponMount, "damage" | "speed" | "weaponKind">): boolean => kindOf(m) === "rocket";

/** 004720f0: shield takes the damage first; what the shield cannot absorb comes off the hit points in full (the ship record's factor +0x58 is 1.0, 0045bcc0;
 * the design's pass share goes to +0x54, which impacts do not read). Returns whether the ship still had shield when hit. */
const applyDamage = (target: SimShip, damage: number): boolean => {
  const ship = target.ship;
  const shielded = ship.shield > 0;
  ship.shield -= damage;
  if (ship.shield < 0) {
    target.pool += ship.shield; // shield is negative here
    ship.shield = 0;
  }
  ship.hp = Math.max(0, target.pool);
  if (target.pool < 1) {
    ship.hp = 0;
    ship.action = "destroyed";
    ship.speed = 0;
    ship.targetId = null;
  }
  return shielded;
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
    boltsHome = !ships.some((s) => onField(s) && (s.typeNo ?? 0) >= AGILE_BELOW_TYPE && s.combat.mounts.length > 0);
  };
  checkHoming();
  let nextProjectile = 1;
  let flights: Flight[] = [];
  let beams: Beam[] = [];
  let effects: BattleEffect[] = [];
  let nextEffect = 1;
  let sounds: BattleSound[] = [];
  /** Explosion sounds made this tick: 0047a330 plays an explosion's sample on the frame after it is made. */
  let nextSounds: BattleSound[] = [];
  /** Laser impacts on rockets (004720f0 missile branch), made by 00471f50 with a 1-frame delay: applied at the start of the next tick, before anything moves. */
  let rocketImpacts: { rocket: Flight; at: Vec2 }[] = [];
  const typeOf = (s: SimShip): number => s.typeNo ?? 0;
  const tally = new Map(ships.map((s) => [s.ship.id, newTally()]));
  const tallyOf = (s: SimShip): ShipTally => tally.get(s.ship.id)!;
  /** A hit: a shield flash on a shielded ship (0047a2f0), else a small explosion (kind 0 rocket, 1 shot or beam, 0047a2b0); a kill adds the ship's explosion (0047a4e0). */
  const hit = (shooter: SimShip, kind: BattleProjectile["kind"], target: SimShip, damage: number, at: Vec2): void => {
    const rocket = kind === "rocket";
    const shieldBefore = Math.max(0, target.ship.shield),
      poolBefore = Math.max(0, target.pool),
      wasAlive = alive(target);
    const shielded = applyDamage(target, damage);
    const toShield = Math.min(shieldBefore, damage),
      toHull = Math.min(poolBefore, Math.max(0, damage - shieldBefore)),
      by = tallyOf(shooter),
      on = tallyOf(target);
    by.shots[kind].hit++;
    by.dealt.shield += toShield;
    by.dealt.hull += toHull;
    on.taken.shield += toShield;
    on.taken.hull += toHull;
    if (wasAlive && !alive(target)) {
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
    if (!alive(target)) {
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

  // The ships on the field of each side by where they are (field.ts): placed again at the start of each step (orders and launches between steps move ships)
  // and whenever the step moves, launches or docks one.
  const numberOf = new Map(ships.map((s, i) => [s, i]));
  const posOf = (i: number): Vec2 => ships[i].ship.pos;
  const grids = { player: createFieldGrid(ships.length, posOf), enemy: createFieldGrid(ships.length, posOf) };
  const place = (s: SimShip): void => grids[s.ship.side].place(numberOf.get(s)!, onField(s) ? s.ship.pos : null);
  const placeAll = (): void => {
    grids.player.clear();
    grids.enemy.clear();
    ships.forEach(place);
  };
  const onFieldNo = (i: number): boolean => onField(ships[i]);
  const opponentsOf = (s: SimShip) => grids[s.ship.side === "player" ? "enemy" : "player"];
  /** The opponent on the field nearest to `s` (ties: the first in the ship list). */
  const nearestOpponent = (s: SimShip): SimShip | null => {
    const i = opponentsOf(s).nearest(s.ship.pos, onFieldNo);
    return i === null ? null : ships[i];
  };
  const longestRange = (s: SimShip): number => Math.max(0, ...s.combat.mounts.map((m) => m.range)) * scale;
  const shortestRange = (s: SimShip): number =>
    s.combat.mounts.length ? Math.min(...s.combat.mounts.map((m) => m.range)) * scale : 0;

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
    const ownTop = shipSpeedOf(s.combat);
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
  const moveToward = (s: SimShip, to: Vec2, stopAt: number): void => {
    const d = dist(s.ship.pos, to);
    if (d <= stopAt + ARRIVE_EPS) {
      // within rounding of the stop distance: arrived (a step of d - stopAt there is ~1e-15, never quite 0, and the ship would hang)
      s.ship.speed = 0;
      return;
    }
    const maxSpeed = maxSpeedOf(s);
    const step = Math.min(maxSpeed, d - stopAt);
    advance(s, turnOf(s, delta(s.ship.pos, to), step), step, true);
    s.ship.speed = step;
    place(s);
  };

  /** A holding ship turns on the spot towards `to`, as fast as it turns at its top speed on its tightest turn; a ship that cannot move does not turn. */
  const turnInPlace = (s: SimShip, to: Vec2): void => {
    const most = maxSpeedOf(s) / turnRadius;
    let diff = Math.atan2(to.y - s.ship.pos.y, to.x - s.ship.pos.x) - s.ship.facing;
    diff -= 2 * Math.PI * Math.round(diff / (2 * Math.PI));
    s.ship.facing += Math.max(-most, Math.min(most, diff));
  };

  const orderKind = (s: SimShip): BattleOrderKind => s.order?.kind ?? "none";

  /** Carries out the standing order; returns the target to fire at (null = none). */
  const act = (s: SimShip): SimShip | null => {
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
    const target = chooseTarget(s);
    s.ship.targetId = target?.ship.id ?? null;
    s.ship.speed = 0;
    s.ship.order = orderKind(s);
    s.ship.destination = null;
    s.ship.attackId = s.order?.kind === "attack" ? s.order.target : null; // chooseTarget has dropped a dead target's order
    if (order?.kind === "move") {
      moveToward(s, order.to, 2);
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
      escort(s, order.target);
    } else if (order?.kind === "hold") {
      if (target) {
        turnInPlace(s, target.ship.pos);
      }
      s.ship.action = target ? "attacking" : "idle";
    } else if (order?.kind === "wait" || s.ship.autonomy === "on-command") {
      s.ship.action = "idle";
    } else if (target && longestRange(s) > 0) {
      const hold = s.radius + shortestRange(s) * HOLD_FRACTION;
      if (s.typeNo !== undefined && s.typeNo < AGILE_BELOW_TYPE) {
        circle(s, target, hold);
      } else {
        moveToward(s, target.ship.pos, hold);
      }
      s.ship.action = "attacking";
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

  const escort = (s: SimShip, charge: ShipId): void => {
    const ward = byId.get(charge);
    if (!ward || !present(ward)) {
      nextOrder(s);
      s.ship.action = "idle";
      return;
    }
    moveToward(s, ward.ship.pos, (s.radius + ward.radius) * ESCORT_RADII);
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

  /** A docked fighter of an independent carrier launches when an enemy closes in; fighters of a destroyed carrier launch at once. */
  const autoLaunch = (s: SimShip): void => {
    if (!s.ship.docked || !present(s)) {
      return;
    }
    const carrier = s.ship.carrierId === null ? undefined : byId.get(s.ship.carrierId);
    const threatened =
      carrier && alive(carrier) && opponentsOf(s).anyWithin(carrier.ship.pos, AUTO_LAUNCH_RANGE, onFieldNo);
    if (!carrier || !alive(carrier) || (threatened && s.ship.autonomy !== "on-command")) {
      launch(s);
    }
  };

  const missileAllowed = (s: SimShip): boolean => (s.ship.missiles ?? "allow") !== "forbid";

  /** Point defence (NOT NATIVE: the native laser takes only the first rocket aimed at its own ship): the nearest enemy rocket no gun has claimed whose
   * distance from the ship's hull edge is within the mount's range (measured as a gun measures a ship) and that the turret can face, as at a fighter. */
  const nearRocket = (s: SimShip, mount: WeaponMount, muzzle: Vec2): Flight | undefined => {
    const reach = mount.range * scale;
    let best: Flight | undefined,
      bd = Infinity;
    for (const f of flights) {
      if (f.kind !== "rocket" || f.dead || f.claimed || f.sim.ship.side === s.ship.side) {
        continue;
      }
      const d = dist(s.ship.pos, f.pos) - s.radius;
      if (d > reach || d >= bd || turnTo(s, mount, delta(muzzle, nextPosOf(f))) > mount.arcB) {
        continue;
      }
      best = f;
      bd = d;
    }
    return best;
  };
  /** Where a homing rocket is next tick (its velocity added: missile +0xc / +0x10), as advanceFlights moves it. */
  const nextPosOf = (f: Flight): Vec2 => {
    if (f.coast || !f.target) {
      return f.vel ? { x: f.pos.x + f.vel.x, y: f.pos.y + f.vel.y } : { ...f.pos };
    }
    const v = delta(f.pos, f.target.ship.pos),
      d = Math.hypot(v.x, v.y);
    return d > 1e-9 ? { x: f.pos.x + (v.x / d) * f.speed, y: f.pos.y + (v.y / d) * f.speed } : { ...f.pos };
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
  const muzzleOf = (s: SimShip, mount: WeaponMount): Vec2 => {
    const off = muzzleOffset(s.ship.bodyId, mount.hullSlot, s.ship.facing);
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
  const turnTo = (s: SimShip, mount: WeaponMount, v: Vec2): number => {
    const dir = headingIndex(Math.atan2(v.y, v.x)),
      mountDir = (mount.arcA + headingIndex(s.ship.facing)) % HEADINGS,
      off = Math.abs(dir - mountDir);
    return Math.min(off, HEADINGS - off);
  };
  /** 00453490, guns and beams: the turret must face where the target will be when the shot gets there (its position plus its velocity times the flight
   * time); a fixed gun (arc under 1) at a big hull (body type >= 4) fires when its line of fire crosses the hull (00469ad0). Rockets are not checked. */
  const canFace = (s: SimShip, mount: WeaponMount, from: Vec2, target: SimShip): boolean => {
    const t = target.ship,
      d = dist(from, t.pos),
      flight = mount.speed > 0 ? d / (mount.speed * scale) : 0,
      aim = { x: t.pos.x + Math.cos(t.facing) * t.speed * flight, y: t.pos.y + Math.sin(t.facing) * t.speed * flight },
      v = delta(from, aim);
    if (mount.arcB < 1 && typeOf(target) >= 4) {
      // the turret's heading as an angle (headingIndex: 0 faces +y, a quarter turn = 16 through +x)
      const h = (mount.arcA + headingIndex(s.ship.facing)) % HEADINGS,
        a = Math.PI / 2 - ((h - 0.5) * 2 * Math.PI) / HEADINGS,
        ux = Math.cos(a),
        uy = Math.sin(a),
        along = v.x * ux + v.y * uy;
      return along > 0 && Math.abs(v.x * uy - v.y * ux) <= target.radius;
    }
    return turnTo(s, mount, v) <= mount.arcB;
  };

  /** Point defence (NOT NATIVE, see nearRocket): a ready laser fires at the nearest enemy rocket it can face before it fires at ships, a ready gun
   * (impulse: blasters, plasma) only when it has no ship to shoot (out of range or the turret cannot face it). A laser hits
   * it (00471f50: the weapon's sound, a beam to the rocket's next position, the impact lands next tick); a gun fires a straight bolt led onto the rocket's
   * path, which destroys the rockets it flies through (boltMeetsRockets). The rocket is claimed so no other gun takes it; a missed bolt frees it.
   * Returns whether the mount fired. */
  const defend = (s: SimShip, mount: WeaponMount, i: number): boolean => {
    const kind = kindOf(mount);
    if (kind === "rocket") {
      return false;
    }
    const from = muzzleOf(s, mount),
      rocket = nearRocket(s, mount, from);
    if (!rocket) {
      return false;
    }
    rocket.claimed = true;
    s.reloads[i] = Math.max(1, Math.round(mount.reload / NATIVE_FRAMES_PER_TICK));
    sound(mount, from);
    const t = tallyOf(s);
    if (kind === "beam") {
      const v = delta(from, nextPosOf(rocket)),
        to = { x: from.x + v.x, y: from.y + v.y };
      beams.push(beamOf(s, mount, from, to, 5));
      t.shots.beam.fired++;
      t.shots.beam.hit++;
      rocketImpacts.push({ rocket, at: to });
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
    t.shots.bolt.fired++;
    flights.push({
      id: nextProjectile++,
      sim: s,
      target: null,
      rocket,
      kind: "bolt",
      damage: mount.damage * mount.count,
      pos: from,
      speed,
      weapon: mount.weaponName ? { name: mount.weaponName, forClass: mount.weaponClass ?? 1 } : undefined,
      born: tick,
      trail: [],
      mount,
      dir: { x: v.x / d, y: v.y / d },
      left: d * (1 + BOLT_OVERSHOOT) + 10 * scale,
    });
    return true;
  };
  /** 004720f0, missile branch: the rocket is destroyed whatever the damage (missile +0 = 1) and a shot-size explosion (kind 1) shows, silent (sample -1). */
  const landRocketImpacts = (): void => {
    const due = rocketImpacts;
    rocketImpacts = [];
    for (const { rocket, at } of due) {
      flights = flights.filter((f) => f !== rocket); // a rocket a bolt has already destroyed is gone: the impact still shows
      effects.push({ id: nextEffect++, kind: 1, pos: { ...at }, age: 1, half: 5 });
    }
  };

  const fire = (s: SimShip, target: SimShip | null): void => {
    const now = target ?? null;
    const fleeing = s.order?.kind === "retreat"; // 00457d40 states 8 / 9 return before the weapons
    s.combat.mounts.forEach((mount, i) => {
      s.reloads[i] -= 1;
      // lasers take rockets before ships; guns only when they have no ship to shoot
      if (s.reloads[i] > 0 || fleeing || (kindOf(mount) === "beam" && defend(s, mount, i))) {
        return;
      }
      if (isMissile(mount) && !missileAllowed(s)) {
        return;
      }
      const from = muzzleOf(s, mount);
      // The native measures from the muzzle (00457170); we measure from the hull's edge, the shooter's radius out from its centre.
      if (!now || dist(s.ship.pos, now.ship.pos) - s.radius > mount.range * scale || (!isMissile(mount) && !canFace(s, mount, from, now))) {
        if (kindOf(mount) === "bolt") {
          defend(s, mount, i);
        }
        return; // no shot at a ship: it stays ready
      }
      s.reloads[i] = Math.max(1, Math.round(mount.reload / NATIVE_FRAMES_PER_TICK));
      if (isMissile(mount) && s.ship.missiles === "allow-one") {
        s.ship.missiles = "forbid";
      }
      const damage = mount.damage * mount.count;
      const kind = kindOf(mount);
      tallyOf(s).shots[kind].fired++;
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
        const straight = kind === "bolt" && d > 1e-9 && !boltsHome;
        const big = typeOf(now) >= 4,
          range = mount.range * scale,
          range2 = mount.range2 * scale;
        // 00453490: a MIRV aimed at a ship closer than its range (measured as the fire check measures it, NOT NATIVE) splits short of it, at half the way (3/4 at a big hull); the rest goes to the warheads
        const split = kind === "rocket" && (mount.warheads ?? 1) > 1 && range2 > 0 && d - s.radius <= range ? d * (big ? 0.75 : 0.5) : range;
        // 00453490 -> 0047dc50: a bolt with a second stage (Range2, not homing) ends its first one at the target's distance (a volley of several, /1.3;
        // at a big hull 3/4 of that), then plays Sound1 and carries Damage2
        const flight1 = d / ((mount.warheads ?? 1) > 1 ? 1.3 : 1);
        let stage1: number | undefined;
        if (kind === "bolt" && range2 > 0 && mount.damage2 > 0 && flight1 < range) {
          stage1 = big ? flight1 * 0.75 : flight1;
        }
        flights.push({
          id: nextProjectile++,
          sim: s,
          target: now,
          kind,
          damage,
          pos: from,
          speed: mount.speed * scale * NATIVE_FRAMES_PER_TICK,
          weapon,
          born: tick,
          trail: [],
          mount,
          ...(kind === "rocket" && range > 0 ? { rangeLeft: split, range2Left: range2 + (range - split) } : {}),
          ...(stage1 === undefined ? {} : { stage1 }),
          ...(straight
            ? {
                dir: { x: v.x / d, y: v.y / d },
                left: d * (1 + BOLT_OVERSHOOT) + now.radius,
              }
            : {}),
        });
      }
    });
  };

  /** 0047f9f0: a bolt runs into the other side's rockets: every rocket whose 5-unit box meets the bolt's box (HalfX / HalfY) is destroyed (a silent
   * shot-size explosion) and takes 1 off the bolt's damage; the bolt is spent below 1. Returns whether the bolt is spent.
   * (0047fb10 also has a branch taking the bolt's damage off a rocket's hit points, but its finder 0047f800 never returns a rocket: dead code.) */
  const boltMeetsRockets = (f: Flight): boolean => {
    const hx = (5 + (f.mount?.halfX ?? 0)) * scale,
      hy = (5 + (f.mount?.halfY ?? 0)) * scale;
    for (const r of flights) {
      if (r.kind !== "rocket" || r.dead || r.sim.ship.side === f.sim.ship.side) {
        continue;
      }
      const v = delta(f.pos, r.pos);
      if (Math.abs(v.x) >= hx || Math.abs(v.y) >= hy) {
        continue;
      }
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
    if (f.rocket && f.dir) {
      if (boltMeetsRockets(f)) {
        return false;
      }
      f.pos = wrapPos({ x: f.pos.x + f.dir.x * f.speed, y: f.pos.y + f.dir.y * f.speed });
      f.left = (f.left ?? 0) - f.speed;
      if (f.left > 0 && !boltMeetsRockets(f)) {
        return true;
      }
      if (!f.rocket.dead) {
        f.rocket.claimed = false; // missed: another gun may take it
      }
      return false;
    }
    if (!f.target || !present(f.target) || boltMeetsRockets(f)) {
      return false;
    }
    if (f.stage1 !== undefined) {
      f.stage1 -= f.speed;
      if (f.stage1 < 1 * scale) {
        // 0047fb10: the first stage is over: the volley's Sound1, then the second stage's damage
        f.stage1 = undefined;
        sound1(f.mount, f.pos);
        if (f.mount) {
          f.damage = f.mount.damage2 * f.mount.count;
        }
      }
    }
    if (f.dir) {
      // a straight bolt: it hits where this tick's stretch of flight first crosses the target's drawn hull, else flies on until its distance is spent
      const t = f.target.ship.pos,
        v = delta(f.pos, t),
        on = hullAt(f.target, { x: -v.x, y: -v.y }, { x: -v.x + f.dir.x * f.speed, y: -v.y + f.dir.y * f.speed });
      if (on) {
        hit(f.sim, f.kind, f.target, f.damage, { x: t.x + on.x, y: t.y + on.y }); // next to the target, as its shield flash is measured from its centre
        return false;
      }
      f.pos = wrapPos({ x: f.pos.x + f.dir.x * f.speed, y: f.pos.y + f.dir.y * f.speed });
      f.left = (f.left ?? 0) - f.speed;
      return f.left > 0;
    }
    return homeIn(f, f.target);
  };

  /** The first point of the way a -> b (offsets from the target's centre) on its drawn hull, or null. */
  const hullAt = (target: SimShip, a: Vec2, b: Vec2): Vec2 | null =>
    hullOnWay(target.ship.bodyId, target.ship.facing, target.radius, a, b);
  /** A homing shot's step at its target; returns whether it flies on (false: it hit). */
  const homeIn = (f: Flight, target: SimShip): boolean => {
    const v = delta(f.pos, target.ship.pos),
      d = Math.hypot(v.x, v.y);
    // it hits where this tick's step first crosses the target's drawn hull (hullMask), or at the centre when it gets there
    const step = d > 1e-9 ? Math.min(f.speed, d) / d : 0,
      on = hullAt(target, { x: -v.x, y: -v.y }, { x: -v.x + v.x * step, y: -v.y + v.y * step });
    if (on || d <= f.speed) {
      const at = on ?? { x: 0, y: 0 };
      hit(f.sim, f.kind, target, f.damage, { x: target.ship.pos.x + at.x, y: target.ship.pos.y + at.y });
      return false;
    }
    moveFlight(f, { x: (v.x / d) * f.speed, y: (v.y / d) * f.speed });
    return true;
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

  /** 00465450: a rocket's flight this tick; returns whether it flies on. A warhead first drifts its coast frames; then the rocket homes on its target
   * (a warhead with none flies straight on), spending its speed off its range each tick; when the range is spent it plays Sound1 and a MIRV splits. */
  const advanceRocket = (f: Flight, spawned: Flight[]): boolean => {
    if (f.coast && f.vel) {
      f.coast--;
      moveFlight(f, f.vel);
      return true;
    }
    if (f.target) {
      if (!present(f.target) || !homeIn(f, f.target)) {
        return false;
      }
    } else if (f.vel) {
      const l = Math.hypot(f.vel.x, f.vel.y) || 1;
      moveFlight(f, { x: (f.vel.x / l) * f.speed, y: (f.vel.y / l) * f.speed });
    }
    if (f.rangeLeft === undefined) {
      return true;
    }
    f.rangeLeft -= f.speed;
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
        damage: mount.damage2 * mount.count,
        pos: { ...f.pos },
        speed,
        weapon: f.weapon,
        born: tick,
        trail: [],
        mount,
        rangeLeft: reach,
        warhead: true,
        coast,
        vel,
      });
    }
  };

  /** The native frame runs the bolts (0047fb10) before the rockets (00465cc0); the flights keep their launch order. */
  const advanceFlights = (): void => {
    const gone = new Set<Flight>(),
      spawned: Flight[] = [];
    for (const f of flights) {
      if (f.kind !== "rocket" && !advanceBolt(f)) {
        gone.add(f);
      }
    }
    for (const f of flights) {
      if (f.kind === "rocket" && (f.dead || !advanceRocket(f, spawned))) {
        gone.add(f);
      }
    }
    flights = [...flights.filter((f) => !gone.has(f)), ...spawned];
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
    landRocketImpacts(); // 004720f0 runs before the ships (0045d230) in the native frame
    // a beam shows its life out (NATIVE_FRAMES_PER_TICK frames a tick), effects run their frames
    beams = beams.filter((b) => {
      b.left -= NATIVE_FRAMES_PER_TICK;
      b.age = (b.age ?? 0) + NATIVE_FRAMES_PER_TICK;
      return b.left > 0;
    });
    effects = effects.filter((e) => {
      e.age += NATIVE_FRAMES_PER_TICK;
      return e.age < EFFECT_FRAMES[e.kind];
    });
    placeAll();
    for (const s of ships) {
      autoLaunch(s);
    }
    for (const s of ships) {
      if (onField(s)) {
        tallyOf(s).fielded = true;
        fire(s, act(s));
      }
    }
    advanceFlights();
    for (const s of ships) {
      if (alive(s)) {
        rechargeShield(s);
      }
    }
  };
  const projectiles = (): BattleProjectile[] => [
    ...beams.map((b) => ({ ...b })),
    ...flights.map((f) => {
      let facing: number;
      if (f.dir) {
        facing = Math.atan2(f.dir.y, f.dir.x);
      } else if (f.target && !f.coast) {
        facing = facingTo(f.pos, f.target.ship.pos);
      } else {
        facing = Math.atan2(f.vel?.y ?? 0, f.vel?.x ?? 1);
      }
      return {
        id: f.id,
        side: f.sim.ship.side,
        kind: f.kind,
        pos: { ...f.pos },
        facing,
        to: null,
        weapon: f.weapon,
        age: (tick - f.born) * NATIVE_FRAMES_PER_TICK,
        ...(f.kind === "rocket" ? { trail: f.trail.map((p) => ({ ...p })) } : {}),
      };
    }),
  ];
  const effectsView = (): BattleEffect[] => effects.map((e) => ({ ...e, pos: { ...e.pos } }));
  const sideAlive = (side: "player" | "enemy"): number => ships.filter((s) => s.ship.side === side && present(s)).length;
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
