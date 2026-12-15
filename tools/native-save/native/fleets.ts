// The [Fleets] section of GALAXY.SCN (the same text the game writes into a save slot): every fleet with its ships, position and route.
// Native writer 004ae2d0 (write_fleet_data.c) with the ship line 004affa0 and the fighter lines 004b0030; readers 004ae070 (fleet: ships, pushed at the
// HEAD of the group list +0x34), 004b0460 (ship: FUEL / COLONY / DESCENT / fighters / ENDSHIP), 004b02e0 (the ship line), 004b0140 (fighter lines),
// 004ade20 (`orbit` / `move` / `auto`; the star arrival 004ad290 runs after it).
// A fleet:  fleet "name", "race"  { ship ... endship }  ( orbit "star" | move "star", "star"... distance n | auto "from", "to" )
// A ship:   ship "design", designId, n24, "race", b0, b1, b2, b8, "loadedInto"|NULL   then FUEL n COLONY n DESCENT n, fighter lines, ENDSHIP
// (the writer prints `fuel` / `colony` / `descent` / `endship`; the reader compares without case). Commas separate values, as in the scenario reader.
import { nativeText, Tokens } from "./tokens";

/** A ship record (native group node, 0x30 bytes) or a fighter (same layout, kind 9 at +0x20 word). */
export type NativeShip = {
  design: string; // design name (record +4)
  designId: number; // design record +0x40 (resolved through DAT_004e3e68 by the loader)
  n24: number; // node +0x24 (>= 1; the loader raises smaller values to 1)
  race: string; // node +0x20: the owner race name
  b0: number; // node +0
  b1: number; // node +1
  b2: number; // node +2
  b8: number; // node +8
  target: string | null; // node +4: a star name, null = NULL
  fuel: number; // node +0x18
  colony: number; // node +0x21: colonial modules
  descent: number; // node +0x28: descent modules
  fighters: NativeShip[]; // node +0xc list, in file order
};

export type NativeFleet = {
  name: string; // +0x10
  race: string; // +0x4c
  ships: NativeShip[]; // file order (the native list is the reverse: each ship is pushed at the head)
  position:
    | { kind: "orbit"; star: string }
    | { kind: "move"; route: string[]; distance: number | null }
    | { kind: "auto"; from: string; to: string };
};

function parseShipLine(t: Tokens): NativeShip {
  const design = t.str();
  const designId = t.int();
  const n24 = t.int();
  const race = t.str();
  const b0 = t.int(),
    b1 = t.int(),
    b2 = t.int(),
    b8 = t.int();
  const target = t.accept("NULL") ? null : t.str();
  return {
    design,
    designId,
    n24,
    race,
    b0,
    b1,
    b2,
    b8,
    target,
    fuel: 0,
    colony: 0,
    descent: 0,
    fighters: [],
  };
}

/** The fleets of a scenario / save GALAXY.SCN (decrypted bytes). A scenario without a [Fleets] section gives []. */
export function parseFleets(scenario: Uint8Array): NativeFleet[] {
  const text = nativeText(scenario);
  const m = /^\[Fleets\]\s*$/im.exec(text);
  if (!m) {
    return [];
  }
  const rest = text.slice(m.index + m[0].length);
  const next = /^\[[^\]]+\]\s*$/m.exec(rest);
  const body = (next ? rest.slice(0, next.index) : rest).replace(/,/g, " ");
  const t = new Tokens(body, "GALAXY.SCN [Fleets]");
  const fleets: NativeFleet[] = [];
  while (!t.done) {
    t.expect("fleet");
    const name = t.str(),
      race = t.str();
    const ships: NativeShip[] = [];
    while (t.accept("ship")) {
      const s = parseShipLine(t);
      t.expect("fuel");
      s.fuel = t.int();
      t.expect("colony");
      s.colony = t.int();
      t.expect("descent");
      s.descent = t.int();
      while (t.accept("fighter")) {
        s.fighters.push(parseShipLine(t));
      }
      t.expect("endship");
      ships.push(s);
    }
    let position: NativeFleet["position"];
    if (t.accept("orbit")) {
      position = { kind: "orbit", star: t.str() };
    } else if (t.accept("move")) {
      const route = [t.str()];
      while (t.peek()?.startsWith('"')) {
        route.push(t.str());
      }
      position = {
        kind: "move",
        route,
        distance: t.accept("distance") ? t.int() : null,
      };
    } else if (t.accept("auto")) {
      position = { kind: "auto", from: t.str(), to: t.str() };
    } else {
      throw new Error(`GALAXY.SCN [Fleets]: fleet ${name}: expected orbit, move or auto, found ${t.peek()}`);
    }
    t.expect("end");
    fleets.push({ name, race, ships, position });
  }
  return fleets;
}
