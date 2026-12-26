// Design item list primitives and item pickers of the AI ship designer (module c01 / designs): the helpers of 00406240.
// Every function carries its native address. Plain JS numbers (no float32 emulation, user decision 2026-12-13).
// The list node pool (004878a0, pools 004e2258 / 004e2c08) is not modelled: nodes are plain objects, recycling has no visible effect.
import {
  EQUIP_ARMOUR,
  EQUIP_ENGINE,
  EQUIP_GENERATOR,
  EQUIP_SHIELD,
  EQUIP_SPECIAL,
  EQUIP_WEAPON,
  SPECIAL_COLONY,
  SPECIAL_DESCENT,
  SPECIAL_FUEL,
  SPECIAL_HANGAR,
  SPECIAL_SCANNER,
  WEAPON_IMPULSE,
  WEAPON_LASER,
  WEAPON_ROCKET,
  type EquipItem,
} from "./equip";
import { isStationaryHull, type BodyData } from "./bodyTable";
import type { WeaponTraits } from "./designFlags";

const trunc = Math.trunc;
const imul = Math.imul;
const cells = (it: EquipItem): number => it.cellsWH[0] * it.cellsWH[1]; // item +0x14 * +0x10

/** What the design helpers need from the rest of the game. */
export type DesignEnv = {
  /** DAT_004dd17f: the design mode byte (1, 2, else). */
  mode: number;
  /** 0040a230 (body, item): the cached fit value of an item in a body, float32. */
  fit: (body: BodyData, item: EquipItem) => number;
  /** byte at tech + 0xd8 + race for the item's tech (0x489b80 lookup). */
  available: (item: EquipItem, race: number) => boolean;
  /** DAT_005b49c4: the item list in file order. */
  items: readonly EquipItem[];
};

/** Design list node (004878a0 pool 004e2258, built by 00405550). */
export type Node = {
  next: Node | null; // +0
  item: EquipItem; // +4
  size: number; // +8 cells
  kind: number; // +0xc (item +0xa8; 2 for engines, 0 for armour)
  cost: number; // +0x10 double = -powerCons
  flag: number; // +0x18
  fit: number; // +0x1c float
};
export type DesignList = { head: Node | null };

/** 00405550 (item, body): a fresh node. */
export const makeNode = (env: DesignEnv, item: EquipItem, body: BodyData): Node => {
  let kind = item.cellsType;
  if (item.class === EQUIP_ENGINE) {
    kind = 2;
  } else if (item.class === EQUIP_ARMOUR) {
    kind = 0;
  }
  const fit = kind === 1 ? env.fit(body, item) : 1;
  return {
    next: null,
    item,
    size: cells(item),
    kind,
    cost: -item.powerCons,
    flag: 0,
    fit: fit,
  };
};

/** 00405610 (list, item, body): insert a node for item; kind 1 nodes keep descending size order among themselves (before the first kind 1 node of size <= new size, else at the end), others go to the front. Returns the node cost. */
export const insertItem = (env: DesignEnv, list: DesignList, item: EquipItem, body: BodyData): number => {
  const node = makeNode(env, item, body);
  if (node.kind === 1) {
    const head = list.head;
    let prev: Node | null = null;
    let cur = head;
    if (cur !== null) {
      for (;;) {
        if (cur.kind === 1 && cur.size <= node.size) {
          break;
        }
        prev = cur;
        cur = cur.next;
        if (cur === null) {
          break;
        }
      }
      if (prev !== null) {
        prev.next = node;
        node.next = cur;
        return node.cost;
      }
    }
    node.next = head;
  } else {
    node.next = list.head;
  }
  list.head = node;
  return node.cost;
};

/** 004056c0 (list, item): remove the first node holding item; returns its cost (0 when absent). */
export const removeItem = (list: DesignList, item: EquipItem): number => {
  let prev: Node | null = null;
  for (let n = list.head; n !== null; prev = n, n = n.next) {
    if (n.item === item) {
      if (prev === null) {
        list.head = n.next;
      } else {
        prev.next = n.next;
      }
      return n.cost;
    }
  }
  return 0;
};

/** 004055c0 (list): drop every node whose flag is 0. */
export const removeUnflagged = (list: DesignList): void => {
  let prev: Node | null = null;
  let n = list.head;
  while (n !== null) {
    const next: Node | null = n.next;
    if (n.flag === 0) {
      if (prev === null) {
        list.head = next;
      } else {
        prev.next = next;
      }
    } else {
      prev = n;
    }
    n = next;
  }
};

