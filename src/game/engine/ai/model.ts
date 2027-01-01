// Data model of the native AI (RT-AI). Plain objects mirror the native linked records; every field names its native offset.
// Lists keep NATIVE ITERATION ORDER: element 0 is the list head, `next` pointers become array order. New records are pushed at the head (unshift) where the native code does so.
// Other workers may ADD fields (always with the native offset in a comment) but must not rename or remove existing ones; this file is owned by rt-w3.
import type { EconPlanet } from "../economy/tickOutput";
import type { ScienceModel } from "./science";
import type { DesignCombat } from "../battle/combat";
import type { EmpireSet } from "./empireSet";

/** Empire / race number 0..8 (9 = none / neutral), the byte the native code stores at +0x4c of a fleet and in the owner slots of a star. */
export type Empire = number;
export const NO_EMPIRE = 9;

/** One race table row, DAT_00608c80 + e * 0x38 (stride 0x38). */
export type RaceRow = {
  enemies: EmpireSet; // +0x00 enemy empires
  allies: EmpireSet; // +0x04 allied empires
  partners: number[]; // +0x08 partner level per race (byte list)
  knownBy: EmpireSet; // +0x0c
  scientific: EmpireSet; // +0x10 joint-research empires
  scientificSigned?: Map<Empire, number>; // not native: the game tick a joint-research agreement with that empire was signed; cleared when it ends (agreements of a scenario or an old save have none)
  noHeavyShips?: boolean; // +0x14 byte (DAT_00608c94; script ids 66 / 67): while set, planets of the race deliver no ship of hull size index above 4 (004ae5b0)
  present: boolean; // +0x15 the empire exists (DAT_00608c95 + e*0x38)
  room: number; // +0x16
};

/** Neighbour link of a star, node of the list at star +0x80: { next, star(+4), dist(+8) }. Pushed at the head by insert_galaxy_object (004ab? c-newgame), dist = round(sqrt(dx²+dy²+dz²)) of the +0x60/+0x68/+0x70 coordinates. */
export type StarLink = { star: Star; dist: number };

/** One of the slots of a star (+0xa4 count byte; slot k at +0xad + 8*k is the owner byte): the planets / bases, owner = empire or 9. */
export type StarSlot = {
  owner: Empire; // +0xad + 8k
  quality: number; // +0xac + 8k planet quality class from game/PLANTYPE.INI: 0 VeryGood (Rich), 2 Normal (Normal*), 4 VeryBad (Poor)
  value: number; // +0xa8 + 8k int slot value written by 004965f0 (sum of the scores of the planet's queued items)
};
/** Modifiers of a planet record of the native array DAT_0050aba8 (0xb8 bytes: +0x78 star, +0xac prod, +0xb0 sci, +0xb4 pop), float32 values. */
export type PlanetMods = {
  star: Star;
  prodMod: number;
  sciMod: number;
  popMod: number;
  queue: number[] /* +0x58 list head: item type of each node (+4), next at +0x20 */;
  owner?: number; // +0x0c owner empire (9 = none); filled by the engine, read by 004aa520 / 004aa380
  stock48?: number; // +0x48 float32 stock the colony ship draws 10000 of (player only) above 6000
  stock50?: number; // +0x50 float32 stock a colony / troop module costs 1000 of (needs > 1000)
  stock5c?: number; // +0x5c float32 total that mirrors every +0x50 deduction (a planet takes part only above 2000)
};

/** Identity of one planet of a star: `id` is the planet id the UI and the commands use (scenario file order, extra planets after it), `type` the planet type name from the scenario (Rich / Normal / Poor ...). */
export type StarPlanet = { id: number; type: string };

