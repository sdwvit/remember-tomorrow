import { createDesign, type CreateEnv } from "../../engine/ai/createDesign";
import { designTraits, type DesignTraits } from "../../engine/ai/designFlags";
import { toShipDesign } from "../../engine/ai/designs";
import { EQUIPMENT } from "../../engine/ai/equip";
import { fitValue } from "../../engine/ai/fitmap";
import type { Fleet, ShipDesign, ShipGroup } from "../../engine/ai/model";
import { createBattleSession } from "../../engine/battle/session";
import { ARENA } from "../../engine/battle/ship";
import { fieldScaleOf, radiusOf } from "../../engine/battle/sim";
import type { BattleSides } from "../../engine/battle/sides";
import type { BattleCommand, BattleSession, Vec2 } from "../../engine/battle/types";
import { RACES } from "../../engine/races";

// A deterministic demo fight for the Battle settings preview, no game state: the AI designer (createDesign, 00406240) draws real designs for two races with every
// item available, and the real battle session plays them, so hulls, sprites, sizes, weapons and the field scale (0045d970) are those of a real battle.
// Each race holds an opposite corner of the field (top left against bottom right), with 2^n of the smallest hull down to one of the biggest (256 fighters ...
// 1 dreadnought), every ship on its own and spread out in arcs around its corner, the big hulls deepest. When the fight ends (a side is gone, or ROUND_MS of
// real time pass, whatever the speed; no tick cap, the session's stalemate is off) it stays on for 3 s, then a new one starts with the next seed, so the backdrop never ends.

/** Real time a round may run: 20 minutes. */
export const ROUND_MS = 20 * 60 * 1000;
/** Step calls the ended fight stays on screen before the next starts: the screen steps every 100 ms (BattleScreen's TICK_MS), so 3 s. */
const LINGER_STEPS = 30;
/** Two races with battle art for every hull 0..8 (races 2 and 4 have none for the big ones), in opposite corners. */
const CORNERS: { race: number; side: "player" | "enemy"; x: 0 | 1; y: 0 | 1 }[] = [
  { race: 0, side: "player", x: 0, y: 0 },
  { race: 1, side: "enemy", x: 1, y: 1 },
];
/** Body type numbers 0..8 (fighter, interceptor, heavy fighter, shuttle, corvette, light cruiser, heavy cruiser, battlecruiser, dreadnought): 2^(8 - size) ships of each. */
const BIGGEST = 8;
export const DEMO_COUNTS = Array.from({ length: BIGGEST + 1 }, (_, size) => 2 ** (BIGGEST - size));
/** The design type of 00406240 per hull: fighters for the small craft (body type < 4), cruisers for the big ships. */
const typeOfSize = (size: number): number => (size < 4 ? 0 : 5);
/** Free space between two neighbours and from the field edge, in arena units. */
const GAP = 3;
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
  count: 1,
  modules: 0,
  loaded: 0,
  children: [],
});

/** Lays `radii` (biggest first) out in quarter rings around a corner of the arena: each ring as thick as its first (biggest) ship, neighbours GAP apart along the arc. */
const cornerSpots = (radii: number[], corner: { x: 0 | 1; y: 0 | 1 }): Vec2[] => {
  const spots: Vec2[] = [];
  let i = 0;
  let inner = GAP;
  while (i < radii.length) {
    const thick = 2 * radii[i];
    const mid = inner + thick / 2;
    let angle = (radii[i] + GAP) / mid; // clear of the field edge
    while (i < radii.length) {
      const step = (2 * radii[i] + GAP) / mid;
      if (angle + radii[i] / mid > Math.PI / 2 - GAP / mid) {
        break;
      }
      const dx = mid * Math.cos(angle),
        dy = mid * Math.sin(angle);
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
      sides[c.side].push({ group: group(design), fleet, design, count: 1, carrier: null, canRetreat: false, pos: spots[i] }),
    );
  });
  return sides;
};

/** `now`: the real-time clock in ms (a test passes its own). */
export const createDemoBattle = (now: () => number = () => performance.now()): BattleSession => {
  let round = 0;
  let started = 0;
  const fresh = () => {
    started = now();
    return createBattleSession({ starName: "Demo", sides: demoSides(), rng: msvcRand(7 + round++), canRetreat: false, noStalemate: true });
  };
  let session = fresh();
  let lingered = 0; // step calls since the fight ended
  return {
    view: () => session.view(),
    command: (_c: BattleCommand) => {}, // a backdrop: nothing is ordered
    step(ticks: number) {
      let v = session.step(ticks);
      if (v.result !== null || now() - started >= ROUND_MS) {
        if (++lingered > LINGER_STEPS) {
          session = fresh();
          lingered = 0;
          v = session.view();
        }
      }
      return v;
    },
  };
};
