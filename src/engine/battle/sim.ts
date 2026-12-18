// One frame step of the tactical battle (native frame loop 0045ac70: ship AI 004575d0, weapons 0047fb10, projectiles 00465cc0, impacts 004720f0, removal 0045d230).
// A simplified, data-driven port: the native numbers of the design (ranges, reload, damage, shield) drive the fight, the geometry is scaled to our smaller arena.
// The arena shows the battle's whole native field (fieldScaleOf, 0045d970), so ranges, ship sizes and projectile speeds keep their native proportions.
// APPROXIMATION: ship speed, projectile flight and shield recharge are tuned, not read from the native code; the native field wraps (00469680), ours does not.
import type { BattleRng } from "./ship";
import { ARENA, topSpeedOf } from "./ship";
import { createFieldGrid } from "./field";
import type { DesignCombat } from "./combat";
import type { BattleOrderKind, BattleProjectile, BattleShip, ShipId, Vec2 } from "./types";

/** One sim tick = this many native frames (the native loop runs ~4x more often than a screen needs). */
export const NATIVE_FRAMES_PER_TICK = 4;
export const MIN_SPEED = 0.4;
export const SPEED_SCALE = 0.1;
/** A weapon whose projectile speed is at least this is a beam: it hits the moment it fires. */
const BEAM_SPEED = 1000;
/** A docked fighter of an independent carrier launches when an enemy comes this close to the carrier. */
const AUTO_LAUNCH_RANGE = 160;
/** A fighter this close to its carrier can dock; an escort stays this many radii from its charge. */
const DOCK_DISTANCE = 12;
const ESCORT_RADII = 3;
const RETARGET_EVERY_TICKS = 8; // 004575d0 retargets every 8 frames of its own timer
const HOLD_FRACTION = 0.8;

export type ShipOrder =
  | { kind: "move"; to: Vec2 }
  | { kind: "attack"; target: ShipId }
  | { kind: "escort"; target: ShipId }
  | { kind: "hold" }
  | { kind: "toHangars" }
  | null;

/** A ship plus the numbers the sim needs but the screen does not. */
export type SimShip = {
  ship: BattleShip;
  combat: DesignCombat;
  /** Hit points of one ship of the stack (design health); the stack's pool is count * this. */
  perShipHealth: number;
  pool: number;
  radius: number;
  reloads: number[];
  shieldClock: number;
  order: ShipOrder;
  /** Speed limit in world units per tick set by "match speed"; null = the ship's own top speed. */
  speedCap: number | null;
};

type Flight = {
  id: number;
  sim: SimShip;
  target: SimShip;
  kind: BattleProjectile["kind"];
  damage: number;
  pos: Vec2;
  speed: number;
};

/** Native ship extent (width, 00464470) by body type number 0..10, in 1/32 field units: fighter 32, interceptor 35, heavy fighter 38, shuttle 50, corvette 640 (= combat satellite), light cruiser 800, heavy cruiser 960, battlecruiser 1200, dreadnought 1760 (= orbital platform). */
const NATIVE_WIDTH = [32, 35, 38, 50, 640, 800, 960, 1200, 1760, 640, 1760];
const widthOf = (typeNo: number): number => NATIVE_WIDTH[Math.min(Math.max(typeNo, 0), 10)];
/** Radius in arena units: half the native width at the battle's field scale (fieldScaleOf), with a floor so the small hulls stay hittable. */
export const radiusOf = (typeNo: number, scale: number): number => Math.max(0.5, (widthOf(typeNo) / 2) * scale);

/** The native field width of a battle (0045d970): the sum over the ship records of 3/2 of the width (small craft, body type < 4) or 5/2 (big ships, which are
 * also counted), at least 4x the longest weapon reach (range + range2); then 0xc00 at least, 0xc000 above 0x9000, else (sum / 1024 / 3) times 0x1000 with
 * 0x1000 (or 0x2000 for more than two big ships) at least. The height is 3/4 of it, the shape of our arena.
 * APPROXIMATION: the native also grows the field until the ships fit the screen scale (DAT_0051a428 / DAT_0051a438); not ported. */