/** Galaxy star, element of the list DAT_005b456c (next at +0x78). */
export type Star = {
  id: number; // index in the scenario file (stable id of this port)
  name: string; // +0x10
  x: number;
  y: number;
  z: number; // +0x60 / +0x68 / +0x70 (doubles)
  defence: number; // +0x58 the star value the AI sorts by (int)
  sortNode: StarNode | null; // +0x5c scratch: the node of the current sorted-star list (00497a10 / 00498110 reset it to 0)
  links: StarLink[]; // +0x80 neighbours, list head first
  knownBy: EmpireSet; // +0x84 empires that know the star
  fleets: Fleet[]; // +0x88 fleets located here (fleet +0x40 is the next pointer), list head first; 004929f0 appends at the TAIL
  transit: Fleet[]; // +0x8c fleets that left this star and are on the way (same next +0x40), appended at the tail by 004ad8e0
  fleetOwners: EmpireSet; // +0x90 "FleetOwners": owners of the resident fleets +0x88 (recomputed by 00492a50); NOT the planet owners
  presence: EmpireSet; // +0x94 empires with presence (planet owner or fleet; NO_EMPIRE for natives)
  planets: StarPlanet[]; // the planet records of the star in file order, then the web-only extra planets (not native: the UI ids and type names of the planets the star holds; slots[k] is planets[k] for the scenario planets)
  slots: StarSlot[]; // +0xa4 count, +0xad + 8k owner byte
  force: Float32Array; // +0x30..+0x57 ten float32 attack/defence accumulators, index (offset-0x30)/4; pairs (attack, defence): [0,1] +0x30 [2,3] +0x38 [4,5] +0x40 [6,7] +0x48 [8,9] +0x50 (stores round to float32 like the native floats)
  routeLen: number; // +0x9c route length of the last route search (unsigned 32 bit; 004aeb80 sets it on every star)
  routePrev: Star | null; // +0xa0 previous star on the route (NOT reset between searches, only the origin's is)
};

/** Scratch node of the sorted-star lists DAT_005b4578 / DAT_005b457c / DAT_005b4584 (24 bytes from the pool DAT_004e2a90): { dist(+0), flags(+4), star(+8), next(+0xc), head of its list (+0x10) }. */
export type StarNode = {
  dist: number;
  flags: number;
  star: Star;
  next: StarNode | null;
  list: AdjEdge[];
};
/** Edge in the adjacency list node+0x10 (12 bytes from the pool DAT_004e2aa0): { node(+0), dist(+4), next(+8) }; pushed at the head by 004942b0. */
export type AdjEdge = { node: StarNode; dist: number };

/** Ship-group node of a fleet's order list (fleet +0x34, next at +0x10). */
export type ShipGroup = {
  kind: number; // +0x00 order / group type byte (1,2,4,5,6,8 ... index of PTR_s_aisFighter_004ddc08)
  state: number; // +0x02 order state (0 free, 5 assigned to a target, 10 assigned to the home plan, ...)
  target: Star | null; // +0x04 target star
  design: ShipDesign; // +0x14 the ship design of the group
  count: number; // +0x24 ship count of the group (int)
  modules: number; // +0x21 colony module count byte (loaded by 004aa520, read against design +0x34)
  descent?: number; // +0x28 descent (invasion troop) module count byte (loaded by 004aa380, read against design +0x35); absent = 0, as a fresh native node
  dpn?: number; // +0x08 byte: the star slot (planet index) the order aims at; absent = 0
  range?: number; // +0x18 jump range (uint; optional until the ship cluster fills it); 004ab220 sets it from design +0x2c for non-player fleets
  owner?: Empire; // +0x20 (optional until the ship cluster fills it)
  loaded: number; // +0x2c int, the loaded fighter count that 00498880 divides
  children: ShipGroup[]; // +0x0c child list (escort groups, next at +0x10), head first; strength functions clamp their count to the design health
};

