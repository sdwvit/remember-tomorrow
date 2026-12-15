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
import type { NativeInvasionPlan, NativeShipNode, NativeAiRace, NativeAiState } from "../../../src/engine/nativeTypes";
export type { NativeInvasionPlan, NativeShipNode, NativeAiRace, NativeAiState } from "../../../src/engine/nativeTypes";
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
