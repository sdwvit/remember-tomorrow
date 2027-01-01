// 004aae30: the two ship lists of an interactive battle. The player's side is every fleet at the star owned by `first` or by an ally that shares an enemy with it
// (the same test as the brief battle), the other side is every fleet of an enemy of `first`. Every ship group of those fleets becomes one entry (a stack of `count`
// identical ships) and each hangar child of a group one more entry that hangs on its carrier.
import { fightsWithFirst } from "../ai/battle";
import type { Vec2 } from "./types";
import { isSatellite, type Empire, type Fleet, type Galaxy, type ShipDesign, type ShipGroup, type Star } from "../ai/model";

export type SideEntry = {
  group: ShipGroup;
  fleet: Fleet;
  design: ShipDesign;
  /** The group's health (+0x24): the battle's hit points. */
  count: number;
  /** The carrier group when this entry is a hangar child. */
  carrier: ShipGroup | null;
  /** The ship may leave the battle by the retreat link: the design's jump range reaches that of the retreat link (native 004aae30 compares design +0x2c with the link). */
  canRetreat: boolean;
  /** NOT NATIVE: where the ship starts; absent = the native spawn (spawnPosition). Only the Settings demo battle places its ships. */
  pos?: Vec2;
};

export type BattleSides = { player: SideEntry[]; enemy: SideEntry[] };

const entriesOf = (fl: Fleet, retreatRange: number | null): SideEntry[] => {
  const out: SideEntry[] = [];
  for (const group of fl.groups) {
    const canRetreat = retreatRange !== null && (group.design.range ?? 0) >= retreatRange;
    out.push({
      group,
      fleet: fl,
      design: group.design,
      count: group.count,
      carrier: null,
      canRetreat,
    });
    for (const child of group.children) {
      if (isSatellite(child)) {
        continue;
      }
      out.push({
        group: child,
        fleet: fl,
        design: child.design,
        count: child.count,
        carrier: group,
        canRetreat: false,
      });
    }
  }
  return out;
};

/** `playerRetreatRange` / `opponentRetreatRange` are the jump lengths of the two sides' retreat links (DAT_005b4698 / DAT_005b469c +8), null when that side cannot retreat. */
export const buildBattleSides = (
  g: Galaxy,
  star: Star,
  first: Empire,
  playerRetreatRange: number | null,
  opponentRetreatRange: number | null = null,
): BattleSides => {
  const sides: BattleSides = { player: [], enemy: [] };
  for (const fl of star.fleets) {
    if (fightsWithFirst(g, star, first, fl.owner)) {
      sides.player.push(...entriesOf(fl, playerRetreatRange));
    }
  }
  for (const fl of star.fleets) {
    if (g.races[first].enemies.has(fl.owner)) {
      sides.enemy.push(...entriesOf(fl, opponentRetreatRange));
    }
  }
  return sides;
};
