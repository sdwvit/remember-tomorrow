import { recordAid } from "../mergerHistory";
// 004ac800 run_brief_battle: the automatic (AI against AI) battle at a star, and the seam the interactive battle of 004ad290 goes through.
// Debug logs (00485670) are dropped. `first` is DAT_005e19a9, the race whose fleet entered the star.
import { INT32_MIN } from "./nativeInts";
import type { EmpireSet } from "./empireSet";
import { killFleet, type OrderHost } from "./arrival";
import { isHangarCraft, isSatellite, hangarDivisor, type Empire, type Fleet, type Galaxy, type ShipGroup, type Star, type StarLink } from "./model";
import { groupStrength, shipStrength, winProbability } from "./strength";
import type { MsvcRng } from "../rng";

export type { ScriptArg } from "./script";
import type { ScriptArg } from "./script";

/** What the battle code needs from outside the AI. */
export interface BattleHost extends OrderHost {
  /** DAT_005b443c++ then 0044bef0(name, args): a script event ("BRIEF BATTLE FINISHED %d", "FLEET %d ENTERED ORBIT"); args head first. */
  scriptEvent(g: Galaxy, name: string, args: ScriptArg[]): void;
  /** The interactive battle (004aae30 side lists, 0044c470 battle screen and its clean-up, window redraw): the player takes part. `player` / `other` are the retreat links DAT_005b4698 / DAT_005b469c
   *  (null = none), `opponent` is DAT_005e19a8, `fleetOwnerIsForeign` is (fleet owner != player). */
  interactiveBattle(
    g: Galaxy,
    ctx: {
      star: Star;
      opponent: Empire;
      fleetOwnerIsForeign: boolean;
      playerRetreat: StarLink | null;
      opponentRetreat: StarLink | null;
    },
  ): void;
  /** The window invalidation at the end of 004ac800 (DAT_005b46b4 and the DAT_004e375c rectangle). */
  redrawStar(star: Star): void;
}
export const unwiredBattleHost: BattleHost = {
  colonize: () => {
    throw new Error("0042f850 colonize: host not wired");
  },
  startWar: () => {
    throw new Error("0044f210 start war: host not wired");
  },
  releaseHold: () => {
    throw new Error("00431270 release hold: host not wired");
  },
  selectedFleet: () => {
    throw new Error("DAT_005b45a4: host not wired");
  },
  clearSelection: () => {
    throw new Error("004a9000: host not wired");
  },
  fleetsChanged: () => {
    throw new Error("DAT_005230ff: host not wired");
  },
  scriptEvent: () => {
    throw new Error("0044bef0 script event: host not wired");
  },
  interactiveBattle: () => {
    throw new Error("battle not wired (004aae30 / 0044c470)");
  },
  redrawStar: () => {
    throw new Error("battle redraw: host not wired");
  },
};

const f32 = Math.fround;
const INDEFINITE = INT32_MIN; // x87 fistp of a value outside the int range

/** (uint)(longlong)((p * def) / avg): the x87 expression, truncated; NaN / infinity give the indefinite value. */
const threshold = (p: number, def: number, avg: number): number => {
  const v = (p * def) / avg;
  return Number.isFinite(v) && Math.abs(v) < 2147483648 ? Math.trunc(v) | 0 : INDEFINITE;
};

/** The survival rolls of one ship node against threshold th (rand % 1000 already drawn as r): the node loses count in proportion when it sits in the 200 wide band below th. */
const scaleCount = (node: ShipGroup, th: number, r: number): void => {
  const lo = Math.max(th - 200, 0);
  if (lo < r) {
    node.count = Math.max(1, Math.trunc(((th - r) * node.count) / (th - lo)));
  }
};

/** 004ac800(star, first): the battle between the side of `first` (its fleets and allies that stand with it) and the enemies of `first` standing at the star; the loser's fleets die,
 *  the winner's groups and fighters roll for survival. A "BRIEF BATTLE FINISHED r" event goes out for every race that took part. */
/** One side of a brief battle: the races on it, the sum of its group strengths (float32) and how many units (groups + hangar children) it fields. */
type Side = {
  races: EmpireSet;
  attack: number;
  defence: number;
  units: number;
};
const emptySide = (): Side => ({
  races: new Set(),
  attack: 0,
  defence: 0,
  units: 0,
});

const addFleetToSide = (side: Side, fl: Fleet): void => {
  for (const grp of fl.groups) {
    const s = groupStrength(grp);
    side.races.add(fl.owner);
    side.attack = f32(s.attack + side.attack);
    side.defence = f32(s.defence + side.defence);
    side.units += 1 + grp.children.filter(isHangarCraft).length;
  }
};

/** An empire fights on the side of `first` when it is `first` or an ally that shares an enemy with it at an enemy-held star. */
export const fightsWithFirst = (g: Galaxy, star: Star, first: Empire, o: Empire): boolean =>
  o === first ||
  (g.races[first].allies.has(o) &&
    [...star.fleetOwners].some((x) => g.races[o].enemies.has(x) && g.races[first].enemies.has(x)));

