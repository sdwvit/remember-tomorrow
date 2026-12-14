// aistate.dat of a native save slot (decrypted text): the AI state of every living empire except the player's.
// Native reader: 00495870 (modules/saveload/load_race_data.c) with 00494480 (invasion plan, parse_design_file.c) and 00495320 (queue node,
// parse_design_order.c); writer 00495680 (save_race_data.c) with 004943f0 (invasion plan) and 004afea0 (queue nodes).
// File: `AliveBitscale mask`, then one section per living non-player race (ascending race index):
//   `Race n`, `Designs`, 7 x (`Type t` + 6 design ids, -1 = none), 0..n x `InvasionPlan`, 0..n x `Ship` nodes;
// then `id_counter n` (DAT_005b4588), `HumansFleetNum n` (DAT_004dd5c4), `AISkill n` (DAT_004dd17f).
// Design ids are the design record's +0x40 id (resolved through the designs of designs.dat, table DAT_004e3e68); star and design names are
// kept as the file spells them (cp1251 decoded); the glue resolves them against the scenario's stars and the loaded designs.
import { nativeText, Tokens } from "./tokens";

/** One InvasionPlan block (native record, list DAT_005a2cd4[race], 0x1c bytes). */
export type NativeInvasionPlan = {
  target: string; // +0: the target star
  startStar: string | null; // +4: "StartStar" (absent = none)
  value: number; // +8
  primary: boolean; // +0xc "Primary"
  plannedEnemiesMask: number; // +0x10 "PlannedEnemiesMask" (absent = 0)
  executing: boolean; // +0x14 "Executing"
};

/** One queued ship node (native node of 0x1c bytes, see plans.ts PlanNode): `Ship kind` / `Role n DPN n Order n id n` / optional Target, BuildStar, Build. */
export type NativeShipNode = {
  kind: number; // `Ship` value, node +1
  role: number; // node +2
  dpn: number; // node +8
  order: number; // node +9 (3 puts the node in the race's first queue)
  id: number; // node +0x18 (the serial; the loader first draws a fresh serial from id_counter, then overwrites it with this id)
  target: string | null; // +4: a star name
  buildStar: string | null; // +0x14: a star name
  build: string | null; // +0x10: the name of a design
};

export type NativeAiRace = {
  race: number; // the `Race n` value
  designs: number[][]; // 7 types x 6 slots of design ids (-1 = no design); native table DAT_005e13a0 + (race*7 + type)*6
  invasionPlans: NativeInvasionPlan[]; // file order = list order for the loader's rule: primary plans first (pushed at the head), the others appended
  ships: NativeShipNode[];
};

export type NativeAiState = {
  aliveMask: number; // AliveBitscale: bit r = race r alive
  races: NativeAiRace[];
  idCounter: number; // DAT_005b4588: next node serial
  humansFleetNum: number; // DAT_004dd5c4
  aiSkill: number; // DAT_004dd17f
};

const optStr = (t: Tokens, key: string): string | null => (t.accept(key) ? t.str() : null);

function parsePlan(t: Tokens): NativeInvasionPlan {
  t.expect("Target");
  const target = t.str();
  const startStar = optStr(t, "StartStar");
  t.expect("Value");
  const value = t.int();
  const primary = t.accept("Primary");
  const plannedEnemiesMask = t.accept("PlannedEnemiesMask") ? t.int() : 0;
  const executing = t.accept("Executing");
  return { target, startStar, value, primary, plannedEnemiesMask, executing };
}

function parseShip(t: Tokens): NativeShipNode {
  const kind = t.int(); // after `Ship`
  t.expect("Role");
  const role = t.int();
  t.expect("DPN");
  const dpn = t.int();
  t.expect("Order");
  const order = t.int();
  t.expect("id");
  const id = t.int();
  const target = optStr(t, "Target");
  const buildStar = optStr(t, "BuildStar");
  const build = optStr(t, "Build");
  return { kind, role, dpn, order, id, target, buildStar, build };
}

export function parseAiState(bytes: Uint8Array): NativeAiState {
  const t = new Tokens(nativeText(bytes), "aistate.dat");
  t.expect("AliveBitscale");
  const aliveMask = t.int();
  const races: NativeAiRace[] = [];
  while (t.accept("Race")) {
    const race = t.int();
    t.expect("Designs");
    const designs: number[][] = [];
    for (let k = 0; k < 7; k++) {
      t.expect("Type");
      t.int(); // the type number: read and dropped (the loop counter is the type)
      designs.push(t.ints(6));
    }
    const invasionPlans: NativeInvasionPlan[] = [];
    while (t.accept("InvasionPlan")) {
      invasionPlans.push(parsePlan(t));
    }
    const ships: NativeShipNode[] = [];
    while (t.accept("Ship")) {
      ships.push(parseShip(t));
    }
    races.push({ race, designs, invasionPlans, ships });
  }
  t.expect("id_counter");
  const idCounter = t.int();
  t.expect("HumansFleetNum");
  const humansFleetNum = t.int();
  t.expect("AISkill");
  const aiSkill = t.int();
  if (!t.done) {
    throw new Error(`aistate.dat: unexpected ${t.peek()} after AISkill`);
  }
  return { aliveMask, races, idCounter, humansFleetNum, aiSkill };
}