export const nativeFieldWidth = (records: { typeNo: number; mounts: { range: number; range2: number }[] }[]): number => {
  let sum = 0;
  let big = 0;
  let reach = 0;
  for (const r of records) {
    const w = widthOf(r.typeNo);
    if (r.typeNo < 4) sum += Math.trunc((w * 3) / 2);
    else {
      sum += Math.trunc((w * 5) / 2);
      big++;
    }
    for (const m of r.mounts) reach = Math.max(reach, m.range + m.range2);
  }
  sum = Math.max(sum, 4 * reach);
  if (sum < 0xc00) sum = 0xc00;
  else if (sum > 0x9000) return 0xc000;
  let k = Math.trunc((sum >> 10) / 3);
  if (k <= 1) k = big > 2 ? 2 : 1;
  return k * 0x1000;
};
/** Arena units per native unit for a battle of these ship records: our arena shows the whole native field. */
export const fieldScaleOf = (records: Parameters<typeof nativeFieldWidth>[0]): number => ARENA.width / nativeFieldWidth(records);

const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
const alive = (s: SimShip): boolean => s.ship.action !== "destroyed";
/** On the field: alive and not parked in a hangar. */
const onField = (s: SimShip): boolean => alive(s) && !s.ship.docked;
const isMissile = (m: { damage: number; speed: number }): boolean => m.damage >= 20 && m.speed < BEAM_SPEED;

/** 004720f0: shield takes the damage first; what the shield cannot absorb passes by the design's pass share. */
const applyDamage = (target: SimShip, damage: number): void => {
  const ship = target.ship;
  ship.shield -= damage;
  if (ship.shield < 0) {
    target.pool += target.combat.shieldPass * ship.shield; // shield is negative here
    ship.shield = 0;
  }
  ship.hp = Math.max(0, target.pool / target.perShipHealth);
  if (target.pool < 1) {
    ship.hp = 0;
    ship.action = "destroyed";
    ship.speed = 0;
    ship.targetId = null;
  }
};

export type Sim = {
  step(): void;
  projectiles(): BattleProjectile[];
  sideAlive(side: "player" | "enemy"): number;
  /** Takes a fighter out of its hangar at the carrier's position. */
  launch(s: SimShip): void;
};