/** Rolls the fate of one winning-side group and its hangar children: each dies or is scaled down by its own threshold (one rng draw per unit, group first). */
const fightGroup = (fl: Fleet, grp: ShipGroup, survive: number, avg: number, rng: MsvcRng): void => {
  const own = shipStrength(grp.design);
  const r = rng.rand() % 1000;
  const th = threshold(survive, own.defence, avg);
  const dies = th <= r;
  if (!dies) {
    scaleCount(grp, th, r);
  }
  for (const c of [...grp.children]) {
    if (isSatellite(c)) {
      if (dies) {
        c.design.refs = c.design.refs! - 1;
      }
      continue;
    }
    const cs = shipStrength(c.design);
    const r2 = rng.rand() % 1000;
    const th2 = threshold(survive, cs.defence, avg);
    if (r2 < th2) {
      scaleCount(c, th2, r2);
    } else {
      grp.children.splice(grp.children.indexOf(c), 1);
      grp.loaded += hangarDivisor(c.design);
      c.design.refs = c.design.refs! - 1;
      c.children = [];
    }
  }
  if (dies) {
    fl.groups.splice(fl.groups.indexOf(grp), 1);
    grp.design.refs = grp.design.refs! - 1;
    grp.children = [];
  }
};

/** The fleets of the battle: the winning side takes losses by threshold and keeps what survives; the losing side is wiped out. Returns the races with a fleet left. */
const resolveFleets = (
  g: Galaxy,
  rng: MsvcRng,
  host: BattleHost,
  star: Star,
  first: Empire,
  firstLost: boolean,
  survive: number,
  avg: number,
): EmpireSet => {
  const survivors: EmpireSet = new Set();
  for (const fl of [...star.fleets]) {
    const o = fl.owner;
    const onFirstSide = fightsWithFirst(g, star, first, o);
    const isEnemy = g.races[first].enemies.has(o);
    if (firstLost ? isEnemy : onFirstSide) {
      for (const grp of [...fl.groups]) {
        fightGroup(fl, grp, survive, avg, rng);
      }
      if (fl.groups.length === 0) {
        killFleet(g, host, fl);
        host.fleetsChanged();
      } else {
        survivors.add(o);
      }
    } else if (firstLost ? onFirstSide : isEnemy) {
      killFleet(g, host, fl);
      host.fleetsChanged();
    }
  }
  return survivors;
};

/** 004ac800: tells every race that fought "BRIEF BATTLE FINISHED" with the star, the lowest race of the other side and whether it lost. */
const announceResult = (
  g: Galaxy,
  host: BattleHost,
  star: Star,
  first: Side,
  enemy: Side,
  survivors: EmpireSet,
): void => {
  const lowest = (races: ReadonlySet<Empire>): number => {
    for (let r = 0; r < 9; r++) {
      if (races.has(r)) {
        return r;
      }
    }
    throw new Error("004ac800: a side without any race; the native code would use a stale pointer");
  };
  const firstRace = lowest(first.races);
  const enemyRace = lowest(enemy.races);
  for (let r = 0; r < 9; r++) {
    const lost = survivors.has(r) ? 0 : 1;
    let opponent;
    if (first.races.has(r)) {
      opponent = enemyRace;
    } else if (enemy.races.has(r)) {
      opponent = firstRace;
    } else {
      opponent = null;
    }
    if (opponent !== null) {
      if (!lost && !survivors.has(opponent)) {
        recordAid(g, r, opponent);
      }
      host.scriptEvent(g, `BRIEF BATTLE FINISHED ${r}`, [
        { kind: 2, value: star },
        { kind: 1, value: opponent },
        { kind: 0, value: lost },
      ]);
    }
  }
};

export function runBriefBattle(g: Galaxy, rng: MsvcRng, host: BattleHost, star: Star, first: Empire): void {
  const row = g.races[first];
  const firstSide = emptySide();
  const enemySide = emptySide();
  for (const fl of star.fleets) {
    if (fightsWithFirst(g, star, first, fl.owner)) {
      addFleetToSide(firstSide, fl);
    }
  }
  for (const fl of star.fleets) {
    if (row.enemies.has(fl.owner)) {
      addFleetToSide(enemySide, fl);
    }
  }
  const win = winProbability(firstSide.attack, firstSide.defence, enemySide.attack, enemySide.defence);
  let survive = Math.trunc((win * win) / 1000);
  let avg = 1.0;
  const firstLost = win < rng.rand() % 1000;
  if (firstLost) {
    if (enemySide.units > 0) {
      avg = f32(enemySide.defence / enemySide.units);
    }
    survive = 1000 - survive;
  } else if (firstSide.units > 0) {
    avg = f32(firstSide.defence / firstSide.units);
  }
  const survivors = resolveFleets(g, rng, host, star, first, firstLost, survive, avg);
  announceResult(g, host, star, firstSide, enemySide, survivors);
  host.redrawStar(star);
}
