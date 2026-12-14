import type {
  BattleCommand,
  BattleHullClass,
  BattleProjectile,
  BattleSession,
  BattleShip,
  BattleView,
  Vec2,
} from "../../engine/battle/types";

// A deterministic demo fight for the Battle settings preview: no engine, no game state. Both sides field every hull class from the biggest (base) down to fighters;
// ships close in on the nearest enemy and fire beams and bolts, hit points drain, and when a side is gone the fight restarts, so the backdrop never ends.

const CLASSES: {
  cls: BattleHullClass;
  count: number;
  hp: number;
  speed: number;
}[] = [
  { cls: "base", count: 1, hp: 400, speed: 0 },
  { cls: "carrier", count: 2, hp: 240, speed: 0.6 },
  { cls: "cruiser", count: 4, hp: 160, speed: 1 },
  { cls: "defender", count: 6, hp: 110, speed: 1.2 },
  { cls: "frigate", count: 14, hp: 70, speed: 1.8 },
  { cls: "fighter", count: 60, hp: 20, speed: 3.2 },
];
const ARENA = { width: 2400, height: 1200 };

const lcg = (seed: number) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

const fresh = (): BattleShip[] => {
  const rand = lcg(7);
  const ships: BattleShip[] = [];
  let id = 1;
  for (const side of ["player", "enemy"] as const) {
    for (const c of CLASSES) {
      for (let i = 0; i < c.count; i++) {
        let front = 0.18;
        if (c.cls === "base" || c.cls === "carrier") {
          front = 0.08;
        } else if (c.cls === "fighter") {
          front = 0.3;
        }
        const x = (side === "player" ? front : 1 - front) * ARENA.width + (rand() - 0.5) * 160;
        ships.push({
          id: id++,
          side,
          race: side === "player" ? 0 : 1,
          name: c.cls,
          hullClass: c.cls,
          pos: { x, y: ARENA.height * (0.1 + 0.8 * rand()) },
          facing: side === "player" ? 0 : Math.PI,
          speed: c.speed,
          hp: c.hp,
          maxHp: c.hp,
          shield: 0,
          maxShield: 0,
          targetId: null,
          action: "idle",
          destination: null,
          carrierId: null,
          canRetreat: true,
        });
      }
    }
  }
  return ships;
};

export const createDemoBattle = (): BattleSession => {
  const rand = lcg(11);
  let ships = fresh();
  let tick = 0,
    shots = 0;
  let projectiles: BattleProjectile[] = [];
  const nearest = (s: BattleShip): BattleShip | null => {
    let best: BattleShip | null = null,
      bd = Infinity;
    for (const o of ships) {
      if (o.side === s.side || o.action === "destroyed") {
        continue;
      }
      const d = Math.hypot(o.pos.x - s.pos.x, o.pos.y - s.pos.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  };
  const view = (): BattleView => ({
    tick,
    arena: ARENA,
    starName: "Demo",
    ships,
    projectiles,
    sides: { player: [0], enemy: [1] },
    selected: [],
    paused: false,
    canRetreat: false,
    result: null,
  });
  let cur = view();
  const stepOnce = () => {
    tick++;
    const next: BattleProjectile[] = [];
    const maxHp = new Map(ships.map((s) => [s.id, s]));
    for (const s of ships) {
      if (s.action === "destroyed") {
        continue;
      }
      const t = nearest(s);
      if (!t) {
        continue;
      }
      const d = Math.hypot(t.pos.x - s.pos.x, t.pos.y - s.pos.y);
      s.facing = Math.atan2(t.pos.y - s.pos.y, t.pos.x - s.pos.x);
      s.targetId = t.id;
      let range = 380;
      if (s.hullClass === "base") {
        range = 700;
      } else if (s.hullClass === "fighter") {
        range = 160;
      }
      if (d > range) {
        s.pos = {
          x: s.pos.x + Math.cos(s.facing) * s.speed,
          y: s.pos.y + Math.sin(s.facing) * s.speed,
        };
        s.action = "moving";
      } else {
        s.action = "attacking";
        if ((tick + s.id) % (s.hullClass === "fighter" ? 5 : 9) === 0) {
          const hit = t;
          let damage = 3;
          if (s.hullClass === "base") {
            damage = 6;
          } else if (s.hullClass === "fighter") {
            damage = 1;
          }
          hit.hp -= damage;
          if (hit.hp <= 0) {
            hit.hp = 0;
            hit.action = "destroyed";
          }
          const to: Vec2 = { x: t.pos.x, y: t.pos.y };
          let kind: "beam" | "bolt" | "rocket" = "beam";
          if (s.hullClass === "fighter") {
            kind = "bolt";
          } else if (s.hullClass === "carrier") {
            kind = "rocket";
          }
          next.push({
            id: ++shots,
            side: s.side,
            kind,
            pos: { x: s.pos.x, y: s.pos.y },
            facing: s.facing,
            to: kind === "beam" ? to : null,
          });
        }
      }
    }
    void maxHp;
    projectiles = next;
    if (
      !ships.some((s) => s.side === "player" && s.action !== "destroyed") ||
      !ships.some((s) => s.side === "enemy" && s.action !== "destroyed")
    ) {
      ships = fresh();
      projectiles = [];
    }
    void rand;
    cur = view();
  };
  return {
    view: () => cur,
    command: (_c: BattleCommand) => {}, // a backdrop: nothing is ordered
    step(ticks: number) {
      for (let i = 0; i < ticks; i++) {
        stepOnce();
      }
      return cur;
    },
  };
};
