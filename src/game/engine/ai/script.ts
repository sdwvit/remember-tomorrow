// The scenario script layer the AI asks questions of (native 0044bdc0 runs one statement of the event scripts in game/rtq.gen;
// the answer cells DAT_005b4b28 (0 = answered) / DAT_005b4b30 hold the reply).
//
// Two seams:
//  - ScriptHost: what the engine (rt-w3) calls. `ask` runs one statement; undefined = nobody answered (DAT_005b4b28 stays 1).
//  - ScriptEngineState: what the script VM (rt-w2, engine/ai/vm) calls back. One method per native UserFunc id
//    (g_0044d3a0, switch on id-1; unknown ids raise "Error in UserFunc: unknown IDCode %i" natively and throw here).
//    The VM only knows the ids; the engine implements them against its own model. Status: DRAFT, ids decoded from
//    the native switch; semantics of the diplomacy table are partly inferred and marked "?".
//
// The host speaks booleans/null; the VM alone maps them to the script world's -11111 (true) / -11110 (false) cells.
// STATUS (w1, 2026-12-13): the VM is bound. scriptbind.ts is the ScriptEngineState over the Galaxy (all ids 19-77 and 80), vmhost.ts creates the VM host
// (new game startup statements), the script clock runs from step 0044bbc0 (ScriptHost.tick).
//  - Ids 48/65/66/67/71/75 resolved from the native code (see their doc comments). Id 65 (g_0044c640, the duel against the race's design) opens the
//    battle screen and the script run waits for its result (startStrongestDesignBattle with `resume`); without the screen it is resolved from the ships' strengths.
//  - Conversations (SAY / SAYTO / menus) only open when the player is a party. The run parks on them (ScriptHost.pendingDialog / answerDialog) until the player answers, like native
//    Execute blocking in 0044ef60; see vm/README.md for what the callers above the run (the AI turn) see meanwhile.
//    The native pre / post show hooks (DAT_005b43f8 / 43f4) are taken to be the two empty top-level trees of rtq.gen (unverified).
//  - Time patterns "(ADD (T71 'L') n)" are timers of the script clock (Interpreter.advanceTime), they never match a statement. The text form "T<digit>" (a clock
//    that counts an argument other than the tick) is not ported: only the tick event (argument 0) exists.
//  - Native conversation extras not ported: secondary text buffer (Execute 0x10 / 0x16), the "~IND" computed method name of copyMethod.
// Rules for this file: names say what the call does (native id/address in one comment), no bare-number switches.
import type { Fleet, Star } from "./model";
// Race slot arguments index RACES (../races.ts); EMPIRE_COUNT bounds them.
export type { Race } from "../races";

/** One argument of a script statement / event (the 0x18-byte node of 0044bdc0 / 0044bef0's list): `kind` is the script world cell the value lands in (0, 1, 2: the first field of the node, not a type); the value is a number, or a Star / Fleet the VM host turns into a handle. */
export type ScriptArg = { kind: number; value: number | Star | Fleet };

export interface ScriptHost {
  /** Run one statement (0044bdc0) with its argument list (head first); the reply value, or undefined when no handler answered (DAT_005b4b28 stays 1). */
  ask(statement: string, args?: ScriptArg[]): number | undefined;
  /** Advance the script clock (native 0044bbc0 -> 0044b190 with one time unit: every 10th tick, phase 3): `ADD 'T' n` timers count down and fire. */
  tick?(units: number): void;
  /** The player conversation a script run is parked on (native: Execute blocks in 0044ef60 until the key), or null. The engine shows it and stops the clock. */
  pendingDialog?(): DialogRequest | null;
  /** The player picked an option (its value): the parked run continues. */
  answerDialog?(choice: number): void;
  /** The player asks `race` for an audience: runs the race's MainConv method (the talk menu: attache / politics / economy / end), which parks as a conversation. */
  talkTo?(race: number): void;
  /** Tests only: the interpreter behind the host (script attributes). */
  debugVm?: import("./vm/interp").Interpreter;
  /** The script world for a save (RT-199): the VM and its handle table; absent for a host without a VM. */
  world?: { vm: import("./vm/interp").Interpreter; handles: import("./scriptbind").Handles };
}
export const unansweredScript: ScriptHost = { ask: () => undefined };