/** 00405710 (dst, src, body): add every item of src to dst through 00405610, then empty src. */
export const mergeInto = (env: DesignEnv, dst: DesignList, src: DesignList, body: BodyData): void => {
  for (let n: Node | null = src.head; n !== null; n = n.next) {
    insertItem(env, dst, n.item, body);
  }
  src.head = null;
};

/** Capacity percent of 00405770 / 00405840 for the body type number and DAT_004dd17f. */
const capacityPercent = (env: DesignEnv, body: BodyData): number => {
  if (body.typeNo < 4) {
    if (env.mode === 1) {
      return 0x5f;
    }
    if (env.mode === 2) {
      return 100;
    }
  } else {
    if (env.mode === 1) {
      return 0x50;
    }
    if (env.mode !== 2) {
      return 0x46;
    }
  }
  return 0x5a;
};
const tally1 = (b: BodyData): number => b.tallies[1]; // body +0x2c
const tally2 = (b: BodyData): number => b.tallies[2]; // body +0x30

/** 004047d0 (count, body, item, fit): does `count` cells of the body fit an item whose fit value is `fit`? */
export const fitsCount = (count: number, body: BodyData, item: EquipItem, fit: number): boolean => {
  if (!(count > 0) || !(fit > 0)) {
    return false;
  }
  const used = tally1(body) - count;
  const f1 = tally1(body) - used / fit;
  if (!(f1 > 0)) {
    return false;
  }
  return !(f1 * fit < cells(item));
};

/** 00404860 (body, count, item): float32 number of items that fit `count` cells (floored). */
export const fitCount = (env: DesignEnv, body: BodyData, count: number, item: EquipItem): number => {
  const fit = env.fit(body, item);
  if (!(count > 0) || !(fit > 0)) {
    return 0;
  }
  const f5 = tally1(body) - (tally1(body) - count) / fit;
  if (!(0 < f5)) {
    return 0;
  }
  return Math.floor((fit * f5) / cells(item));
};

/** 00405770 (list, body, flag): flag 0 = free cells of the body after the kind 1 nodes (0 when one does not fit); flag 1 = the same for the kind 2 nodes against the percent capacity. */
export const freeCells = (env: DesignEnv, list: DesignList, body: BodyData, flag: number): number => {
  let local8 = tally1(body);
  let cap = trunc((tally2(body) * capacityPercent(env, body)) / 100);
  for (let n: Node | null = list.head; n !== null; n = n.next) {
    if (n.kind === 1 && flag === 0) {
      if (!fitsCount(local8, body, n.item, n.fit)) {
        return 0;
      }
      local8 -= n.size;
    } else if (n.kind === 2 && flag !== 0) {
      if (cap < n.size) {
        return 0;
      }
      cap -= n.size;
    }
  }
  return flag === 0 ? local8 : cap;
};

/** 00405840 (list, body): percent capacity minus the sizes of the kind 2 nodes. */
export const freeEngineCells = (env: DesignEnv, list: DesignList, body: BodyData): number => {
  let cap = trunc((tally2(body) * capacityPercent(env, body)) / 100);
  for (let n: Node | null = list.head; n !== null; n = n.next) {
    if (n.kind === 2) {
      cap -= n.size;
    }
  }
  return cap;
};

const hullClass = (b: BodyData): number => b.class; // *(*(body+0xe0)+0x20)

/** 00404a80 (body, candidates, count): knapsack over generator candidates; returns the best item and its float32 value through out. */
const bestGenerators = (
  env: DesignEnv,
  body: BodyData,
  cand: EquipItem[],
  count: number,
  out: { v: number },
): EquipItem | null => {
  out.v = 0;
  let best: EquipItem | null = null;
  for (const it of cand) {
    const n = trunc(fitCount(env, body, count, it));
    let t = n * it.powerCons;
    if (n > 0) {
      const sub = { v: 0 };
      bestGenerators(env, body, cand, count - cells(it) * n, sub);
      t = sub.v + t;
    }
    if (out.v < t) {
      out.v = t;
      best = it;
    }
  }
  return best;
};

/** 00404be0 (count, body, race): the generator item that 00404a80 picks among the available class 3 items of the hull class that fit at least once. */
export const pickGenerator = (
  env: DesignEnv,
  count: number,
  body: BodyData,
  race: number,
  out: { v: number },
): EquipItem | null => {
  const cand: EquipItem[] = [];
  for (const it of env.items) {
    if (
      it.class === EQUIP_GENERATOR &&
      env.available(it, race) &&
      it.forClass === hullClass(body) &&
      trunc(fitCount(env, body, count, it)) > 0
    ) {
      cand.push(it);
    }
  }
  return bestGenerators(env, body, cand, count, out);
};

