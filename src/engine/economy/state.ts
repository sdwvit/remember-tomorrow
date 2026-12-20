import type { ResearchView } from "../types";
// Plain-JSON economy state: what the engine needs besides the scenario to run tickOutput. Today it comes from a native
// dump (tools/export_engine_data.py); the planet constructor port (g_00424250 + new-game setup) will produce the same shape,
// so tickOutput does not change when it replaces the dump.
import {
  HI_IDX,
  HI_IDX_BYTES,
  HI_VAL,
  LO_IDX,
  LO_IDX_COUNT,
  LO_VAL,
  PROD_B,
  PROD_B_COUNT,
  SCALE,
} from "./nativeTables";
import { loadPlanner, type PlannerData, type PlannerJson } from "./planner";
import { EconPlanet, type CostNode, type Item, type TickOutTables } from "./tickOutput";

export type EconItemJson = {
  type: number;
  costs: [kind: number, amt: number][] | null;
  w8?: number;
  sub?: [kind: number, amt: number][];
  shipName?: string;
}; // w8 = item +8, sub = the +0x14 list of a ship item
export type EconPlanetJson = {
  star: number; // file star index
  index?: number; // native planet array index (reverse star order), the order the tick scans planets in
  slot: number; // index inside the star's planet list (file order)
  rec: string; // hex of the native 0xb8-byte planet record (offsets as in tick_output.h)
  items: EconItemJson[];
};
export type EconSnapshot = {
  version: 1;
  localEmpire: number;
  // memory image of the native tables, Remember.exe virtual addresses base .. base + len:
  // hi_idx 0x5099d4, lo_idx 0x509b90, hi_val 0x509de4, lo_val 0x509fa0, scale 0x50aaa4, prod_b 0x50abd0
  tables: { base: number; hex: string };
  planetTypes?: Record<number, number[]>; // per planet type: the 9 floats a new planet copies to +0x10..+0x30 (type table entry +0x4c..+0x6c, loaded from the game data at start)
  planets: EconPlanetJson[];
  scenarioSha256?: string; // sha256 of the .SCN this economy belongs to; the engine bundles it for exactly these bytes
  research?: ResearchView; // research state of the local race (static until the tech tick is ported)
  rngPlan?: [pre: number, post: number][]; // per month (index month-1): rand() draws of other systems before / after the economy step's bonus draw; later months use [432, 48]
  provTotals?: number[]; // per empire: the provision total DAT_005e1340[empire * 2] (the scientists of the empire) at the time of the dump; a native save's science.dat [Scientists] holds it. Omitted = 0 until the first monthly tick
  rngDraws?: number; // MSVC rand() draws already consumed from the seed when the dump was taken (KING New game: 485)
  planner?: PlannerJson; // idle planner inputs (type records, constants); without it the tick skips the planner
};

export const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function loadTables(s: EconSnapshot): TickOutTables {
  const img = unhex(s.tables.hex);
  const buf = img.buffer.slice(img.byteOffset, img.byteOffset + img.byteLength);
  const at = (a: number) => a - s.tables.base;
  const i32 = (a: number, n: number) => new Int32Array(buf.slice(at(a), at(a) + n * 4));
  const f32 = (a: number, n: number) => Float64Array.from(new Float32Array(buf.slice(at(a), at(a) + n * 4))); // float32 data read from the native tables, held as plain numbers
  return {
    hiIdx: i32(HI_IDX, HI_IDX_BYTES / 4),
    loIdx: i32(LO_IDX, LO_IDX_COUNT),
    hiVal: f32(HI_VAL, (LO_VAL - HI_VAL) / 4),
    loVal: f32(LO_VAL, (SCALE - LO_VAL) / 4),
    prodB: f32(PROD_B, PROD_B_COUNT),
    prov: Array.from({ length: 9 }, (_, e) => ({
      total: s.provTotals?.[e] ?? 0,
    })),
    scale: f32(SCALE, 1)[0],
  };
}

export function loadPlanet(p: EconPlanetJson): EconPlanet {
  const e = EconPlanet.decode(unhex(p.rec));
  // node amounts are float32 in the original
  e.items = p.items.map((i): Item => ({
    type: i.type,
    costs: i.costs ? i.costs.map(([kind, amt]): CostNode => ({ kind, amt: amt })) : null,
    ...(i.w8 ? { w8: i.w8 } : {}),
    ...(i.sub?.length ? { sub: i.sub.map(([kind, amt]) => ({ kind, amt: amt })) } : {}),
    ...(i.shipName ? { shipName: i.shipName } : {}),
  }));
  return e;
}

export const dumpPlanet = (e: EconPlanet): string => hex(e.encode());

export const loadPlannerData = (s: EconSnapshot): PlannerData | undefined =>
  s.planner ? loadPlanner(s.tables.base, s.tables.hex, s.planner, s.localEmpire) : undefined;