// Per-race diplomacy table (native DAT_00608c80, stride 0x38: masks c80/c84/c8c/c90, pair byte array c88, active c95, name):
// not declared here. Race arguments are slots into RACES / EMPIRE_RACES of ../races.ts (the single race declaration).

/**
 * UserFunc calls. Ids are native ids (the `v` of a type-49 node); only the ones rtq.gen uses are listed.
 * Race arguments are slots into RACES. Queries return booleans (the VM maps them to the script's true/false cells).
 * Pair state (diplomacy table DAT_00608c80, one record per race): war, allied, contact, proposal-pending are symmetric
 * flags per race pair, and each pair also has a partnership level byte (3 after an alliance).
 */
export interface ScriptEngineState {
  // ---- race records (ids 20-24)
  /** id 20: copy a name into the race record. */
  setRaceName(race: number, name: string): void;
  /** id 21 (g_00433320): redraw the diplomacy screen for this race (UI, rects only). */
  selectRaceInDiplomacyScreen(race: number): void;
  /** id 22 / 23: mark the race active / inactive (c95). */
  setRaceActive(race: number, active: boolean): void;
  /** id 24: reset the race's pair records and clear its bit in every other race's flags. */
  clearRaceFromAllTables(race: number): void;

  // ---- race pair state (ids 25-38)
  /** id 25: the two races have met. */
  hasContact(a: number, b: number): boolean;
  /** id 26: allied. */
  isAllied(a: number, b: number): boolean;
  /** id 27: at war with anyone. */
  isAtWarWithAnyone(race: number): boolean;
  /** id 28: at war with each other. */
  isAtWar(a: number, b: number): boolean;
  /** id 29: declare war: contact + war both ways; alliance, partnership level and proposals cleared both ways (proposal clearing is real: case 0x1c has no break and runs on into case 0x24 = id 37, verified in fn_0044d3a0.c, which fulldiff matches to the exe). */
  declareWar(a: number, b: number): void;
  /** id 30: end the war both ways. */
  makePeace(a: number, b: number): void;
  /** id 31: clear the alliance flag both ways. */
  breakAlliance(a: number, b: number): void;
  /** id 32: contact + allied both ways, partnership level 3 both ways. */
  makeAlliance(a: number, b: number): void;
  /** id 33: mark contact both ways. */
  markContact(a: number, b: number): void;
  /** id 34: set the partnership level byte both ways (ignored when out of range). */
  setPartnershipLevel(a: number, b: number, level: number): void;
  /** id 35: partnership level of a towards b, 0 when out of range. */
  partnershipLevel(a: number, b: number): number;
  /** id 36: set the proposal-pending flag both ways. */
  setProposalPending(a: number, b: number): void;
  /** id 37: clear the proposal-pending flag both ways. */
  clearProposalPending(a: number, b: number): void;
  /** id 38: proposal pending from a to b. */
  hasProposalPending(a: number, b: number): boolean;

  // ---- research (ids 39-40); tech names are the game's design/technology names, 'NONE' means no goal
  /** id 39: set the technology the race researches next (looked up by name, DAT_005e1344[race]; unknown name = none). */
  setResearchGoal(race: number, techName: string): void;
  /** id 40: the race already has the named technology (false when the name is unknown). */
  hasTechnology(race: number, techName: string): boolean;

  // ---- invasion plans (id 80)
  /** id 80 (g_0049f2e0 -> g_004947d0): drop the race's current invasion plan when it has one that is active and not yet launched (frees the plan, logs "deleting Invasion plan"). */
  abandonInvasionPlan(race: number): void;

