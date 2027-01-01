// 00406240 create_ship_design: the AI ship designer (module c01 / designs). 1:1 port; rand() draws happen in the native order.
//   __fastcall g_00406240(ECX = type 0..6, EDX = code (flag bits), stack: size 0..10, race, range)
// Types: 0 fighter, 1 colony, 2 scout?, 3 defender, 4 carrier, 5 assault, 6 landing (PTR_DAT_004e21a8 = F Cl S D C A I).
// Code bits: 1 rocket weapons, 2 engines first, 4 shield, 8 turrets before hangars (carrier), 0x10 weapon damage2, 0x20 reload, 0x40 pierce, 0x80 scanner, 0x200 budget x4.
// Native names: local_2c = list, local_44 = turret list, local_38 = work body (the race 6 body of the same size, or the body when it is large), local_60 = body.
import {
  EQUIP_ARMOUR,
  EQUIP_ENGINE,
  EQUIP_SHIELD,
  EQUIP_SPECIAL,
  EQUIP_WEAPON,
  SPECIAL_FUEL,
  SPECIAL_HANGAR,
  SPECIAL_COLONY,
  SPECIAL_SATELLITE_BAY,
  SPECIAL_DESCENT,
  SPECIAL_SCANNER,
  WEAPON_ROCKET,
  WEAPON_TURRET,
  WEAPON_LASER,
  findEquip,
  type EquipItem,
} from "./equip";
import { BODY_TABLE, type BodyData } from "./bodyTable";
import {
  balancePower,
  freeCells,
  freeEngineCells,
  insertItem,
  mergeInto,
  pickCheapImpulse,
  pickColony,
  pickDescent,
  pickEngine,
  pickFuel,
  pickGenerator,
  pickHangar,
  pickScanner,
  pickShield,
  pickWeapon,
  removeItem,
  tryAdd,
  type DesignEnv,
  type DesignList,
  type Node,
} from "./designList";
import { cellKind } from "./fitmap";
import type { DesignTrait, DesignTraits, WeaponTrait, WeaponTraits } from "./designFlags";

const trunc = Math.trunc;

/** What 00406240 needs besides the item catalogue (DesignEnv). */
const floatBits = (v: number): number => {
  const b = new DataView(new ArrayBuffer(4));
  b.setFloat32(0, v);
  return b.getInt32(0);
};

export type CreateEnv = DesignEnv & {
  /** rand(): raw 15 bit value, the native libc call. */
  rand: () => number;
  /** Emulate the native PORT's bug in 00406240: the C port feeds the float BITS of rand() (RT_I on a float local) into the percent test, so the percent rolls almost never hit. The original exe (asm 0x4073ee..) uses the integer value. Only the fixture tests set this. */
  portFloatBitsQuirk?: boolean;
  /** DAT_00608c95[race * 0x38]: the empire exists. */
  alive: (race: number) => boolean;
  /** 00431620(1000, &min, &max, race, 0): { min, max } time to produce 1000 units over the race's planets. */
  buildTime: (race: number) => { min: number; max: number };
  /** DAT_00501328[race * 11 + typeNo]: the design generation counter of the body (name suffix G%d, record +0xf4). */
  generation: (bodyIndex: number) => number;
  /** DAT_005b4050++: the design id (+0x40). */
  nextId: () => number;
  /** 00422350(race): the race name part of a design name. */
  raceName: (race: number) => string;
  /** Custom difficulty: the design mode of one race; unset = `mode` for every race. */
  modeOf?: (race: number) => number;
  /** NOT NATIVE: the fuel volume to fit in fuel cells at least (the tanks set the range, toShipDesign); unset = the native amount by size (FUEL). */
  fuelNeed?: number;
  log?: (msg: string) => void;
};

/** One entry of the design slot table (0x18 bytes, built by 00403c90). */
export type DesignSlot = {
  closest: number; // +0x00 byte: index of the nearest body turret slot of the same layer
  damage: number; // +0x02 short, weapon +0xb4
  damage2: number; // +0x04 short, weapon +0xc4
  range: number; // +0x06 short, weapon +0xb0 raised by the turret item +0xd4 percent
  range2: number; // +0x08 short, weapon +0xc0
  weapon: EquipItem; // +0x0c
  speed: number; // +0x10 short, weapon +0xbc raised by the same percent
  arcA: number; // +0x12 byte
  kindByte: number; // +0x13 byte, weapon +0xdc
  reload: number; // +0x14 short, weapon +0xb8 (min 1 for a one-shot laser)
  count: number; // +0x16 byte, weapons in the turret
  arcB: number; // +0x17 byte
};

