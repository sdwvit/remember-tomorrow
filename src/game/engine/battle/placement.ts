// Where the ships start: a port of 0045cc80, which places every ship once the field is sized (0045d970), after the spawn (0045bcc0) has given them
// throwaway spots. The native field is W x H native units; the arena shows it whole (scale = arena units per native unit).
// Native: the player's list goes to the band W/2 .. W/2 + B (0045c2f0), the enemy's to W/9 .. W/9 + B (0045c770), B = W/2 - W/4.5; y anywhere.
// Each stack gets its own random anchor; a ship that would cross its band's edge moves back by half its width; up to 30 tries keep it clear of the
// boxes of its side's ships placed before it. Then 0045c600 (player) / 0045ca30 (enemy) throw the big hulls (body type >= 4) that overlap a ship
// again in their band, 30 throws per side at most.
// DEVIATION (by design): the bands go by role, not by list: the attacker takes the left band (the native enemy's), the defender the right one
// (the native player's); each list keeps its own native rules (the player's stacks sit centred on their anchor, the enemy's small craft are scattered
// +-128 around it and its big hulls sit on it). The attacker faces right, the defender left.
// APPROXIMATION: a box is width x width (the native height +0x18 comes from the sprite); the big-hull pass re-tests the overlap after each throw (the
// native walks its collision list once, so its first overlapping hull takes every throw); hangar children stay docked in their carrier.
import { ARENA } from "./ship";
import { widthOf, type SimShip } from "./sim";
import type { BattleRng } from "./ship";
import type { BattleSide, ShipId } from "./types";

const TRIES = 30;
/** Body type from which a hull is big (the native `< 4` test on the body type: fighters, interceptors, heavy fighters and shuttles are small). */
export const FIRST_LARGE_TYPE = 4;

type Box = { s: SimShip; x: number; y: number; w: number };

const wrap = (v: number, size: number): number => {
  if (v < 0) {
    return v + size;
  }
  return v >= size ? v - size : v;
};
const overlaps = (a: Box, b: Box): boolean =>
  !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.w < b.y || b.y + b.w < a.y);

/** Places the ships not in `fixed` (positions in arena units) and turns each side to face the other. */
export const placeShips = (
  ships: SimShip[],
  attacker: BattleSide,
  scale: number,
  rng: BattleRng,
  fixed: ReadonlySet<ShipId>,
): void => {
  const W = Math.round(ARENA.width / scale);
  const H = Math.round(ARENA.height / scale);
  const B = Math.trunc((W >> 1) - W / 4.5);
  const bandOf = (side: BattleSide): number => (side === attacker ? Math.trunc(W / 9) : W >> 1);
  const boxes: Box[] = [];

  /** Moves the box back inside its band by half its width (the player's list tests the far edge first, the enemy's the near one), then wraps. */
  const clamp = (b: Box, start: number): void => {
    b.x = wrap(b.x, W);
    b.y = wrap(b.y, H);
    const half = Math.trunc(b.w / 2);
    const far = (): void => {
      if (b.x + b.w > start + B) {
        b.x -= half;
      }
    };
    const near = (): void => {
      if (b.x < start) {
        b.x += half;
      }
    };
    if (b.s.ship.side === "player") {
      far();
      near();
    } else {
      near();
      far();
    }
    b.x = wrap(b.x, W);
  };

  for (const side of ["player", "enemy"] as const) {
    const start = bandOf(side);
    const placed: Box[] = [];
    for (const s of ships) {
      if (s.ship.side !== side || s.ship.carrierId !== null || fixed.has(s.ship.id)) {
        continue;
      }
      const w = widthOf(s.typeNo ?? 0);
      const box: Box = { s, x: 0, y: 0, w };
      // 0045cc80: the anchor, y drawn first
      const ay = rng() % H;
      const ax = (rng() % B) + start;
      for (let tries = 0; tries < TRIES; tries++) {
        if (side === "player") {
          // 0045c2f0, a group of one stack: centred on the anchor
          box.x = ax - Math.trunc(w / 2);
          box.y = ay - Math.trunc(w / 2);
        } else if ((s.typeNo ?? 0) < FIRST_LARGE_TYPE) {
          // 0045c770: small craft scattered -128..+127 around the anchor
          box.x = ax - (rng() % 256) + 128;
          box.y = ay - (rng() % 256) + 128;
        } else {
          box.x = ax;
          box.y = ay;
        }
        clamp(box, start);
        if (!placed.some((p) => overlaps(box, p))) {
          break;
        }
      }
      placed.push(box);
      boxes.push(box);
    }
  }

  // 0045c600 / 0045ca30: a big hull that overlaps any ship is thrown again in its band
  for (const side of ["player", "enemy"] as const) {
    const start = bandOf(side);
    let throws = TRIES;
    for (const box of boxes) {
      if (box.s.ship.side !== side || (box.s.typeNo ?? 0) < FIRST_LARGE_TYPE) {
        continue;
      }
      while (throws > 0 && boxes.some((o) => o !== box && overlaps(box, o))) {
        const span = Math.max(1, B - box.w);
        if (side === "player") {
          box.x = (rng() % span) + start;
          box.y = rng() % H;
        } else {
          box.x = (rng() % span) + start - Math.trunc(box.w / 2);
          box.y = (rng() % H) - Math.trunc(box.w / 2);
        }
        clamp(box, start);
        throws--;
      }
    }
  }

  // the native position is the box's corner, ours the ship's centre
  const at = new Map<ShipId, SimShip["ship"]["pos"]>();
  for (const b of boxes) {
    b.s.ship.pos = {
      x: wrap((b.x + b.w / 2) * scale, ARENA.width),
      y: wrap((b.y + b.w / 2) * scale, ARENA.height),
    };
    at.set(b.s.ship.id, b.s.ship.pos);
  }
  for (const s of ships) {
    if (s.ship.carrierId !== null && s.ship.docked && !fixed.has(s.ship.id)) {
      const carrier = at.get(s.ship.carrierId);
      if (carrier) {
        s.ship.pos = { ...carrier };
      }
    }
    if (!fixed.has(s.ship.id)) {
      s.ship.facing = s.ship.side === attacker ? 0 : Math.PI;
    }
  }
};