/** A fleet, element of the list DAT_005b4694 (next at +0x30). */
export type Fleet = {
  id: number;
  name: string; // +0x10
  groups: ShipGroup[]; // +0x34 order list, head first
  star: Star | null; // +0x38 location
  dest: Star | null; // = route[0] ?? null, kept in sync by 004ad960 (kept for the older readers)
  route: Star[]; // +0x3c route list (nodes {next, star}); non-empty = moving; the origin node is dropped by 004ad960
  plannedEnemyFleets?: Map<number, EmpireSet>; // not native: enemy fleet owners at each star when the player ordered this route
  progress: number; // +0x44 travel progress
  hopLength: number; // +0x48 length of the current hop (link dist)
  owner: Empire; // +0x4c
  owners: EmpireSet; // +0x50 the owners of the groups
  autoScout?: boolean; // not native: the player's fleet explores unknown stars on its own (playerscout.ts)
  autoTroops?: boolean; // not native: the player's fleet takes troops aboard and lands them on planets of races at war with the player where another player fleet waits (playertroops.ts)
  troopTarget?: Star; // not native: the star the auto-troops fleet is flying to
  idle?: { reason: IdleReason; star?: Star }; // not native: why the player's auto-colonizing or auto-scouting fleet got no order last time it was asked (playercolony.ts, playerscout.ts)
};

/** Why a player's fleet in an auto mode stands still: no colony target in range, no route to the one picked, waiting for colonists at `star`, no star in range to board colonists,
 *  no unknown star in reach, no refuelling star in reach; auto troops: no guarded enemy planet in reach, waiting for troops at `star`, no star in reach to board troops,
 *  an enemy fleet at the target `star`. */
export type IdleReason =
  | "noColonyTarget"
  | "noRoute"
  | "waitColonists"
  | "noBoardStar"
  | "noUnknownStar"
  | "noRefuelStar"
  | "noTroopTarget"
  | "waitTroops"
  | "noTroopStar"
  | "enemyFleetAt";

/** One posted message as data. `star` / `fleet` are the object the native ref points at (a fleet that died has none, like 00490e50). */
export type LogEvent = {
  id: number;
  kind: number;
  tick: number;
  text: string;
  args: string[];
  star: Star | null;
  fleet: Fleet | null;
  read: boolean;
};

/** Message log (00491900): ring of 1024 texts + parallel arrays; see messages.ts. */
export type MessageLog = {
  texts: string[]; // 0x586900, 100-byte entries, 1024 (text only, at most 99 chars)
  ref: (Fleet | Star | null)[]; // 0x5a0900/0x5a0904 (64-bit pair: object pointer + sign word); 00490e50 zeroes the pairs that name a deleted fleet; NOT compacted with the texts
  kind: number[]; // 0x59f900 message kind (not compacted either)
  count: number; // DAT_005b4554
  notifyKinds: Set<number>; // DAT_004ddc60 (native: a bit mask) the message kinds that raise the open-journal flag; the web game also pauses the clock for them (initial 0; the web game does not open a window, it only pauses)
  pauseEvent: LogEvent | null; // the first message of the running step whose kind has its pause bit; the clock takes it (and clears it) at the end of the step
  pausedBy: number | null; // not native: id of the event that stopped the clock (cleared when the clock runs again)
  events: LogEvent[]; // not native: the same messages as data (kind, tick, refs, template arguments) for the web journal; capped to the last MESSAGE_RING
  eventSerial: number; // id of the next event
  tick: number; // not native: the engine's current tick, stamped on every event (set by the clock before each step)
  upkeepWarned: boolean; // DAT_005b43b8: the "not enough resources for fleet upkeep" message (kind 3) was posted and the shortage has not ended since
  newFlag: boolean; // DAT_005b4512 set when a message of a filtered kind arrives; the host reads and clears it (and does the screen-specific flags 5b44e7 / 5b44ee)
};

