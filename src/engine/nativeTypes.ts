// The native-save state the engine carries (EngineInit.aiSave, the saved engine state): research of all races, the AI's queued work and the diplomacy
// script world. They are filled by the converter of an original game's save (tools/native-save/) and only read here.

// ---- science.dat
export type ScienceTech = {
  name: string; // the item's name token as written (the TECH.ALL Info text with blanks as "_"); the native loader skips it, the blocks are matched by order
  parents: number; // "ParentsCount": how many parents are known (parse_science.c reads and drops it)
  scientists: number[]; // CurSci, per race slot: scientists working on it (+0x90)
  points: number[]; // Points, per race slot: research points (+0xb4); negative values occur (the AI research debt)
  open: boolean[]; // Availability, per race slot (+0xd8)
};

/** Per-race part of [RaceInfo] (all nine races, AI ones included). */
export type ScienceRace = {
  designGen: number[]; // DAT_00501328[race*11 + 0..6]: the "G" counters of the design names, one per ship type
  availCount: {
    guns: number;
    lasers: number;
    shields: number;
    engines: number;
    extra: number;
    flag: boolean;
  }; // DAT_0058537c / 00585328 / 00585304 / 005845b4 / 005852e0 / 00585370
  availGuns: number[]; // tech ids (DAT_005853a0 + race*200)
  availLasers: number[]; // DAT_005861b0
  availShields: number[]; // DAT_00585aa8
  availEngines: number[]; // DAT_00584bd8
  lastNameUsed: number; // DAT_005b4094
  nameUseCount: number[]; // 20 ints, DAT_005b40b8 + race*0x14
};

export type ScienceState = {
  scientists: { count: number; target: string | null }[]; // [Scientists]: per race, the scientist count (DAT_005e1340 pair, int part) and the research target tech id (the "Target" token)
  techs: ScienceTech[];
  smallWindow: { a: number; b: number; shown: number[]; selected: number }; // SmallWindow_state: `a b count selected` then `count` tech ids; native stores a at +0xa4, b at +0x9c, count at +0xa0, selected at +0x3c8 (a tech id)
  appTechWindow: {
    a: number;
    b: number;
    rows: { weight: number; tech: number }[];
  }; // AppTechWindow_state: `a b count` then rows `weightFlag techId` (0 = off; 1 reads as 10; 2..20 research weight; native clamps to 20)
  baseTechWindow: number[]; // BaseTechWindow_state: the four core-science bar values (sum 10000)
  saBar: number; // SABar_state: the share of scientists on the core sciences, /10000
  races: ScienceRace[];
  designRace: number; // DAT_005b4517
  designToCreate: { design: number; extra: number }[]; // DAT_004dd9c0[i] / DAT_0058534c[i] per race; design -1 = none
};

// ---- aistate.dat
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


// ---- dipsav.11
/** A node of a serialised script tree (the rtq.gen node, 00436680 / 00438b50). `text` is set when the node carries a string. */
export interface ScriptNode {
  type: number;
  value: number;
  text?: string;
  children: ScriptNode[];
}

/** One attribute of a class table: 00437e30 first section. `kind` 0 = int64 default, else a string default. */
export interface ClassAttr {
  name: string;
  kind: number;
  a: number;
  b: number;
  value: number | string;
}
/** One method of a class table: 00437e30 second section (name, method id, 9 = method symbol kind). */
export interface ClassMethod {
  name: string;
  id: number;
  kind: number;
}
export interface ClassTable {
  attrs: ClassAttr[];
  methods: ClassMethod[];
  /** ScriptSymTable.field_100 */
  tail: number;
}

/** An entry of an object token list (004386c0): an integer, a string, or a reference (p0, p1 = symbol kind and index; a, b = flags). */
export type ObjectEntry =
  | { kind: "int"; value: number }
  | { kind: "string"; value: string }
  | { kind: "ref"; p0: number; p1: number; a: number; b: number };
/** `head` is the first token (-111 would be a null object; the game then drops the object). */
export interface ScriptObject {
  head: number;
  entries: ObjectEntry[];
}

export interface WorldSnapshot {
  /** int64 cells (one per script variable, 8 bytes each in the world) */
  vars: number[];
  strings: string[];
  /** null where the save has no table for that class */
  classes: (ClassTable | null)[];
  ints: number[];
  objects: (ScriptObject | null)[];
}

/** A scheduled script task (TickTask, 0x84 bytes native). Field meaning follows the native record: `slot` is the bucket id,
 *  `counters` the 10 int64 + 10 token fields (-1 when unused), `trees` the four node lists (g_00438b50 x4). */
export interface TickTask {
  slot: number;
  sub: number;
  counters: number[];
  flag: number;
  trees: ScriptNode[][];
  end: number;
  /** present only in records of the second list (the one after the first TickTasks marker) */
  more?: number;
}

export interface Dipsav {
  rooms: { a: number; b: number; name: string; version: string }[];
  globals: [number, number, number];
  world: WorldSnapshot;
  pairs: [number, number][];
  ints: number[];
  /** record lists separated by the "TickTasks" markers (the first list is keyed by time bucket) */
  tickLists: TickTask[][];
}