/** The design record Ship_Design (0xf8 bytes) as far as the AI and the trace read it. */
export type DesignRecord = {
  id: number; // +0x40
  name: string; // +0x04
  kind: number; // +0x28 = design type
  bodyIndex: number; // race * 11 + typeNo of the body (+0x74)
  body: BodyData;
  range: number; // +0x2c
  f30: number; // +0x30
  colonyModules: number; // +0x34 byte
  descentModules: number; // +0x35 byte
  scannerRange: number; // +0x3c
  f44: number; // +0x44
  health: number; // +0x48
  shields: number; // +0x4c
  shieldInterval: number; // +0x50
  shieldReload: number; // +0x54
  shieldPass: number; // +0x58 float
  f5c: number; // +0x5c
  satelliteBays: number;
  hangarLimit: number; // +0x60
  weight: number; // +0x68 double
  slotCount: number; // +0x7c
  slots: DesignSlot[]; // +0x80
  capacity: number; // +0xac
  attack: number; // +0xb0 double
  defence: number; // +0xb8 double
  costs: number[]; // +0xc0 .. +0xe8, six doubles
  generation: number; // +0xf4
  items: EquipItem[]; // the final item list, head first (not a native field)
};

/** The class items of 0041b590 (table DAT_00509718 + class * 0x10) and the default armour (DAT_00509754 + class * 4). */
const CLASS_ITEMS: EquipItem[][] = [];
const DEFAULT_ARMOUR: EquipItem[] = [];
const classItems = (cls: number): EquipItem[] => {
  if (!CLASS_ITEMS[cls]) {
    const names =
      cls === 1
        ? ["Light lug", "Medium lug", "Heavy lug", "Class 1 turret"]
        : ["Class 1 turret", "Class 2 turret", "Class 3 turret", "Class 4 turret"];
    CLASS_ITEMS[cls] = names.map((n) => findEquip(EQUIP_WEAPON, n, cls) as EquipItem);
  }
  return CLASS_ITEMS[cls];
};
const defaultArmour = (cls: number): EquipItem =>
  (DEFAULT_ARMOUR[cls] ??= findEquip(EQUIP_ARMOUR, "Alluminium armour", cls) as EquipItem);

/** Static tables of Remember.exe .data, size index 0..10. DAT_004e211c is read as int32 at +4 * size over a region that overlaps DAT_004e2138, hence the raw bytes. */
const DATA_4E211C = [80, 100, 100, 900, 400, 700, 100, 0, 50463233, 3, 16843009]; // ints at 0x4e211c + 4 * size (sizes 7.. read the bytes of the next tables)
const HANGARS = [0, 0, 0, 0, 1, 2, 2, 3, 3, 0, 0]; // DAT_004e2138 bytes: hangar count of a carrier
const ENGINES = [1, 1, 1, 1, 1, 2, 3, 4, 5, 0, 0]; // DAT_004e2144 bytes: engine count
const FUEL = [0, 0, 0, 0, 3000, 5000, 7000, 8000, 9000, 0, 0]; // DAT_004e2150 doubles: fuel to carry
const SHIELD_TRIES = [0, 1, 1, 1, 1, 1, 2, 2, 3, 5, 1]; // DAT_004e21c4 ints
const TYPE_LETTER = ["F", "Cl", "S", "D", "C", "A", "I"]; // PTR_DAT_004e21a8

const costSum = (list: DesignList): number => {
  let s = 0;
  for (let n = list.head; n !== null; n = n.next) {
    s += n.cost;
  }
  return s;
};
/** The cells of kind 1 items subtracted from the hull capacity (the block before every generator pick). */
const cellsLeft = (list: DesignList, w: BodyData): number => {
  let c = w.tallies[1];
  for (let n = list.head; n !== null; n = n.next) {
    if (n.kind === 1) {
      c -= n.size;
    }
  }
  return c;
};
const insert = (env: DesignEnv, list: DesignList, item: EquipItem | null, w: BodyData): number =>
  item === null ? 0 : insertItem(env, list, item, w);

/** Everything the build steps of one design share (the locals of native 00404be0). `traits` is mutable: the turret loop and the defender case add flags. */
type DesignBase = {
  env: CreateEnv;
  type: number;
  traits: Set<DesignTrait>; // mutable: the turret loop and the defender case add traits (native `code` bits)
  size: number;
  race: number;
  body: BodyData; // the race's own body of the size
  w: BodyData; // work body (local_38)
  L: DesignList;
  budget: number; // local_68
};
type DesignBuild = DesignBase & { slotItems: SlotItems };
/** The class items turrets are built around, by slot kind. */
type SlotItems = {
  item88: EquipItem;
  itemHi90: EquipItem;
  itemHi80: EquipItem;
  itemA8: EquipItem;
};

const slotItemFor = (s: SlotItems, kind: number): EquipItem => {
  if (kind === 0 || kind === 7) {
    return s.item88;
  }
  if (kind === 1 || kind === 5) {
    return s.itemHi80;
  }
  if (kind === 2 || kind === 6) {
    return s.itemHi90;
  }
  return s.itemA8;
};

/** The best available class item from index `from` down to `to`, else the base one. */
const classSlotItems = (env: CreateEnv, cls: number, race: number): SlotItems => {
  const items = classItems(cls);
  const first = (from: number, to: number): EquipItem => {
    for (let i = from; i >= to; i--) {
      if (env.available(items[i], race)) {
        return items[i];
      }
    }
    return items[0];
  };
  return {
    item88: first(3, 1),
    itemHi90: first(2, 1),
    itemHi80: first(1, 1),
    itemA8: items[0],
  };
};

