import { createDesign, type CreateEnv } from "../../game/engine/ai/createDesign";
import { designTraits, type DesignTraits } from "../../game/engine/ai/designFlags";
import { toShipDesign } from "../../game/engine/ai/designs";
import { EQUIPMENT } from "../../game/engine/ai/equip";
import { fitValue } from "../../game/engine/ai/fitmap";
import type { Fleet, ShipDesign, ShipGroup } from "../../game/engine/ai/model";
import { createBattleSession } from "../../game/engine/battle/session";
import { ARENA } from "../../game/engine/battle/ship";
import { fieldScaleOf, radiusOf } from "../../game/engine/battle/sim";
import type { BattleSides } from "../../game/engine/battle/sides";
import type { BattleCommand, BattleSession, Vec2 } from "../../game/engine/battle/types";
import { RACES } from "../../game/engine/races";

// A deterministic demo fight for the Battle settings preview, no game state: the AI designer (createDesign, 00406240) draws real designs for two races with every
// item available, and the real battle session plays them, so hulls, sprites, sizes, weapons and the field scale (0045d970) are those of a real battle.
// The races face off near midfield (top left against bottom right), with 2^n of the smallest hull down to one of the biggest (256 fighters ...
// 1 dreadnought), every ship on its own and spread out in arcs around its starting point, the big hulls deepest. When the fight ends (a side is gone, or the session's
// 20 real minutes, BATTLE_MS, pass) it stays on for 3 s, then a new one starts with the next seed, so the backdrop never ends.
/** Real ms the ended fight stays on screen before the next starts. */
const LINGER_MS = 3000;
/** Two races with battle art for every hull 0..8 (races 2 and 4 have none for the big ones), on opposite sides. */
const CORNERS: { race: number; side: "player" | "enemy"; x: 0 | 1; y: 0 | 1 }[] = [
  { race: 0, side: "player", x: 0, y: 0 },
  { race: 1, side: "enemy", x: 1, y: 1 },
];
/** Body type numbers 0..8 (fighter, interceptor, heavy fighter, shuttle, corvette, light cruiser, heavy cruiser, battlecruiser, dreadnought): 2^(8 - size) ships of each. */
const BIGGEST = 8;
export const DEMO_COUNTS = Array.from({ length: BIGGEST + 1 }, (_, size) => 2 ** (BIGGEST - size));
/** The design type of 00406240 per hull: fighters for the small craft (body type < 4), cruisers for the big ships. */
const typeOfSize = (size: number): number => (size < 4 ? 0 : 5);
/** Free space between two neighbours and from the formation axes, in arena units. */
const GAP = 3;
const INSET = 0.3;
const TRAITS: Record<number, DesignTraits> = {
  0: designTraits("turretsFirst"),
  5: designTraits(),
};

/** MSVC rand(): 15 bits, as the native random source of a battle. */
const msvcRand = (seed: number) => () => ((seed = (Math.imul(seed, 214013) + 2531011) >>> 0) >>> 16) & 0x7fff;

let designCache: Map<string, ShipDesign | null> | null = null;
const designOf = (race: number, type: number, size: number): ShipDesign | null => {
  designCache ??= new Map();
  const key = `${race}:${type}:${size}`;
  if (!designCache.has(key)) {
    let id = 1;
    const env: CreateEnv = {
      mode: 1,
      items: EQUIPMENT,
      fit: (body, item) => fitValue(body, item.cellsWH[0], item.cellsWH[1]),
      available: () => true,
      rand: msvcRand(race * 1000 + type * 16 + size + 1),
      alive: () => true,
      buildTime: () => ({ min: 1000, max: 1000 }),
      generation: () => 1,
      nextId: () => id++,
      raceName: (r) => RACES[r].name,
    };
    const rec = createDesign(env, type, TRAITS[type], size, race, 0);
    designCache.set(key, rec === null ? null : toShipDesign(rec));
  }
  return designCache.get(key)!;
};

const group = (design: ShipDesign): ShipGroup => ({
  kind: 0,
  state: 0,
  target: null,
  design,
  count: design.health,
  modules: 0,
  loaded: 0,
  children: [],
});

/** Lays `radii` (biggest first) out in quarter rings around an inset corner: each ring as thick as its first (biggest) ship, neighbours GAP apart along the arc. */
const cornerSpots = (radii: number[], corner: { x: 0 | 1; y: 0 | 1 }): Vec2[] => {
  const spots: Vec2[] = [];
  let i = 0;
  let inner = GAP;
  while (i < radii.length) {
    const thick = 2 * radii[i];
    const mid = inner + thick / 2;
    let angle = (radii[i] + GAP) / mid; // clear of the formation axis
    while (i < radii.length) {
      const step = (2 * radii[i] + GAP) / mid;
      if (angle + radii[i] / mid > Math.PI / 2 - GAP / mid) {
        break;
      }
      const dx = ARENA.width * INSET + mid * Math.cos(angle),
        dy = ARENA.height * INSET + mid * Math.sin(angle);
      spots.push({ x: corner.x ? ARENA.width - dx : dx, y: corner.y ? ARENA.height - dy : dy });
      angle += step;
      i++;
    }
    inner += thick + GAP;
  }
  return spots;
};

export const demoSides = (): BattleSides => {
  const sizes = DEMO_COUNTS.flatMap((n, size) => Array<number>(n).fill(size)).reverse(); // biggest first
  const designs = CORNERS.map((c) => sizes.map((size) => designOf(c.race, typeOfSize(size), size)).filter((d) => d !== null));
  const scale = fieldScaleOf(designs.flat().map((d) => ({ typeNo: d.sizeIndex, mounts: d.combat?.mounts ?? [] })));
  const sides: BattleSides = { player: [], enemy: [] };
  CORNERS.forEach((c, k) => {
    const fleet = { owner: c.race } as Fleet; // the session reads only the owner
    const spots = cornerSpots(
      designs[k].map((d) => radiusOf(d.sizeIndex, scale)),
      c,
    );
    designs[k].forEach((design, i) =>
      sides[c.side].push({ group: group(design), fleet, design, count: design.health, carrier: null, canRetreat: false, pos: spots[i] }),
    );
  });
  return sides;
};

/** `now`: the real-time clock in ms (a test passes its own). */
export const createDemoBattle = (now: () => number = () => performance.now()): BattleSession => {
  let round = 0;
  const fresh = () => createBattleSession({ starName: "Demo", sides: demoSides(), rng: msvcRand(7 + round++), canRetreat: false, now });
  let session = fresh();
  let endedAt: number | null = null; // real ms when the fight ended
  return {
    view: () => session.view(),
    command: (_c: BattleCommand) => {}, // a backdrop: nothing is ordered
    step(ticks: number) {
      let v = session.step(ticks);
      if (v.result !== null) {
        endedAt ??= now();
        if (now() - endedAt > LINGER_MS) {
          session = fresh();
          endedAt = null;
          v = session.view();
        }
      }
      return v;
    },
  };
};
