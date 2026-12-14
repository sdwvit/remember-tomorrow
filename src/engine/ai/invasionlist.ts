// The per-empire invasion record lists (DAT_005a2cd4[e], native singly linked through +0x18, here an array head first) and their helpers (c14_parser2).
// Debug logs (00485670 "race %d adding/deleting Invasion plan ...") are dropped. The free-list recycling of the records (DAT_004e2ab8) has no effect.
import { starIsReachable } from "./reach";
import type { MsvcRng } from "../rng";
import type { Empire, Galaxy, InvasionRecord, Star } from "./model";
import { intersects } from "./empireSet";

/** 00494700 (record, e): a primary record goes to the head; any other is appended at the tail (an empty list just gets it). */
export const addInvasion = (g: Galaxy, e: Empire, rec: InvasionRecord): void => {
  const list = g.ai[e].invasions;
  if (rec.primary) {
    list.unshift(rec);
  } else {
    list.push(rec);
  }
};

/** 00494760 (e, record): unlink this record (nothing happens when it is not in the list). */
export const deleteInvasion = (g: Galaxy, e: Empire, rec: InvasionRecord): void => {
  const list = g.ai[e].invasions;
  const i = list.indexOf(rec);
  if (i >= 0) {
    list.splice(i, 1);
  }
};

/** 00494830 (e, target, start): unlink the first record with this target AND this start star. */
export const deleteInvasionByTargetStart = (g: Galaxy, e: Empire, target: Star, start: Star | null): void => {
  const list = g.ai[e].invasions;
  const i = list.findIndex((r) => r.target === target && r.start === start);
  if (i >= 0) {
    list.splice(i, 1);
  }
};

/** 004947d0 (e, target): unlink the first record whose target is this star. */
export const deleteInvasionByTarget = (g: Galaxy, e: Empire, target: Star): void => {
  const list = g.ai[e].invasions;
  const i = list.findIndex((r) => r.target === target);
  if (i >= 0) {
    list.splice(i, 1);
  }
};

/** 004948a0 (e, start): the target star of the first record that starts from `start`, or null. */
export const targetStartingFrom = (g: Galaxy, e: Empire, start: Star): Star | null =>
  g.ai[e].invasions.find((r) => r.start === start)?.target ?? null;

/** 004948d0 (e, star): true when a record starts from `star`, else when some record's start star is reachable from `star` for the empire (004af0b0 per record, in list order, stopping at the first yes). */
export const isInvasionStart = (g: Galaxy, rng: MsvcRng, tick: number, e: Empire, star: Star): boolean => {
  const list = g.ai[e].invasions;
  if (list.some((r) => r.start === star)) {
    return true;
  }
  for (const r of list) {
    if (starIsReachable(g, rng, tick, star, r.start, e)) {
      return true;
    }
  }
  return false;
};

/** 0049abf0: cleanup pass over every non-player empire's records. A record is dropped when the target no longer fits ("Delete reason 1": no enemy presence, no planned enemy, no own presence beside enemy owners), when its start star belongs to an enemy ("reason 2"), or when the start can no longer reach the target ("reason 3", 004af0b0). Debug logs dropped. */
/** 0049aa50 (e): the cleanup pass of one empire's records (see 0049abf0). */
export const cleanEmpireInvasions = (g: Galaxy, rng: MsvcRng, tick: number, e: Empire): void => {
  const enemies = g.races[e].enemies;
  for (const rec of g.ai[e].invasions.slice()) {
    const presence = rec.target.presence;
    const wanted =
      intersects(presence, enemies) ||
      intersects(rec.plannedEnemies, presence) ||
      (presence.has(e) && intersects(rec.target.fleetOwners, enemies));
    if (!wanted) {
      deleteInvasion(g, e, rec);
    } // reason 1
    else if (rec.start !== null && intersects(rec.start.fleetOwners, enemies)) {
      deleteInvasion(g, e, rec);
    } // reason 2
    else if (!starIsReachable(g, rng, tick, rec.start, rec.target, e)) {
      deleteInvasion(g, e, rec);
    } // reason 3
  }
};

export const cleanInvasions = (g: Galaxy, rng: MsvcRng, tick: number): void => {
  for (let c = 0; c < 9; c++) {
    if (c !== g.player) {
      cleanEmpireInvasions(g, rng, tick, c);
    }
  }
};