/** (int)(rand * 100.0 / 32767.0) */
const percentRoll = (env: CreateEnv): number => {
  const r = env.rand();
  return trunc(((env.portFloatBitsQuirk ? floatBits(r) : r) * 100) / 32767);
};
const weaponSlotKey = (item: EquipItem) => ({
  forClass: item.forClass,
  capacity: item.weightCapacity ?? 0,
});

/** The first items of the list: colony module, hangars or descent module by type, then engines, fuel, scanner and generators. */
const addBaseParts = (d: DesignBase): void => {
  const { env, type, traits, size, race, w, L } = d;
  const cls = d.body.class;
  const small = size < 4; // local_25 before it is reused
  if (type === 1) {
    if (!small) {
      insert(env, L, pickColony(env, cls), w);
    }
  } else if (type === 4) {
    if (!small) {
      const h = pickHangar(env, w, race, w.tallies[1]);
      if (h !== null) {
        for (let i = 0; i < HANGARS[size]; i++) {
          insertItem(env, L, h, w);
        }
      }
    }
  } else if (type === 6 && !small) {
    insert(env, L, pickDescent(env, cls), w);
  }
  if (size <= 8) {
    const eng = pickEngine(env, w, race, w.tallies[2]);
    for (let i = 0; i < ENGINES[size]; i++) {
      insert(env, L, eng, w);
    }
    if (!small) {
      const fuel = pickFuel(env, w.tallies[1], w, race);
      if (fuel !== null) {
        let left = FUEL[size];
        for (; left > 0; left -= fuel.value as number) {
          insertItem(env, L, fuel, w);
        }
        // not native: more cells up to env.fuelNeed, while the hull has free cells for them
        for (left += (env.fuelNeed ?? 0) - FUEL[size]; left > 0; left -= fuel.value as number) {
          insertItem(env, L, fuel, w);
          if (freeCells(env, L, w, 0) < 1) {
            removeItem(L, fuel);
            break;
          }
        }
      }
    }
  }
  if (traits.has("scanner")) {
    insert(env, L, pickScanner(env, w, race, w.tallies[1]), w);
  }
  const g = pickGenerator(env, w.tallies[1], w, race, { v: 0 });
  let sum = costSum(L);
  if (0 < sum && g !== null) {
    do {
      sum = insertItem(env, L, g, w) + sum;
    } while (0 < sum);
  }
};

const shieldLoop = (d: DesignBuild): void => {
  const { env, w, L, race } = d;
  let stop = false;
  for (let i = 0; i < SHIELD_TRIES[d.size] && !stop; i++) {
    stop = tryAdd(env, w, L, pickShield(env, w, L, race, -1), race, 0);
  }
};
const engineLoop = (d: DesignBuild): void => {
  const { env, w, L, race } = d;
  let stop: boolean;
  do {
    stop = tryAdd(env, w, L, pickEngine(env, w, race, freeEngineCells(env, L, w)), race, 1);
  } while (!stop);
};
const shieldBudget = (d: DesignBuild): number => {
  let b = d.budget;
  for (let n = d.L.head; n !== null; n = n.next) {
    b -= trunc(n.item.resReq[5]);
  }
  return b < 0 ? 0 : b;
};
/** The power left after the list: the starting power balance for a turret loop. */
const powerLeft = (d: DesignBuild): { dv: number; gout: { v: number }; g: EquipItem | null; neg: number } => {
  const sum = costSum(d.L);
  const gout = { v: 0 };
  const g = pickGenerator(d.env, cellsLeft(d.L, d.w), d.w, d.race, gout);
  return { dv: -sum, gout, g, neg: -sum };
};
/** The starting power of a turret loop: the power left plus what the generator adds. */
const turretStartPower = (d: DesignBuild): number => {
  const p = powerLeft(d);
  return p.g !== null ? p.gout.v + p.dv : p.dv;
};