/** Ship design as the AI reads it (the full record is Ship_Design in re/structs.h, size 0xf8). Fields are added by the ship cluster. */
export type ShipDesign = {
  id: number;
  invasionModules: number; // +0x35 byte
  colonyModules?: number; // +0x34 byte (optional until every design source fills it)
  health: number; // +0x48 int
  shipClass: number; // *(*(+0x74)+0xe0)+0x20 hull class of the design (2 = ship, 3 = heavy, else small), selects the strength scaling of 00499070
  fuelTank?: number; // the fitted tanks' volume of a design that has no `items` (a stock design: summed from its layers)
  scannerRange?: number; // +0x3c scanner range (0 = no scanner)
  speed?: number; // +0x30 uint (createDesign f30 = 3 * v): 004aa780 takes the minimum over a fleet's groups (optional until the design source fills it)
  range?: number; // +0x2c (optional until the ship cluster fills it) jump range (uint), copied into the groups of non-player fleets by 004ab220
  refs?: number; // +0xf0 (optional until the ship cluster fills it) number of ship groups using the design (004aa960 decrements it)
  satelliteBays?: number;
  hangarLimit?: number; // +0x60 int, read by 0049e380 (design type 4 / sub 0 of the race), capped at 300
  attack: number; // +0xb0 double
  defence: number; // +0xb8 double
  name: string; // +0x04 design name (logs only)
  capacity: number; // +0xac int, half of it is the capacity read by 004976f0
  productionCost?: number; // +0xe8, absent in older saves
  costs: [number, number, number, number, number]; // +0xc0, +0xc8, +0xd0, +0xd8, +0xe0 double resource costs (004976f0)
  bodyId?: number; // *(+0x74)+0x158 body record id; a ship order's item type is bodyId + 1000 (004234c0)
  layout?: import("./designeditor").PlacedItem[][]; // a Constructor design: the placed items per deck (the editor's draft; `items` is the flat list)
  items?: { tech: string; forClass: number }[]; // the fitted equipment (not a native field: the record keeps it as the item list); lets a design be shown / edited as a draft
  shieldReload?: number; // +0x54 shield reload (int); a design with a shield (> 0) costs more fleet upkeep (004251c0)
  sizeIndex: number; // *(*(+0x74)+0xe0)+0x24 hull size index into HANGAR_DIVISOR (DAT_004e21f0)
  combat?: DesignCombat; // what the tactical battle reads (battle/combat.ts); absent for a design source that does not carry it
};

/** DAT_004e21f0 int table indexed by the hull size index (read from Remember.exe .data; 11 and 12 entries are not read by the AI): the divisor of 00498880 and 0049e380. */
export const HANGAR_DIVISOR = [10, 15, 25, 40, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 1024] as const;
/** Stored satellites travel as children for upkeep and saves, but never occupy fighter space or fight. */
export const isSatellite = (ship: ShipGroup) => ship.design.sizeIndex === 9;
export const isHangarCraft = (ship: ShipGroup) => !isSatellite(ship);
export const hangarDivisor = (d: ShipDesign): number => HANGAR_DIVISOR[d.sizeIndex];

/** Plan node written by 00496170, 0x18 bytes: { empire +0, kind +1 (index of PTR_s_aisFighter_004ddc08), sub +2, flag +9, target +4, next in bucket +0xc, serial +0x18 }; bytes +8 and +0x10..+0x17 are zero. */
export type PlanNode = {
  empire: Empire; // +0x00 (ECX)
  kind: number; // +0x01 (EDX)
  sub: number; // +0x02 (stack arg s_8)
  target: Star | null; // +0x04 (stack arg s_c)
  flag: number; // +0x09 (EAX; 3 = home plan)
  serial: number; // +0x18 (DAT_005b4588++)
  dpn?: number; // +0x08 star slot the plan aims at (aistate.dat `DPN`); absent = 0
  build?: ShipDesign | null; // +0x10 design to build (aistate.dat `Build`); absent = none
  buildStar?: Star | null; // +0x14 "BuildStar" (aistate.dat); native nodes made by 00496170 hold zero there, which absent / null both mean
};
/** Bucket of a queue (004af350): nodes sharing one target (bucket key = node +4), appended at the tail; buckets are pushed at the head of the queue. */
export type PlanBucket = { key: Star | null; nodes: PlanNode[] };
/** The four queues of an empire at DAT_00608bf0 / bf4 / bf8 / bfc + e*0x10, head bucket first. */
export type PlanQueues = {
  q0: PlanBucket[];
  q1: PlanBucket[];
  q2: PlanBucket[];
  q3: PlanBucket[];
};