/** `scale`: arena units per native unit (fieldScaleOf); weapon ranges and projectile speeds are native numbers. */
export const createSim = (ships: SimShip[], rng: BattleRng, scale: number): Sim => {
  const byId = new Map(ships.map((s) => [s.ship.id, s]));
  let tick = 0;
  let nextProjectile = 1;
  let flights: Flight[] = [];
  let beams: BattleProjectile[] = [];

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

  const chooseTarget = (s: SimShip): SimShip | null => {
    if (s.order?.kind === "attack") {
      const ordered = byId.get(s.order.target);
      if (ordered && alive(ordered)) {
        return ordered;
      }
      s.order = null;
    }
    const current = s.ship.targetId === null ? undefined : byId.get(s.ship.targetId);
    if (current && alive(current) && (tick + s.ship.id) % RETARGET_EVERY_TICKS !== 0) {
      return current;
    }
    return nearestOpponent(s);
  };

  const moveToward = (s: SimShip, to: Vec2, stopAt: number): void => {
    const d = dist(s.ship.pos, to);
    if (d <= stopAt) {
      s.ship.speed = 0;
      return;
    }
    const ownTop = Math.max(MIN_SPEED, topSpeedOf(s.combat) * SPEED_SCALE);
    const maxSpeed = s.speedCap === null ? ownTop : Math.min(ownTop, s.speedCap);
    const step = Math.min(maxSpeed, d - stopAt);
    s.ship.facing = Math.atan2(to.y - s.ship.pos.y, to.x - s.ship.pos.x);
    s.ship.pos = {
      x: s.ship.pos.x + Math.cos(s.ship.facing) * step,
      y: s.ship.pos.y + Math.sin(s.ship.facing) * step,
    };
    s.ship.speed = step;
    place(s);
  };

  const orderKind = (s: SimShip): BattleOrderKind => s.order?.kind ?? "none";

  /** Carries out the standing order; returns the target to fire at (null = none). */
  const act = (s: SimShip): SimShip | null => {
    const order = s.order;
    const target = chooseTarget(s);
    s.ship.targetId = target?.ship.id ?? null;
    s.ship.speed = 0;
    s.ship.order = orderKind(s);
    s.ship.destination = null;
    if (order?.kind === "move") {
      moveToward(s, order.to, 2);
      s.ship.action = "moving";
      s.ship.destination = order.to;
      if (s.ship.speed === 0) {
        s.order = null;
        s.ship.destination = null;
        s.ship.action = "idle";
        s.ship.order = "none";
      }
    } else if (order?.kind === "toHangars") {
      returnToHangar(s);
    } else if (order?.kind === "escort") {
      escort(s, order.target);
    } else if (order?.kind === "hold" || s.ship.autonomy === "on-command") {
      s.ship.action = "idle";
    } else if (target && longestRange(s) > 0) {
      moveToward(s, target.ship.pos, s.radius + shortestRange(s) * HOLD_FRACTION);
      s.ship.action = "attacking";
    } else {
      s.ship.action = "idle";
    }
    return target;
  };

  const returnToHangar = (s: SimShip): void => {
    const carrier = s.ship.carrierId === null ? undefined : byId.get(s.ship.carrierId);
    if (!carrier || !alive(carrier)) {
      s.order = null;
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
    place(s);
  };

  const escort = (s: SimShip, charge: ShipId): void => {
    const ward = byId.get(charge);
    if (!ward || !alive(ward)) {
      s.order = null;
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
      s.ship.pos = {
        x: carrier.ship.pos.x + Math.cos(angle) * distance,
        y: carrier.ship.pos.y + Math.sin(angle) * distance,
      };
    }
    place(s);
  };

  /** A docked fighter of an independent carrier launches when an enemy closes in; fighters of a destroyed carrier launch at once. */
  const autoLaunch = (s: SimShip): void => {
    if (!s.ship.docked || !alive(s)) {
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

  const fire = (s: SimShip, target: SimShip | null): void => {
    const now = target ?? null;
    s.combat.mounts.forEach((mount, i) => {
      s.reloads[i] -= 1;
      if (s.reloads[i] > 0 || !now) {
        return;
      }
      if (isMissile(mount) && !missileAllowed(s)) {
        return;
      }
      // The native measures from the muzzle (00457170); we measure from the hull's edge, the shooter's radius out from its centre.
      if (dist(s.ship.pos, now.ship.pos) - s.radius > mount.range * scale) {
        return;
      }
      s.reloads[i] = Math.max(1, Math.round(mount.reload / NATIVE_FRAMES_PER_TICK));
      if (isMissile(mount) && s.ship.missiles === "allow-one") {
        s.ship.missiles = "forbid";
      }
      const damage = mount.damage * mount.count;
      if (mount.speed >= BEAM_SPEED) {
        beams.push({
          id: nextProjectile++,
          side: s.ship.side,
          kind: "beam",
          pos: { ...s.ship.pos },
          facing: s.ship.facing,
          to: { ...now.ship.pos },
        });
        applyDamage(now, damage);
      } else {
        const kind = isMissile(mount) ? "rocket" : "bolt";
        flights.push({
          id: nextProjectile++,
          sim: s,
          target: now,
          kind,
          damage,
          pos: { ...s.ship.pos },
          speed: mount.speed * scale * NATIVE_FRAMES_PER_TICK,
        });
      }
    });
  };

  const advanceFlights = (): void => {
    flights = flights.filter((f) => {
      if (!alive(f.target)) {
        return false;
      }
      const d = dist(f.pos, f.target.ship.pos);
      if (d <= Math.max(f.speed, f.target.radius)) {
        applyDamage(f.target, f.damage);
        return false;
      }
      f.pos = {
        x: f.pos.x + ((f.target.ship.pos.x - f.pos.x) / d) * f.speed,
        y: f.pos.y + ((f.target.ship.pos.y - f.pos.y) / d) * f.speed,
      };
      return true;
    });
  };

  /** APPROXIMATION of the native recharge: a tenth of the shield returns each interval. */
  const rechargeShield = (s: SimShip): void => {
    const interval = Math.max(1, Math.round(s.combat.shieldInterval / NATIVE_FRAMES_PER_TICK));
    if (s.ship.maxShield > 0 && ++s.shieldClock >= interval) {
      s.shieldClock = 0;
      s.ship.shield = Math.min(s.ship.maxShield, s.ship.shield + s.ship.maxShield / 10);
    }
  };

  const step = (): void => {
    tick++;
    beams = [];
    placeAll();
    for (const s of ships) {
      autoLaunch(s);
    }
    for (const s of ships) {
      if (onField(s)) {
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
    ...beams,
    ...flights.map((f) => ({
      id: f.id,
      side: f.sim.ship.side,
      kind: f.kind,
      pos: { ...f.pos },
      facing: Math.atan2(f.target.ship.pos.y - f.pos.y, f.target.ship.pos.x - f.pos.x),
      to: null,
    })),
  ];
  const sideAlive = (side: "player" | "enemy"): number => ships.filter((s) => s.ship.side === side && alive(s)).length;
  return { step, projectiles, sideAlive, launch };
};