/** Weapon flags of one turret slot for a fighter (case 0). */
const fighterWeaponFlags = (traits: DesignTraits, slotIndex: number): WeaponTraits => {
  const f = new Set<WeaponTrait>();
  if (traits.has("damage2") && slotIndex > 0) {
    f.add("rocket");
  }
  if (!traits.has("shield") || traits.has("reload")) {
    f.add("speed");
  } else {
    f.add("rangePow").add("acaf");
  }
  return f;
};
/** Weapon flags of one turret slot for defenders, carriers and cruisers (cases 3, 4, 5); consumes the RNG rolls in native order. */
const shipWeaponFlags = (
  env: CreateEnv,
  kindCase: 3 | 4 | 5,
  traits: DesignTraits,
  slotIndex: number,
  retry: boolean,
): WeaponTraits => {
  const thrA = kindCase === 4 ? 0x3c : 0x1e;
  const f = new Set<WeaponTrait>();
  const reload = traits.has("reload");
  const damage2 = traits.has("damage2"); // local_74
  if (damage2) {
    let set = false;
    if (!retry) {
      if (slotIndex > 0) {
        const p = percentRoll(env);
        if (p < 100 && p < thrA) {
          set = true;
        }
      }
    } else {
      set = true;
    }
    if (set) {
      f.add("rocket");
      if (!reload) {
        f.add("rangePow");
      }
    }
  }
  const pierce = traits.has("pierce");
  if (!pierce) {
    const p = percentRoll(env);
    if (p < 100) {
      let thr;
      if (!reload) {
        thr = kindCase === 3 ? 0x14 : 10;
      } else {
        thr = kindCase === 3 ? 0x1e : 0x14;
      }
      if (p < thr) {
        f.add("laserOnly");
      }
    }
  } else {
    const p = percentRoll(env);
    if (p < 100 && p < (kindCase === 3 ? 0x3c : 0x28)) {
      f.add("laserOnly");
    }
    f.add("reload2");
  }
  if (!reload) {
    if (kindCase === 3) {
      if (!pierce) {
        f.add("rangePow").add("acaf");
      }
    } else if (kindCase === 4) {
      if (!pierce) {
        const p = percentRoll(env);
        if (p < 100 && p < 0x50) {
          f.add("rangePow").add("acaf");
        }
      }
    } else {
      if (!pierce) {
        const p = percentRoll(env);
        if (p < 100 && p < 0x50) {
          f.add("rangePow");
        }
      }
      f.add("acaf");
    }
  } else {
    f.add("damage2");
    const p = percentRoll(env);
    if (p < 100 && p < 0x28) {
      f.add("pierce");
    }
    f.add("speed");
  }
  return f;
};

/** The turret loop of cases 0, 3, 4, 5 (flag rules differ per case): one turret slot after another, each with its weapons. */
const turretLoop = (d: DesignBuild, kindCase: 0 | 3 | 4 | 5, start: number): DesignList => {
  const { env, w, race } = d;
  const tl: DesignList = { head: null };
  let dv = start;
  let retry = false; // local_25 (cases 3, 4, 5)
  const slots = d.body.slots;
  let i = 0;
  while (i < slots.length) {
    const it = slotItemFor(d.slotItems, slots[i].b);
    const bud = dv + it.powerCons; // local_58
    if (bud <= 0) {
      break;
    }
    const damage2 = d.traits.has("damage2"); // local_74
    const f = kindCase === 0 ? fighterWeaponFlags(d.traits, i) : shipWeaponFlags(env, kindCase, d.traits, i, retry);
    const out = { count: 0 };
    const wpn = pickWeapon(env, weaponSlotKey(it), race, f, bud, () => env.rand(), out);
    if (wpn === null) {
      if (damage2) {
        break;
      }
      d.traits.add("damage2");
      dv = bud - it.powerCons;
      retry = true;
      continue; // the same slot again
    }
    insertItem(env, tl, it, w);
    dv = bud;
    for (let c = out.count; c > 0; c--) {
      insertItem(env, tl, wpn, w);
      dv = wpn.powerCons + dv;
    }
    i++;
  }
  return tl;
};

/** Tries one more shield: true when it fits and the power still balances (else it is taken back out). */
const addShieldIfFits = (d: DesignBuild, sh: EquipItem): boolean => {
  insertItem(d.env, d.L, sh, d.w);
  if (freeCells(d.env, d.L, d.w, 0) < 1) {
    removeItem(d.L, sh);
    return false;
  }
  if (!balancePower(d.env, d.w, d.race, d.L, null)) {
    removeItem(d.L, sh);
    return false;
  }
  return true;
};

/** The engine / shield tail of cases 3, 4, 5. */
const engineShieldTail = (d: DesignBuild): void => {
  const { env, w, L, race } = d;
  const enginesFirst = d.traits.has("enginesFirst"); // local_3c
  for (;;) {
    let engineAdded = false; // local_25 == 0
    const e = pickEngine(env, w, race, freeEngineCells(env, L, w));
    if (e !== null) {
      insertItem(env, L, e, w);
      if (freeCells(env, L, w, 1) < 1) {
        removeItem(L, e);
      } else if (balancePower(env, w, race, L, null)) {
        engineAdded = true;
      } else {
        removeItem(L, e);
      }
    }
    let cont = engineAdded;
    if (!(enginesFirst && !d.traits.has("shield")) && !d.traits.has("rocket")) {
      const sh = pickShield(env, w, L, race, shieldBudget(d));
      cont = sh !== null && addShieldIfFits(d, sh);
      cont = cont || engineAdded;
    }
    if (!cont) {
      return;
    }
  }
};