/** 004058c0 (body, race, list, extra): balance the power of the list by adding generators; true when the list is fine, false (new nodes dropped) when no generator helps. */
export const balancePower = (
  env: DesignEnv,
  body: BodyData,
  race: number,
  list: DesignList,
  extra: DesignList | null,
): boolean => {
  if (list.head === null) {
    return false;
  }
  for (let n: Node | null = list.head; n !== null; n = n.next) {
    n.flag = 1;
  }
  let total = 0;
  let sum = 0;
  for (let n: Node | null = list.head; n !== null; n = n.next) {
    sum += n.cost;
  }
  for (let n: Node | null = extra?.head ?? null; n !== null; n = n.next) {
    total += n.cost;
  }
  let this_ = tally1(body);
  total = total + sum;
  for (let n: Node | null = list.head; n !== null; n = n.next) {
    if (n.kind === 1) {
      this_ -= n.size;
    }
  }
  if (total > 0) {
    do {
      const out = { v: 0 };
      const gen = pickGenerator(env, this_, body, race, out);
      this_ = 0;
      let stop = gen === null;
      if (!stop) {
        const cost = insertItem(env, list, gen!, body);
        this_ = freeCells(env, list, body, 0);
        if (this_ < 1) {
          stop = true;
        } else {
          total = cost + total;
        }
      }
      if (stop) {
        if (total > 0) {
          removeUnflagged(list);
          return false;
        }
        break;
      }
    } while (total > 0);
  }
  return true;
};

/** 004061d0 (body, list, item, race, flag): add item and keep the design consistent; true = could not add (stop), false = added. */
export const tryAdd = (
  env: DesignEnv,
  body: BodyData,
  list: DesignList,
  item: EquipItem | null,
  race: number,
  flag: number,
): boolean => {
  if (item !== null) {
    insertItem(env, list, item, body);
    if (freeCells(env, list, body, flag) < 1) {
      removeItem(list, item);
      return true;
    }
    if (balancePower(env, body, race, list, null)) {
      return false;
    }
    removeItem(list, item);
  }
  return true;
};

const ofClass = (env: DesignEnv, cls: number): EquipItem[] => env.items.filter((e) => e.class === cls);

/** 00404d90 (body, race, limit): the engine with the best output per cell whose size does not exceed limit. */
export const pickEngine = (env: DesignEnv, body: BodyData, race: number, limit: number): EquipItem | null => {
  if (isStationaryHull(body.typeNo)) {
    return null;
  }
  let best: EquipItem | null = null;
  let bestRatio = 0;
  for (const it of ofClass(env, EQUIP_ENGINE)) {
    if (env.available(it, race) && it.forClass === hullClass(body)) {
      const size = cells(it);
      const ratio = (it.output as number) / size;
      if (bestRatio < ratio && (size - limit === 0 || size < limit)) {
        bestRatio = ratio;
        best = it;
      }
    }
  }
  return best;
};

/** 00404ff0 (count, body, race): the fuel special (kind 2) with the best capacity * fit count per power use. */
export const pickFuel = (env: DesignEnv, count: number, body: BodyData, race: number): EquipItem | null => {
  if (isStationaryHull(body.typeNo)) {
    return null;
  }
  let best: EquipItem | null = null;
  let bestV = 0;
  for (const it of ofClass(env, EQUIP_SPECIAL)) {
    if (it.kind === SPECIAL_FUEL && env.available(it, race) && it.forClass === hullClass(body)) {
      let v = it.value as number;
      v = fitCount(env, body, count, it) * v;
      if (it.powerCons < 0) {
        v = v / -it.powerCons;
      }
      if (bestV < v) {
        best = it;
        bestV = v;
      }
    }
  }
  return best;
};

/** 00404920 (body, race, count): the hangar special (kind 0) with the largest capacity that fits count cells. */
export const pickHangar = (env: DesignEnv, body: BodyData, race: number, count: number): EquipItem | null => {
  let best: EquipItem | null = null;
  let bestV = 0;
  for (const it of ofClass(env, EQUIP_SPECIAL)) {
    if (it.kind !== SPECIAL_HANGAR || !env.available(it, race) || it.forClass !== hullClass(body)) {
      continue;
    }
    const v = trunc(it.value as number);
    if (bestV < v && fitsCount(count, body, it, env.fit(body, it))) {
      bestV = v;
      best = it;
    }
  }
  return best;
};