/** An invasion record (native 0x1c bytes, free list DAT_004e2ab8; lists in DAT_005a2cd4[e]). Same fields as the aistate.dat InvasionPlan block. */
export type InvasionRecord = {
  target: Star; // +0
  start: Star | null; // +4 StartStar
  value: number; // +8
  primary: boolean; // +0xc
  plannedEnemies: EmpireSet; // +0x10
  executing: boolean; // +0x14
};

/** Per-empire AI state. */
export type AiEmpire = {
  cooldown: number; // DAT_005a2cc0[e] (ushort)
  due: boolean; // DAT_005a2c34[e]
  strength: number; // DAT_005a2d48[e] (float, summed by 0049ffa0)
  plans: PlanQueues; // 608bf0..bfc + e*0x10
  invasions: InvasionRecord[]; // DAT_005a2cd4[e]: the empire's invasion records, head first (native: singly linked through +0x18); reset empty by 00496100
  intel: number; // DAT_005e13a0[e*0x2a] race intel record, as far as the AI reads it (0 until created)
};

/** Globals of the route search (c18): DAT_005a9be4 visited mask, DAT_005a9be0 destination, DAT_005a9be8 length limit (unsigned), DAT_005a9bdc blocking-owner mask,
 *  DAT_005b46a4 cache stamp (tick) and the 10-entry StarIsReachable cache DAT_00608b50 (stride 0x10: from, to, empire, result byte). */
export type ReachState = {
  empire: Empire; // DAT_005a9be4 visited mask: only ever the searching empire's own bit
  dest: Star | null;
  limit: number;
  blocked: EmpireSet;
  stamp: number;
  cache: { a: Star | null; b: Star | null; e: number; ok: boolean }[];
};