/** Type 0: fighter. */
const buildFighter = (d: DesignBuild): void => {
  const { env, w, L, race } = d;
  const itemA8 = d.slotItems.itemA8;
  const cheap = pickCheapImpulse(env, race);
  insert(env, L, cheap, w);
  insertItem(env, L, itemA8, w);
  balancePower(env, w, race, L, null);
  engineLoop(d);
  if (d.traits.has("shield")) {
    shieldLoop(d);
  }
  removeItem(L, itemA8);
  if (cheap !== null) {
    removeItem(L, cheap);
  }
  const tl = turretLoop(d, 0, turretStartPower(d));
  if (tl.head === null) {
    env.log?.("No Weapon in Fighter design!\n");
    insert(env, L, cheap, w);
    insertItem(env, L, itemA8, w);
  } else {
    balancePower(env, w, race, L, tl);
    mergeInto(env, L, tl, w);
  }
  if (!d.traits.has("rocket") && !d.traits.has("enginesFirst")) {
    for (;;) {
      const sh = pickShield(env, w, L, race, shieldBudget(d));
      if (sh === null || !addShieldIfFits(d, sh)) {
        break;
      }
    }
  }
};

/** Type 3: defender. */
const buildDefender = (d: DesignBuild, name: string): void => {
  const { env, w, L, race } = d;
  if (d.traits.has("shield")) {
    shieldLoop(d);
  }
  const dv = turretStartPower(d);
  env.log?.(` design defender ${name}, turCount ${d.body.slots.length}\n`);
  const tl = turretLoop(d, 3, dv);
  if (tl.head !== null) {
    balancePower(env, w, race, L, tl);
    mergeInto(env, L, tl, w);
  }
  d.traits.add("shield");
  engineShieldTail(d);
};

/** Turret section of carriers (4) and cruisers (5): the loop, then its items go into the list. */
const addCarrierTurrets = (d: DesignBuild, kindCase: 4 | 5): void => {
  const { env, w, L, race } = d;
  const tl = turretLoop(d, kindCase, turretStartPower(d));
  if (tl.head === null) {
    return;
  }
  balancePower(env, w, race, L, tl);
  if (kindCase === 4) {
    for (let n: Node | null = tl.head; n !== null; n = n.next) {
      insertItem(env, L, n.item, w);
    }
  } else {
    mergeInto(env, L, tl, w);
  }
};
/** Adds hangars while they fit (one pass of the carrier loop; `unlimited` = the last pass has no count limit). */
const addHangars = (d: DesignBuild, unlimited: boolean): void => {
  const { env, w, L, race } = d;
  let n = HANGARS[d.size];
  let added: boolean;
  do {
    const h = pickHangar(env, w, race, w.tallies[1]);
    added = false;
    if (h !== null) {
      insertItem(env, L, h, w);
      if (freeCells(env, L, w, 0) < 1) {
        removeItem(L, h);
      } else if (balancePower(env, w, race, L, null)) {
        added = true;
      } else {
        removeItem(L, h);
      }
    }
    n--;
  } while ((unlimited || n > 0) && added);
};
/** Types 4 (carrier) and 5 (cruiser). */
const buildCarrierOrCruiser = (d: DesignBuild, kindCase: 4 | 5): void => {
  if (d.traits.has("enginesFirst")) {
    engineLoop(d);
  }
  if (d.traits.has("shield")) {
    shieldLoop(d);
  }
  if (kindCase === 5) {
    addCarrierTurrets(d, 5);
  } else {
    for (let pass = 0; pass < 3; pass++) {
      let addsHangars;
      if (pass === 0) {
        addsHangars = !d.traits.has("turretsFirst");
      } else if (pass === 1) {
        addsHangars = d.traits.has("turretsFirst");
      } else {
        addsHangars = true;
      }
      if (addsHangars) {
        addHangars(d, pass === 2);
      } else {
        addCarrierTurrets(d, 4);
      }
    }
  }
  engineShieldTail(d);
};

/** Types 1, 2, 6 (LAB_00406749): engines and fuel until nothing more fits. */
const buildUtility = (d: DesignBuild): void => {
  const { env, w, L, race } = d;
  let stop: boolean;
  do {
    stop = true;
    const e = pickEngine(env, w, race, freeEngineCells(env, L, w));
    if (e !== null) {
      insertItem(env, L, e, w);
      if (freeCells(env, L, w, 1) < 1 || !balancePower(env, w, race, L, null)) {
        removeItem(L, e);
      } else {
        stop = false;
      }
    }
    const f = pickFuel(env, w.tallies[1], w, race);
    if (f !== null) {
      insertItem(env, L, f, w);
      if (freeCells(env, L, w, 0) > 0 && balancePower(env, w, race, L, null)) {
        stop = false; // goto LAB_00406749: run the body again without testing the loop condition
        continue;
      }
      removeItem(L, f);
    }
  } while (!stop);
};

/** The armour step at the end of every design (switchD_004066fc_default). */
const addArmour = (d: DesignBuild): void => {
  const { env, w, L, race } = d;
  const p = powerLeft(d);
  const fv = p.g === null ? p.dv : p.gout.v + p.dv;
  const armour = pickArmour(env, w, race, d.traits.has("enginesFirst") ? 1 : 0, p.neg, fv);
  if (armour === null) {
    return;
  }
  const tl: DesignList = { head: null };
  insertItem(env, tl, armour, w);
  if (tl.head !== null) {
    tl.head.cost = w.tallies[0] * tl.head.cost;
  }
  balancePower(env, w, race, L, tl);
  for (let n: Node | null = tl.head; n !== null; n = n.next) {
    insertItem(env, L, n.item, w);
  }
};