/** 00404ea0 (body, race, count): the scanner special (kind 1) with the largest range that fits count cells. */
export const pickScanner = (env: DesignEnv, body: BodyData, race: number, count: number): EquipItem | null => {
  let best: EquipItem | null = null;
  let bestV = 0;
  for (const it of ofClass(env, EQUIP_SPECIAL)) {
    if (it.kind !== SPECIAL_SCANNER || !env.available(it, race) || it.forClass !== hullClass(body)) {
      continue;
    }
    const v = it.value as number;
    if (bestV < v && fitsCount(count, body, it, env.fit(body, it))) {
      bestV = v;
      best = it;
    }
  }
  return best;
};

const firstSpecial = (env: DesignEnv, kind: number, forClass: number): EquipItem | null =>
  env.items.find((it) => it.class === EQUIP_SPECIAL && it.kind === kind && it.forClass === forClass) ?? null;
/** 004053c0 (forClass): the colony module special. */
export const pickColony = (env: DesignEnv, forClass: number): EquipItem | null =>
  firstSpecial(env, SPECIAL_COLONY, forClass);
/** 00405320 (forClass): the descent module special. */
export const pickDescent = (env: DesignEnv, forClass: number): EquipItem | null =>
  firstSpecial(env, SPECIAL_DESCENT, forClass);

/** 004059a0 (race): the cheapest-to-run impulse weapon of hull class 1 (min trunc(-powerCons)). */
export const pickCheapImpulse = (env: DesignEnv, race: number): EquipItem | null => {
  let best: EquipItem | null = null;
  let bestV = Infinity;
  for (const it of env.items) {
    if (it.class === EQUIP_WEAPON && it.kind === WEAPON_IMPULSE && it.forClass === 1 && env.available(it, race)) {
      const v = trunc(-it.powerCons);
      if (v < bestV) {
        bestV = v;
        best = it;
      }
    }
  }
  return best;
};

/** 00406020 (body, list, race, maxSize): the shield with the best damage capacity per cell per cost that still fits (list unchanged). */
export const pickShield = (
  env: DesignEnv,
  body: BodyData,
  list: DesignList,
  race: number,
  maxSize: number,
): EquipItem | null => {
  let best = 0;
  let result: EquipItem | null = null;
  for (const it of ofClass(env, EQUIP_SHIELD)) {
    if (!env.available(it, race) || it.forClass !== hullClass(body)) {
      continue;
    }
    const per = Math.floor((it.damageCapacity as number) / cells(it)); // uint / uint
    const ratio = per / ((it.rocketsPass as number) + 1e-5);
    if (best < ratio && (maxSize === -1 || trunc(it.resReq[5]) <= maxSize)) {
      insertItem(env, list, it, body);
      const r = freeCells(env, list, body, 0);
      if (r > 0) {
        best = ratio;
        result = it;
      }
      removeItem(list, it);
    }
  }
  return result;
};

/** 00405160 (race, forClass, pow, acaf, maxWeight): best rocket launcher (weapon kind 100) of the hull class by damage per weight. */
export const pickRocket = (
  env: DesignEnv,
  race: number,
  forClass: number,
  pow: boolean,
  acaf: boolean,
  maxWeight: number,
): EquipItem | null => {
  let best = -1;
  let result: EquipItem | null = null;
  for (const it of env.items) {
    if (
      it.class !== EQUIP_WEAPON ||
      it.kind !== WEAPON_ROCKET ||
      it.forClass !== forClass ||
      !env.available(it, race)
    ) {
      continue;
    }
    const w = trunc(it.weight);
    if (!(w <= maxWeight)) {
      continue;
    }
    let dmg = it.damage as number;
    if ((it.components as number) > 1) {
      dmg = (it.damage2 as number) * (it.components as number);
    }
    let v = trunc(maxWeight / w) * dmg;
    if (acaf) {
      v = (trunc(((it.acaf ?? 0) * 4) / 100) + 1) * v;
    }
    const base = v;
    if (!pow) {
      v = (v * (it.speed as number)) / (it.reload as number);
      if (!acaf && it.behType !== 1) {
        v = v / 1000;
      }
    } else {
      v = Math.pow(it.range as number, 1.4) * base;
    }
    if (best < v) {
      best = v;
      result = it;
    }
  }
  return result;
};

