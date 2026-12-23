// Native record shapes the engine keeps: the research state of all races (the layout of science.dat) and the script tree node of rtq.gen.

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

/** A node of a serialised script tree (the rtq.gen node, 00436680 / 00438b50). `text` is set when the node carries a string. */
export interface ScriptNode {
  type: number;
  value: number;
  text?: string;
  children: ScriptNode[];
}