/** createDesign: returns the record, or null when the race has no body of that size (return 0). Throws "Cannot create design for dead race". */
export const createDesign = (
  envIn: CreateEnv,
  type: number,
  traitsIn: DesignTraits,
  sizeIn: number,
  race: number,
  range: number,
): DesignRecord | null => {
  const env = envIn.modeOf ? { ...envIn, mode: envIn.modeOf(race) } : envIn; // custom difficulty: the race's own design mode
  if (!env.alive(race)) {
    throw new Error("Cannot create design for dead race");
  }
  const size = Math.min(10, Math.max(0, sizeIn));
  const body = BODY_TABLE[race * 11 + size];
  if (!body) {
    return null;
  }
  const cls = body.class; // local_84
  // work body: the race 6 body of the size, unless the body is big (tally1 > 0x6e)
  const w: BodyData = body.tallies[1] > 0x6e ? body : (BODY_TABLE[6 * 11 + size] as BodyData); // local_38
  const gen = env.generation(race * 11 + size);
  const id = env.nextId();
  const name = `${env.raceName(race).replace(/-?$/, "-")}${TYPE_LETTER[type]}G${gen}`;
  const { min } = env.buildTime(race);
  let budget = trunc((DATA_4E211C[size] * 10000) / min);
  if (traitsIn.has("bigBudget")) {
    budget = (budget * 4) | 0;
  }
  const base: DesignBase = {
    env,
    type,
    traits: new Set(traitsIn),
    size,
    race,
    body,
    w,
    L: { head: null },
    budget,
  };
  addBaseParts(base);
  const d: DesignBuild = Object.assign(base, {
    slotItems: classSlotItems(env, cls, race),
  }); // native picks the class items after the base parts
  if (type === 0) {
    buildFighter(d);
  } else if (type === 3) {
    buildDefender(d, name);
  } else if (type === 4 || type === 5) {
    buildCarrierOrCruiser(d, type);
  } else {
    buildUtility(d);
  }
  addArmour(d);
  return buildRecord(env, {
    type,
    id,
    name,
    race,
    size,
    body,
    w,
    L: d.L,
    range,
    large: size > 8,
    cls,
    budgetEngines: 0,
    gen,
  });
};

/** 00404650 (body, race, flag, a, b): the armour with the best damage capacity (per weight when flag), the class default when none is better. Native quirk: dVar1 is divided by every candidate's weight cumulatively. */
export const pickArmour = (
  env: DesignEnv,
  w: BodyData,
  race: number,
  flag: number,
  a: number,
  b: number,
): EquipItem | null => {
  const cls = w.class;
  let best = defaultArmour(cls);
  let d = best.damageCapacity as number;
  if (flag !== 0) {
    d = d / best.weight;
  }
  for (const it of env.items) {
    if (it.class !== EQUIP_ARMOUR || !env.available(it, race)) {
      continue;
    }
    if (
      it.powerCons === 0 ||
      (-(w.tallies[0] * it.powerCons) <= b && (flag === 0 || -(w.tallies[0] * it.powerCons) <= a))
    ) {
      if (it.forClass === cls) {
        if (flag !== 0) {
          d = d / it.weight;
        }
        if (d < (it.damageCapacity as number)) {
          best = it;
        }
      }
    }
  }
  return best;
};

export type BuildArgs = {
  type: number;
  id: number;
  name: string;
  race: number;
  size: number;
  body: BodyData;
  w: BodyData;
  L: DesignList;
  range: number;
  large: boolean;
  cls: number;
  budgetEngines: number;
  gen: number;
  /** Where the i-th turret mount of the list sits (x, y, deck); the AI's lists use the hull's turret slots, a player's design its own positions. */ mountSpots?: {
    x: number;
    y: number;
    a: number;
  }[];
};