  // enumerations (41-46): each returns object handles in native list order; the VM fires "enumerate callback" once per handle.
  // `race` null = every race (native -1).
  /** 41: stars (0044d3a0 case 0x28: star list +0x78, mask +0x94 has the race bit). */
  starsKnownTo(race: number | null): number[];
  /** 42: planet slots owned by the race, across all stars (case 0x29: slot owner byte +0xad). */
  planetSlotsOwnedBy(race: number | null): number[];
  /** 43: fleets of an active race (case 0x2a: fleet list +0x30, owner byte +0x4c). */
  fleetsOfRace(race: number | null): number[];
  /** 44: fleets at one star (case 0x2b: star +0x88, next +0x40). */
  fleetsAtStar(star: number, race: number | null): number[];
  /** 45: groups of an object, each with its member handles (case 0x2c: list +0x34, members +0xc). Callback fires for the group, then each member. */
  groupsOf(object: number): { group: number; members: number[] }[];
  /** 46: ships on the global ship list whose battle slot matches (case 0x2d). */
  /** Id 0x2d: the player's designs of one hull class (null: all); the argument is a hull class although the callback table calls it a race. */
  shipsOfRace(hullClass: number | null): number[];

  // ---- planets, fleets, designs, text (ids 47-65, 68-77). Handles are opaque numbers the host hands out; the VM never looks inside.
  // "planet" = a record of the native array DAT_0050aba8 (the host's galaxy.planets index); star/fleet/group/design = host-chosen handles.
  /** 47: the star a planet belongs to (case 0x2e: planet +0x78). */
  starOfPlanet(planet: number): number;
  /** 48: truncated float at planet +0x10 + 4 * index (case 0x2f): one of the nine per-planet-type growth values copied from the planet-type record (index 0..8). */
  planetAuxStat(planet: number, index: number): number;
  /** 49: truncated stock/production float at planet +0x34 + 4 * resource (case 0x30; index 5 = +0x48, 7 = +0x50). */
  planetResource(planet: number, resource: number): number;
  /** 50: truncated float at planet +0x5c (case 0x31; mirrors every +0x50 deduction). */
  planetResourceTotal(planet: number): number;
  /** 51: sum of one resource over the planets a race owns, truncated (g_004312e0). */
  raceResourceTotal(race: number, resource: number): number;
  /** 52: add `amount` of a resource spread evenly over the race's planets (remainder to the first); returns the per-planet share (g_004313c0). */
  distributeResource(race: number, resource: number, amount: number): number;
  /** 53: take `amount` of a resource from the race's planets pro rata; returns the part that could not be covered (g_004314f0). */
  withdrawResource(race: number, resource: number, amount: number): number;
  /** 54: set the owner of a planet slot, then run the ownership-change routine 0042f580 (rebuilds the build queue; `loseBuildings` rolls 50% per queued item). Returns that routine's result. */
  setPlanetOwner(planet: number, owner: number, amount: number, loseBuildings: boolean): number;
  /** 55: how many queue items of one type a planet has (g_00424d50). */
  queuedItemCount(planet: number, itemType: number): number;
  /** 56: does a star hold a fleet of an active race (null = any race)? (case 0x37) */
  hasFleetAtStar(star: number, race: number | null): boolean;
  /** 57: attack strength of a fleet times 100, truncated (g_004991c0 first output). */
  fleetAttackPercent(fleet: number): number;
  /** 58: race that owns the design of a ship group (case 0x39: group +0x14 -> design +0x74 -> +0xe0 -> +0x24). */
  raceOfShipGroup(group: number): number;
  /** 59: race that owns a design (case 0x3a). */
  raceOfDesign(design: number): number;
  /** 60: does the race have a presence at the star (owner or fleet)? (case 0x3b: star +0x94 bit) */
  hasPresenceAt(star: number, race: number): boolean;
  /** 61: name text of a star / fleet / design handle; "" for handle 0 (case 0x3c: +0x10). */
  nameOf(object: number): string;
  /** 62: star with this name (case-insensitive), 0 when none (g_00492890). */
  starByName(name: string): number;
  /** 63: owner race of a fleet (case 0x3e: fleet +0x4c). */
  fleetOwner(fleet: number): number;
  /** 64: unlink a ship group from its fleet and recompute the fleet's owner mask; with `release` also recycle the group (g_004aa840 / g_00422ae0). */
  removeShipGroup(fleet: number, group: number, release: boolean): void;
  /** 65: g_0044c640(race) (case 0x40): finds the kind-'o' design of a race below 4 with the largest double at +0xb0, then sets up two 20-ship fleets
   *  (that design against race's fleet DAT_005e13a4) and runs the battle (StartE1XE, g_0045e1c0). Returns the battle result byte (0045e1c0: 1 = the first side,
   *  the strongest design, has no ship left), 1 when no such design exists.
   *  With `resume`, a host that can show the battle screen starts the fight there and returns null: the script run waits, and `resume(result byte)` continues it when the
   *  player has fought it. Without it, or when the screen cannot be used, the answer comes at once. */
  startStrongestDesignBattle(arg: number, resume?: (result: number) => void): number | null;
  /** 68: design of a race by body type and sub index, created lazily by 00494df0 (g_00494a20; type 8 is read as 5). */
  designOf(race: number, bodyType: number, sub: number): number;
  /** 69: design with this name, 0 when none (g_004222f0). */
  designByName(name: string): number;
  /** 70: name of a design (case 0x45: +4). */
  designName(design: number): string;
  /** 71: hull-class name for a hull-size index, 0..10, larger clamped to 10 (g_004222d0: table 004e1d98, e.g. 0 Fighter .. 10 Orbital platform). */
  hullClassName(typeIndex: number): string;
  /** 72: entry of the native text table PTR_DAT_004e20f0 (case 0x47). */
  stringTableEntry(index: number): string;
  /** 73: design stat: index 8 = +0xac (int), 0..4 = doubles at +0xc0 (truncated); 0 for a null design or other index (case 0x48). */
  designStat(design: number, index: number): number;
  /** 74: shortest build time of a design over the race's planets (g_00431620 minimum output). */
  shortestBuildTime(design: number, race: number): number;
  /** 75: queue a plan node of kind 'o' (0x6f) for empire `object` and store `value` (a design) at plan +0x10 (case 0x4a; addPlan 00496170). Returns the object. */
  queuePlanValue(object: number, value: number): number;
  /** 76: hand everything of one race to another: planet slots, knowledge masks, fleets and their groups (case 0x4b). */
  reassignRace(from: number, to: number): void;

