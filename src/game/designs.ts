// Ship design files (game/DEFAULT.DS: the stock designs; the player's designs use the same record, see DATA/designs.dat).
// Layout read from the native loaders 0x00403330 (file), 0x00409900 (one design) and 0x0041aa60 (an equipment reference); all little-endian:
//   u32 count, then per design: u32 bodyId, u32 type (0x6f = ordinary ship), design body.
// Reference: u32 tag, u32 len, tech id (SC...), u32 hull class. Items of a layer: i32 x, i32 y, reference; a turret mount (TURRET equipment) is followed by the
// weapon reference sitting in it and a u32 flag.
import type { Equip } from "./equip";

export interface EquipRef {
  tag: number;
  tech: string;
  forClass: number;
}
export interface DesignItem {
  x: number;
  y: number;
  ref: EquipRef;
  /** weapon in a turret mount */ turret?: { ref: EquipRef; flag: number };
}
export interface DesignSlot {
  /** the 0x18-byte record at +0x80 of the native design: meaning of the numbers is not named in the native code yet */
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  g: number;
  h: number;
  i: number;
  j: number;
  k: number;
  l: number;
  ref: EquipRef | null;
}
export interface Design {
  bodyId: number;
  type: number;
  name: string;
  /** six doubles at +0xc0 (the hull's base numbers; the first is 0.3 for the fighter) */
  base: number[];
  /** the dwords read to +0x3c, +0x34, +0x35, +0x60, owner+0x158 */
  head: number[];
  /** dwords read to +0x40, +0x44, +0x48, +0x4c */
  body: [number, number, number, number];
  s50: number;
  s58: number;
  s54: number;
  hull: EquipRef | null;
  layers: DesignItem[][];
  tail: { d0: number[]; d1?: number; d2: number[]; w2c: number; w30: number };
  slots: DesignSlot[];
}

class Cur {
  o = 0;
  readonly v: DataView;
  constructor(
    readonly b: Uint8Array,
    o = 0,
  ) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    this.o = o;
  }
  u32() {
    const x = this.v.getUint32(this.o, true);
    this.o += 4;
    return x;
  }
  i32() {
    const x = this.v.getInt32(this.o, true);
    this.o += 4;
    return x;
  }
  i16() {
    const x = this.v.getInt16(this.o, true);
    this.o += 2;
    return x;
  }
  u16() {
    const x = this.v.getUint16(this.o, true);
    this.o += 2;
    return x;
  }
  u8() {
    return this.b[this.o++];
  }
  f64() {
    const x = this.v.getFloat64(this.o, true);
    this.o += 8;
    return x;
  }
  str(n: number) {
    const s = new TextDecoder("windows-1251").decode(
      this.b.subarray(this.o, this.o + n),
    );
    this.o += n;
    return s;
  }
}

const ref = (c: Cur): EquipRef => {
  const tag = c.u32();
  const len = c.u32();
  if (len > 32) throw new Error(`bad reference length ${len} at ${c.o}`);
  const tech = c.str(len);
  return { tag, tech, forClass: c.u32() };
};
const refOrNull = (c: Cur) => {
  const r = ref(c);
  return r.tech === "" ? null : r;
};

const readDesign = (
  c: Cur,
  type: number,
  bodyId: number,
  isTurret: (r: EquipRef) => boolean,
): Design => {
  const base = [c.f64(), c.f64(), c.f64(), c.f64(), c.f64(), c.f64()];
  const head = [c.u32(), c.u32(), c.u32(), c.u32(), c.u32()];
  const name = c.str(c.u32());
  const body: Design["body"] = [c.u32(), c.u32(), 0, 0];
  c.u32(); // the type again (+0x28)
  body[2] = c.u32();
  body[3] = c.u32();
  const s50 = c.i16();
  const s58 = c.i16() / 100;
  const s54 = c.u32();
  const hull = refOrNull(c);
  const nLayers = c.u32();
  const layers: DesignItem[][] = [];
  for (let l = 0; l < nLayers; l++) {
    const n = c.u32();
    const items: DesignItem[] = [];
    for (let i = 0; i < n; i++) {
      const x = c.i32(),
        y = c.i32();
      const r = ref(c);
      const it: DesignItem = { x: (x << 16) >> 16, y: (y << 16) >> 16, ref: r };
      if (isTurret(r)) it.turret = { ref: ref(c), flag: c.u32() };
      items.push(it);
    }
    layers.push(items);
  }
  const d0 = [c.f64()];
  const d1 = type !== 0x6f ? c.u32() : undefined;
  const d2 = [c.f64()];
  const w2c = c.u32(),
    w30 = c.u32();
  const nSlots = c.u32();
  const slots: DesignSlot[] = [];
  for (let i = 0; i < nSlots; i++) {
    const a = c.u8(),
      b = c.i16(),
      cc = c.i16(),
      d = c.u16(),
      e = c.u16(),
      f = c.u16(),
      g = c.u8(),
      h = c.u8(),
      ii = c.i16(),
      j = c.u8(),
      k = c.u8();
    slots.push({
      a,
      b,
      c: cc,
      d,
      e,
      f,
      g,
      h,
      i: ii,
      j,
      k,
      l: 0,
      ref: refOrNull(c),
    });
  }
  return {
    bodyId,
    type,
    name,
    base,
    head,
    body,
    s50,
    s58,
    s54,
    hull,
    layers,
    tail: { d0, d1, d2, w2c, w30 },
    slots,
  };
};

/** Parses a design file; `equip` (equip.all) tells which referenced items are turret mounts (those carry a second reference). Throws when the bytes do not end exactly at the last design. */
export const parseDesigns = (bytes: Uint8Array, equip: Equip[]): Design[] => {
  const turrets = new Set(
    equip
      .filter((e) => e.flags.includes("TURRET"))
      .map((e) => `${e.tech}/${e.forClass}`),
  );
  const isTurret = (r: EquipRef) => turrets.has(`${r.tech}/${r.forClass}`);
  const c = new Cur(bytes);
  const n = c.u32();
  const out: Design[] = [];
  for (let i = 0; i < n; i++) {
    const bodyId = c.u32(),
      type = c.u32();
    out.push(readDesign(c, type, bodyId, isTurret));
  }
  if (c.o !== bytes.length)
    throw new Error(
      `design file: ${bytes.length - c.o} bytes left after ${n} designs`,
    );
  return out;
};

/** The catalogue entry a reference points at (technology id + hull class). */
export const findEquip = (equip: Equip[], r: EquipRef) =>
  equip.find((e) => e.tech === r.tech && e.forClass === r.forClass);

/** The stream cipher of the encrypted game data files (DATA/designs.dat, WIN.RUS, REQ.DAT...; native FUN_00487910, seed 0x82549171). */
export const decryptNative = (
  data: Uint8Array,
  seed = 0x82549171,
): Uint8Array => {
  let u3 = seed & 0xffff,
    u2 = seed >>> 16;
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const b = data[i];
    const t = Math.imul(u2, u3) >>> 0;
    u2 = ((t >>> 16) ^ (((t & 0xffff) - 1) >>> 0)) >>> 0;
    const o = (u2 & 0xff) ^ b;
    out[i] = o;
    u3 = (u2 & 0xff00) | o;
    u2 = (b | (u2 & 0xff00)) >>> 0;
  }
  return out;
};