/** The record build at the end of 00406240 plus 00405460 / 00404040 / 00403c90 / 004042a0. */
/** What the design's item list adds up to (the first loop of 00404be0's record build). */
type ItemTotals = {
  costs: number[];
  weight: number;
  enginePower: number;
  satelliteBays: number;
  hangarLimit: number;
  colony: number;
  descent: number;
  scanner: number;
  health: number;
  shieldCount: number;
  sInterval: number;
  sReload: number;
  sPass: number;
  layers: {
    x: number;
    y: number;
    count: number;
    item: EquipItem;
    weapon: EquipItem | null;
  }[][];
  nodes: Node[];
};
const sumItems = (
  body: BodyData,
  L: DesignList,
  mountSpots: readonly { x: number; y: number; a: number }[] = body.slots,
): ItemTotals => {
  const costs = [0, 0, 0, 0, 0, 0];
  let weight = body.baseWeight; // +0x68 from body +0x148
  let enginePower = 0,
    satelliteBays = 0,
    hangarLimit = 0; // local_68, +0x60
  let colony = 0,
    descent = 0,
    scanner = 0x200;
  let health = body.cost; // +0x48
  let shieldCount = 0,
    sInterval = 0,
    sReload = 0,
    sPass = 0; // fVar25, local_98, local_80, local_90
  const layers: {
    x: number;
    y: number;
    count: number;
    item: EquipItem;
    weapon: EquipItem | null;
  }[][] = Array.from({ length: body.layers }, () => []);
  const nodes: Node[] = [];
  for (let n = L.head; n !== null; n = n.next) {
    nodes.push(n);
  }
  let slotOff = 0; // local_5c / 0x10c
  for (let k = 0; k < nodes.length;) {
    const it = nodes[k].item;
    k++;
    if (it.class !== 4) {
      weight = it.weight + weight;
    }
    if (it.class !== EQUIP_WEAPON || it.kind !== WEAPON_TURRET) {
      addCost(costs, body, it);
    }
    switch (it.class) {
      case EQUIP_WEAPON: {
        const next = nodes[k];
        if (next !== undefined && next.item.class === EQUIP_WEAPON && next.item.kind !== WEAPON_TURRET) {
          const wpn = next.item;
          const sl = mountSpots[slotOff];
          let count = 0;
          while (k < nodes.length && nodes[k].item === wpn) {
            k++;
            count++;
            weight = wpn.weight + weight;
          }
          if (count > 5) {
            count = 5;
          }
          // 00404040: costs of the turret item plus count weapons, list node on the layer of the slot
          layers[sl.a].unshift({
            x: sl.x,
            y: sl.y,
            count,
            item: it,
            weapon: wpn,
          });
          for (let i = 0; i < 6; i++) {
            costs[i] = count * wpn.resReq[i] + (it.resReq[i] + costs[i]);
          }
          slotOff++;
        }
        break;
      }
      case EQUIP_ENGINE:
        enginePower += it.output as number;
        break;
      case EQUIP_ARMOUR:
        health += trunc(body.tallies[0] * (it.damageCapacity as number) * body.mulA);
        weight = body.tallies[0] * it.weight * body.mulB + weight;
        break;
      case EQUIP_SHIELD: {
        const n = it.damageCapacity as number;
        shieldCount += n;
        sInterval += Math.imul(it.reloadInterval as number, n);
        sReload += Math.imul(it.reloadValue as number, n);
        sPass += (it.rocketsPass as number) * n;
        break;
      }
      case EQUIP_SPECIAL:
        if (it.kind === SPECIAL_HANGAR) {
          hangarLimit = trunc(hangarLimit + (it.value as number));
        } else if (it.kind === SPECIAL_DESCENT) {
          descent++;
        } else if (it.kind === SPECIAL_SATELLITE_BAY) {
          satelliteBays++;
        } else if (it.kind === SPECIAL_COLONY) {
          colony++;
        } else if (it.kind === SPECIAL_SCANNER) {
          scanner = it.value as number;
        }
        break;
    }
  }
  return {
    costs,
    weight,
    enginePower,
    hangarLimit,
    satelliteBays,
    colony,
    descent,
    scanner,
    health,
    shieldCount,
    sInterval,
    sReload,
    sPass,
    layers,
    nodes,
  };
};
/** The shield averages over the shield items (interval, reload, rocket pass); a design without shields passes everything (1). */
const shieldAverages = (
  t: ItemTotals,
): {
  shields: number;
  shieldInterval: number;
  shieldReload: number;
  shieldPass: number;
} => {
  const shields = trunc(t.shieldCount);
  let shieldInterval = 0,
    shieldReload = 0,
    shieldPass = 1;
  if (t.shieldCount > 0) {
    shieldInterval = trunc(t.sInterval / t.shieldCount);
    shieldPass = t.sPass / t.shieldCount;
    shieldReload = trunc(t.sReload / t.shieldCount);
  }
  return { shields, shieldInterval, shieldReload, shieldPass };
};

export const buildRecord = (env: Pick<CreateEnv, "mode">, a: BuildArgs): DesignRecord => {
  const { body, large, cls } = a;
  const t = sumItems(body, a.L, a.mountSpots);
  const { costs, colony, descent, scanner, health, hangarLimit, weight } = t;
  const { shields, shieldInterval, shieldReload, shieldPass } = shieldAverages(t);
  const rec: DesignRecord = {
    id: a.id,
    name: a.name,
    kind: a.type,
    bodyIndex: body.index,
    body,
    range: cls < 2 || large ? 0 : a.range,
    f30: 0,
    satelliteBays: t.satelliteBays,
    colonyModules: colony,
    descentModules: descent,
    scannerRange: scanner,
    f44: 0,
    health,
    shields,
    shieldInterval,
    shieldReload,
    shieldPass,
    f5c: 1,
    hangarLimit,
    weight,
    slotCount: 0,
    slots: [],
    capacity: 0,
    attack: 0,
    defence: 0,
    costs,
    generation: a.gen,
    items: t.nodes.map((n) => n.item),
  };
  if (!large) {
    const v = weight > 0 ? trunc((t.enginePower * 75) / weight) : 0; // NATIVE BUG FIXED: 00406240 enginePower*75/weight with weight 0 (a draft without items) is NaN -> speed 0 here
    rec.f44 = v;
    rec.f30 = v * 3;
  }
  buildSlots(rec, t.layers);
  attackDefence(rec);
  let c = costs[5];
  if (env.mode === 1) {
    c = c / 12;
  } else if (env.mode === 2) {
    c = c * 0.0625;
  } else {
    c = c * 0.125;
  }
  if (c <= 1) {
    c = 1;
  }
  rec.capacity = trunc(c);
  return rec;
};

