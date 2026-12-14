// science.dat of a native save slot (decrypted text). Native reader: Technology::Load 0048c310 (modules/tech/load_science_data.c) with the
// per-tech reader 00489e00 (parse_science.c) and the window-state readers 0048fe30 / 0048f070 / 0048e2b0; writer 0048d2f0 (save_science_data.c).
// Order of the file: [Scientists], one block per tech (in TECH.ALL order), SmallWindow_state, AppTechWindow_state, BaseTechWindow_state,
// SABar_state, [RaceInfo] (9 races), DesignRace, DesignToCreate. Every value is kept; nothing is derived or defaulted.
// Tech ids written by the file (AvailGuns, window rows, ...) are the native tech item id (+0xec), which is the index in TECH.ALL order
// (VERIFIED on SAVE8: the player's AppTechWindow rows 4 / 16 / 5 are MINIM / THERMONUC / CONSTENG, the rows that are funded in the KING start state).
import { nativeText, Tokens } from "./tokens";

import { EMPIRE_COUNT as RACES } from "../../engine/races"; // native empire slots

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

export function parseScience(bytes: Uint8Array): ScienceState {
  const t = new Tokens(nativeText(bytes), "science.dat");
  t.expect("[Scientists]");
  const scientists = Array.from({ length: RACES }, () => {
    const count = t.int();
    const target = t.accept("Target") ? t.str() : null;
    return { count, target };
  });
  const techs: ScienceTech[] = [];
  // the tech blocks run until the SmallWindow_state marker; a block is: name, ParentsCount, CurSci, Points, Availability
  while (t.peek()?.toLowerCase() !== "smallwindow_state") {
    const name = t.raw();
    t.expect("ParentsCount");
    const parents = t.int();
    t.expect("CurSci");
    const sci = t.ints(RACES);
    t.expect("Points");
    const points = t.ints(RACES);
    t.expect("Availability");
    const open = t.ints(RACES).map((v) => v !== 0);
    techs.push({ name, parents, scientists: sci, points, open });
  }
  t.expect("SmallWindow_state");
  const sa = t.int(),
    sb = t.int(),
    scount = t.int(),
    ssel = t.int();
  const smallWindow = { a: sa, b: sb, shown: t.ints(scount), selected: ssel };
  t.expect("AppTechWindow_state");
  const aa = t.int(),
    ab = t.int(),
    acount = t.int();
  const rows = Array.from({ length: acount }, () => ({
    weight: t.int(),
    tech: t.int(),
  }));
  t.expect("BaseTechWindow_state");
  const baseTechWindow = t.ints(4);
  t.expect("SABar_state");
  const saBar = t.int();
  t.expect("[RaceInfo]");
  const races: ScienceRace[] = [];
  for (let r = 0; r < RACES; r++) {
    const designGen = t.ints(7);
    t.expect("AvailCount");
    const [guns, lasers, shields, engines, extra, flag] = t.ints(6);
    t.expect("AvailGuns");
    const availGuns = t.ints(guns);
    t.expect("AvailLasers");
    const availLasers = t.ints(lasers);
    t.expect("AvailShields");
    const availShields = t.ints(shields);
    t.expect("AvailEngines");
    const availEngines = t.ints(engines);
    t.expect("LastNameUsed");
    const lastNameUsed = t.int();
    t.expect("NameUseCount");
    const nameUseCount = t.ints(20);
    races.push({
      designGen,
      availCount: { guns, lasers, shields, engines, extra, flag: flag !== 0 },
      availGuns,
      availLasers,
      availShields,
      availEngines,
      lastNameUsed,
      nameUseCount,
    });
  }
  t.expect("DesignRace");
  const designRace = t.int();
  t.expect("DesignToCreate");
  const designToCreate = Array.from({ length: RACES }, () => ({
    design: t.int(),
    extra: t.int(),
  }));
  return {
    scientists,
    techs,
    smallWindow,
    appTechWindow: { a: aa, b: ab, rows },
    baseTechWindow,
    saBar,
    races,
    designRace,
    designToCreate,
  };
}