/** Picks one of the three best weapons by a random draw weighted by score; a missing best falls back to the next one (mode 2: to the third). */
const chooseAmongBest = (
  env: DesignEnv,
  score: number[],
  item: (EquipItem | null)[],
  count: number[],
  draw: () => number,
  out: { count: number },
): EquipItem | null => {
  let c1 = count[1];
  let s1 = score[1];
  if (item[1] === null) {
    item[1] = item[2];
    c1 = count[2];
    s1 = score[2];
  }
  let c0 = count[0];
  if (item[0] === null) {
    item[0] = item[1];
    c0 = c1;
    score[0] = s1;
    if (env.mode === 2) {
      score[0] = score[2];
      item[0] = item[2];
      c0 = count[2];
    }
    if (item[0] === null) {
      out.count = 0;
      return null;
    }
  }
  const s12 = s1 + score[0];
  const d = ((score[2] + s12) * (draw() % 1000)) / 1000;
  if (d < score[0]) {
    out.count = c0;
    return item[0];
  }
  if (d < s12) {
    out.count = c1;
    return item[1];
  }
  out.count = count[2];
  return item[2];
};
/** The worth of `n` of a weapon under the weapon flags (damage x count, scaled by reload, range, speed). */
const weaponScore = (it: EquipItem, n: number, flags: WeaponTraits): number => {
  const dmg = it.damage as number;
  const comps = it.components as number;
  let f: number;
  if (!flags.has("damage2")) {
    f = imul(dmg, n);
  } else if (comps < 2 || (it.damage2 as number) < 1) {
    f = imul(dmg, n);
  } else {
    f = imul(it.damage2 as number, n);
    if (flags.has("speed") || flags.has("reload2")) {
      f *= 20;
    }
  }
  if (flags.has("pierce") && it.behType === 5) {
    f = imul(imul(dmg, n), 10);
    if (flags.has("speed") || flags.has("reload2")) {
      f *= 20;
    }
  }
  if (flags.has("acaf")) {
    f = (trunc(((it.acaf ?? 0) * 4) / 100) + 1) * f;
  }
  if (comps > 1) {
    f *= comps;
  }
  if (flags.has("reload2")) {
    f = (f * 100) / (it.reload as number);
  }
  f = f / (it.reload as number);
  let s = !flags.has("rangePow") ? f * (it.range as number) : Math.pow(it.range as number, 1.4) * f;
  if (flags.has("speed")) {
    s *= it.speed as number;
  }
  return s;
};
/** Keeps the three best candidates sorted ascending by score: a new one pushes out the lowest it beats. */
const insertTopThree = (
  score: number[],
  item: (EquipItem | null)[],
  count: number[],
  s: number,
  it: EquipItem,
  n: number,
): void => {
  let i = 0;
  while (i < 3 && !(s < score[i])) {
    i++;
  }
  const k = i - 1;
  for (let j = 0; j < k; j++) {
    score[j] = score[j + 1];
    item[j] = item[j + 1];
    count[j] = count[j + 1];
  }
  if (k >= 0) {
    score[k] = s;
    item[k] = it;
    count[k] = n;
  }
};
/** 00405a90 (slot, race, flags, budget): pick a weapon for a turret slot. slot = { forClass: +0x78, capacity: +0xc8 (double) }. Returns the item and the count that fits ({count}); draws one rand() (via draw) when it chooses among the three best. the rocket flag -> 00405160. */
export const pickWeapon = (
  env: DesignEnv,
  slot: { forClass: number; capacity: number },
  race: number,
  flags: WeaponTraits,
  budget: number,
  draw: () => number,
  out: { count: number },
): EquipItem | null => {
  const capacity = trunc(slot.capacity);
  if (flags.has("rocket")) {
    const it = pickRocket(env, race, slot.forClass, flags.has("rangePow"), flags.has("acaf"), capacity);
    out.count = it ? trunc(capacity / trunc(it.weight)) : 0;
    return it;
  }
  const laserOnly = flags.has("laserOnly");
  const score: number[] = [0, 0, 0];
  const item: (EquipItem | null)[] = [null, null, null];
  const count: number[] = [0, 0, 0];
  for (const it of env.items) {
    if (it.class !== EQUIP_WEAPON) {
      continue;
    }
    if (laserOnly ? it.kind !== WEAPON_LASER : it.kind !== WEAPON_IMPULSE) {
      continue;
    }
    if (it.forClass !== slot.forClass || !env.available(it, race)) {
      continue;
    }
    let n = trunc(capacity / trunc(it.weight));
    const s = weaponScore(it, n, flags);
    let w = n * it.powerCons;
    while (budget < -w) {
      n--;
      w = n * it.powerCons;
    }
    if (n > 0) {
      insertTopThree(score, item, count, s, it, n);
    }
  }
  return chooseAmongBest(env, score, item, count, draw, out);
};