/** 00405460 (design, item). */
const addCost = (costs: number[], body: BodyData, it: EquipItem): void => {
  for (let i = 0; i < 6; i++) {
    costs[i] = it.class === EQUIP_ARMOUR ? body.tallies[0] * it.resReq[i] + costs[i] : it.resReq[i] + costs[i];
  }
};

type LayerNode = {
  x: number;
  y: number;
  count: number;
  item: EquipItem;
  weapon: EquipItem | null;
};

/** 00403c90: the slot table from the per-layer lists (layer 0 first, each list head first). */
const buildSlots = (rec: DesignRecord, layers: LayerNode[][]): void => {
  const body = rec.body;
  const slots: DesignSlot[] = [];
  for (let layer = 0; layer < body.layers; layer++) {
    for (const nd of layers[layer]) {
      const item = nd.item,
        wpn = nd.weapon;
      if (!(item.class === EQUIP_WEAPON && item.kind === WEAPON_TURRET)) {
        continue;
      }
      if (wpn === null) {
        throw new Error("No weapon in an ai-designed turret");
      }
      const pctUp = (item.rangeEnhancement ?? 0) as number;
      const range0 = (wpn.range ?? 0) as number;
      const speed0 = (wpn.speed ?? 0) as number;
      let reload: number;
      if (wpn.class === EQUIP_WEAPON && wpn.kind === WEAPON_LASER && wpn.damage === 1) {
        if (nd.count === 0) {
          throw new Error("turret_count == 0!");
        }
        reload = Math.max(1, wpn.reload as number);
      } else {
        reload = wpn.reload as number;
      }
      const sl: DesignSlot = {
        closest: 0,
        damage: wpn.damage as number,
        damage2: wpn.damage2 as number,
        range: s16(trunc((pctUp * range0) / 100 + range0)),
        range2: (wpn.range2 ?? 0) as number,
        weapon: wpn,
        speed: s16(trunc(speed0 + (pctUp * speed0) / 100)),
        arcA: 0,
        kindByte: wpn.kind as number,
        reload,
        count: nd.count & 0xff,
        arcB: 0,
      };
      const ck = cellKind(body, nd.x, nd.y, layer);
      if (ck === 3) {
        sl.arcB = 0x40;
        sl.arcA = 0;
      } else if (ck === 4) {
        sl.arcB = 0;
        sl.arcA = 0;
      } else if (ck === 5) {
        sl.arcB = 8;
        sl.arcA = 0x10;
      } else if (ck === 6) {
        sl.arcB = 8;
        sl.arcA = 0x30;
      }
      let bestIdx = 0xff,
        bestD = Infinity,
        last = 0xff;
      for (let j = 0; j < body.slots.length; j++) {
        const bs = body.slots[j];
        if (bs.a !== layer) {
          continue;
        }
        const dx = nd.x - bs.x,
          dy = nd.y - bs.y;
        const d2 = dy * dy + dx * dx;
        if (d2 === 0) {
          bestIdx = j;
          break;
        }
        if (d2 < bestD) {
          bestIdx = j;
          bestD = d2;
          last = j;
        } else {
          bestIdx = last;
        }
      }
      sl.closest = bestIdx & 0xff;
      slots.push(sl);
      if (slots.length >= 0x32) {
        slots.length = 0x31;
      }
    }
  }
  rec.slots = slots;
  rec.slotCount = slots.length;
};
const s16 = (v: number): number => (v << 16) >> 16;

/** 004042a0: attack (+0xb0) and defence (+0xb8) of the design. */
const attackDefence = (rec: DesignRecord): void => {
  let total = 0; // float
  for (const sl of rec.slots) {
    let t = sl.count * s16(sl.damage);
    const comps = (sl.weapon.components ?? 0) as number;
    if (comps > 0) {
      t = comps * t;
    }
    t = (s16(sl.range) / 2000) * t;
    if (sl.reload > 0) {
      t = t / sl.reload;
    }
    if (sl.weapon.class === EQUIP_WEAPON) {
      if (sl.weapon.kind === WEAPON_ROCKET) {
        t = t / 5;
      }
      if (sl.weapon.kind === WEAPON_LASER) {
        t = t * 2;
      }
    }
    total = t + total;
  }
  rec.attack = total;
  const def = rec.shields + rec.health;
  rec.defence = def;
  if (total === 0) {
    rec.attack = 0.01;
    rec.defence = def / 10;
  }
};