  // ---- race flag (ids 66-67)
  /** id 66 / 67: set / clear the per-race `noHeavyShips` flag DAT_00608c94 (RaceRow +0x14): while set the race's planets deliver no ship of hull-size index above 4 (004ae5b0). */
  setNoHeavyShips(race: number, on: boolean): void;
}

/**
 * The player-facing conversation seam: SAY text and SAYTO options are collected by the VM; showing them is the UI's job
 * (native 0044ef60 draws the menu and waits for Enter). `waitForChoice` false = show only (value ignored).
 */
export interface ScriptDialog {
  show(text: string, options: { label: string; value: number }[], waitForChoice: boolean): number;
}
/** A conversation the script run waits on (the engine shows it as a modal and answers with the picked option's value; show-only conversations ignore the value). */
export interface DialogRequest {
  text: string;
  /** The text as the script said it, one entry per SAY statement (their concatenation is `text`): a translation table looks the pieces up one by one, since a sentence may embed a race name. */
  parts: string[];
  /** `labelParts` are the pieces of `label` (their concatenation), see `parts`. */
  options: { label: string; labelParts: string[]; value: number }[];
  waitForChoice: boolean;
  /** The script object the conversation runs in (`this` of the rule: a race's class scope, race + 2); see `raceOfScript` in engine/views/dialogView.ts. */
  speaker: number;
}

/** Default state: every call throws, so an unported id is loud (no invented values). */
export const unportedEngineState: ScriptEngineState = new Proxy({} as ScriptEngineState, {
  get: (_target, name) => () => {
    throw new Error(`ScriptEngineState.${String(name)} not bound`);
  },
});