/** The whole galaxy as the AI sees it. */
export type Galaxy = {
  empireHistory?: import("../empireHistory").EmpireSeries[];
  relics?: { planets: EconPlanet[]; held: number; holder?: number };
  victory?: import("../winConditions").Victory;
  temporal?: Record<number, import("../types").TechState & { discoveryAnnounced?: boolean }>;
  gateCaptured?: Record<number,number>;
  conquestLeader?: number;
  scoreReference?: import("../score").ScoreReference;
  conquestStart?: number[];
  attackScores?: Record<number,Record<number,import("./willingness").AttackScore>>;
  mergers?: import("../mergerHistory").MergerHistory[];
  stars: Star[]; // DAT_005b456c list order
  fleets: Fleet[]; // DAT_005b4694 list order
  races: RaceRow[]; // DAT_00608c80, 9 rows
  scientificExchange?: boolean; // not native: the "Scientific exchange" rule (engine/scientificExchange.ts) replaces the original quarter-of-the-best-partner bonus; set by the setScientificExchange command
  separateColonyFleets?: boolean; // not native: every new player ship with colony modules starts its own fleet instead of joining a resting fleet of the same design (shiporders.ts shipBuilt); set by the setSeparateColonyFleets command
  ai: AiEmpire[]; // 9 rows
  player: Empire; // _DAT_005a9bec the local (human) empire
  serial: number; // DAT_005b4588 plan serial counter
  starList: StarNode | null; // DAT_005b4578 head of the sorted-star scratch list (00497a10), next at node +0xc
  valueList: StarNode | null; // DAT_005b457c head of the star-value list (00497e60)
  distCache: StarNode[]; // DAT_005b4584: cache of distance-sorted lists built by 00498110, most recently used first (entry = {list head, next}); a list's head node is its start star
  lastListHead: StarNode | null; // DAT_005b4574 the list head the last list builder left behind (00497a10 / 00497e60 / 00498110 store it)
  /** DAT_004dd17f as a number: native saves it as "AISkill" (aistate.dat); partnerMode below is its non-zero test, the attacker orders (0049bfc0) compare it > 1. The engine fills it from EngineInit.aiSkill. */
  aiSkill: number;
  tuning?: (Partial<import("./tuning").AiTuningValues> | undefined)[]; // per empire, custom difficulty (tuning.ts); unset = the game's aiSkill and the native constants
  partnerMode: boolean; // DAT_004dd17f (copied from DAT_004dcf07 by start_new_game): 00496440 also lets partners of the owners through
  linkStats: { mean: number; min: number; max: number }; // DAT_005a9510 mean link length (after Star::Normalize), DAT_005a727c min, DAT_005a950c max
  planets: EconPlanet[]; // DAT_0050aba8 planet array in NATIVE order (stars in reverse file order, planets of a star contiguous in slot order); filled by the engine
  reach: ReachState; // 004af0b0 / 004aeb80 / 004aed80 globals
  messages: MessageLog; // 00491900 ring
  science: ScienceModel; // the tech list / scientists of 0048bb80 (science.ts); the engine fills it from science.dat (buildScienceModel). Its player slots are not read: see playerResearch
  /** The player's research (the economy's ResearchView, the same object as EngineCtx.research): the one record of what the player researched. The player's slots of
   *  `science` (+0x90/+0xb4/+0xd8[player]) are not kept up to date, so every "is it researched" question for the player goes through isTechResearched. */
  playerResearch?: import("../types").ResearchView | null;
  nextDesignId: number; // DAT_005b4050: id of the next created design (createDesign env.nextId; the step glue increments it)
  designGeneration: number[]; // DAT_00501328[race * 11 + bodyType]: design generation counter per body (env.generation, name suffix G%d)
  fleetCounter: number; // DAT_004dd5c4 ("N%i" fleet names, +2 per created fleet)
  loading: boolean; // DAT_005b4522 true only while a saved game is loaded
  designVariants?: Record<number, { extras: ShipDesign[]; next: number }>; // per designIndex, next 0 selects the regular design
  designs: (ShipDesign | null)[]; // DAT_005e13a0 race design table, DESIGNS_PER_RACE (0x2a) entries per race, index = race*0x2a + type*6 + sub; entries are created lazily by 00494df0
  hiddenStockDesigns?: string[]; // stock designs ("<bodyId>/<name>") the player deleted in the Constructor: it lists them no more (deleteDesign with bodyId hides, saveDesign of the same name and hull shows again)
  mergedRaces?: number[]; // races whose hulls the player acquired through diplomacy
  playerDesigns?: ShipDesign[]; // the local player's own designs made in the Constructor (not in the race table; the project window's ship picker lists them), see playerdesign.ts
  valueTick: number; // DAT_004ddc30 the tick of the last 004965f0 slot-value refresh (starts at -1, so the first call refreshes)
  rel: { stamp: number[]; value: number[] }; // DAT_005b4b38 / DAT_005b4b3c per empire: tick of the cached "GET RELATIONS VALUE" and the value (stamp starts at -1)
};

/** Group order types (group byte +0x00, index of PTR_s_aisFighter_004ddc08) the order handlers dispatch on. */
export const GroupKind = {
  Fighter: 0,
  Colonizer: 1,
  ColonyShip: 2,
  Defender: 3,
  Attacker: 4,
  BigAttacker: 5,
  Invader: 6,
  StateSeven: 8,
} as const;

/** Group order states (group byte +0x01). The meaning is per handler; the names say what the fleet is doing in that state. */
export const GroupState = {
  Free: 0, // no order, the handler picks one
  FreeStarTrip: 1, // kindOneOrders: heading to a free star
  Colonize: 2, // colonyShipOrders: heading to the colony target
  Guard: 3, // defenders / fighters pinned to the star they protect (dangerfleet assigns it, forces counts it)
  Attack: 4, // attackers / invaders: heading to the star to attack or invade
  GoToStar: 5, // heading to an own / presence star (invasion start, return home, gift)
  Supply: 6, // colonyShipOrders / invaders: heading to a star that pays for it; attackers: hangars full, waiting for fighters
  StateSevenTrip: 7, // stateSevenOrders: travelling to the target
  HoldStar: 8, // attackers: guarding a star and keeping invaders coming
  Refill: 9, // attackers: strength below three quarters, heading to a refill star
  AwaitInvasion: 10, // waiting at the invasion start for the invaders to go
} as const;
