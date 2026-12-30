// Contract of the interactive tactical battle (RT-190), engine side <-> battle screen. The screen only reads a BattleView and sends BattleCommands; it never touches the sim.
//
// Native shape (scoped from 004aae30 / 0044c470 / StartE1XE 0045e1c0 / frame loop 0045ac70): the player enters a real-time fight when a fleet meets a hostile one at a star (BattleHost.interactiveBattle).
// 004aae30 builds the two ship lists (the player's side DAT_0051a444 and the other DAT_005193dc, whose ships 0045deb0 sends off when they are losing; each ship a 0x6d0-byte record linked by +0x6cc), StartE1XE runs frames
// (0045ac70: per frame the ship AI 0047a330, movement 004720f0, weapons 0047fb10, collisions 00465cc0, projectiles 0045d230, until a side has no ships on the field: destroyed or retreated)
// and returns true when the other side is empty; 004ab510 then applies the losses to the star's fleets and the script event "BATTLE FINISHED" goes out.
// Plain JS numbers; positions are in world units of the arena (the arena is 768 x 576; ranges and speeds are the native numbers scaled to it, see sim.ts).

export type BattleSide = "player" | "enemy";
export type ShipId = number;

/** z is optional (default 0): the screen may draw in 3D, the sim stays flat. */
export type Vec2 = { x: number; y: number; z?: number };

/** The hull classes the screen draws differently (native design class, see ai/createDesign). */
export type BattleHullClass =
  "fighter" | "frigate" | "cruiser" | "carrier" | "defender" | "base";

export type BattleShip = {
  id: ShipId;
  side: BattleSide;
  race: number; // index into RACES
  name: string; // design name
  hullClass: BattleHullClass;
  /** Native hull type and surviving ships in this battle group. */
  typeNo?: number;
  shipCount?: number;
  /** The design's body record id (race * 16 + type number, ShipDesign.bodyId): picks the isometric sprite set on the screen. */
  bodyId?: number;
  /** The ship's radius in field units (native 2 + width / 64 by body type); the screen draws the sprite 2 * radius across. Absent: the screen derives it from bodyId. */
  radius?: number;
  /** The design's weapons with the number of barrels, as the fleet info card lists them (native weapon names). */
  weapons?: { name: string; count: number }[];
  /** The reach of each of its weapons in field units from its centre (range * fieldScale + radius, as sim fire measures it), distinct, short to long. Absent = no weapons. */
  ranges?: number[];
  /** Detection radius in arena units. */
  scannerRange?: number;
  /** This ship can leave the battle by the retreat link. */
  canRetreat?: boolean;
  pos: Vec2;
  /** Heading in radians, 0 = +x, counter-clockwise. */
  facing: number;
  speed: number; // world units per tick, current
  designSpeed?: number; // constructor engine rating (+0x44)
  hangarLimit?: number;
  /** Hit points: the group's health (native group +0x24, ship record +0x44, 004720f0), 0 when destroyed. maxHp is the full health of its ships (ships x design health), above hp when it came in damaged. */
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  /** The ship's own current target, null when it has none. */
  targetId: ShipId | null;
  /** What the ship is doing now: its standing order or the automatic behaviour. */
  action: "idle" | "moving" | "attacking" | "retreating" | "destroyed";
  /** Where a move order leads, null when there is none. */
  destination: Vec2 | null;
  /** Remaining displacement to the clicked copy of the destination. */
  moveDelta?: Vec2;
  continueStraight?: boolean;
  /** The enemy ship an attack order points at (the screen's red dashed order line), absent or null when there is none. */
  attackId?: ShipId | null;
  /** Fighters launched from a carrier: the carrier's id. */
  carrierId: ShipId | null;
  /** In a carrier's hangar (not on the field, cannot be hit or fire) until launched. Absent = false. */
  docked?: boolean;
  /** Left the battle by retreating (flew off the field, or was docked in a carrier that did): off the field, cannot be hit or commanded, still a survivor. Absent = false. */
  retreated?: boolean;
  /** The standing order the ship carries out (the player's command). Absent = "none". */
  order?: BattleOrderKind;
  /** Whether the ship acts by itself (default) or only on the player's orders (native "Act independently" / "Act on command"). Absent = "independent". */
  autonomy?: "independent" | "on-command";
  /** Missile policy (native "Allow missiles" / "Allow one missile" / "Forbid missiles"). Absent = "allow". */
  missiles?: "allow" | "allow-one" | "forbid";
};

export type BattleOrderKind =
  "none" | "move" | "attack" | "escort" | "wait" | "hold" | "toHangars" | "retreat";

/** The formations of the native panel (004773f0): the selected ships line up around their centre, facing the enemy. */
export type BattleFormation =
  | "front"
  | "scatter"
  | "phalanx"
  | "hammer"
  | "wedge"
  | "reinforcedPhalanx"
  | "tripleHammer";

export type BattleProjectile = {
  id: number;
  side: BattleSide;
  kind: "beam" | "bolt" | "rocket";
  pos: Vec2;
  facing: number;
  /** For a beam: where it ends this tick. */
  to: Vec2 | null;
  /** The weapon that fired it (catalogue name and hull class), so the screen can draw it in the weapon's own look; absent = unknown weapon. */
  weapon?: { name: string; forClass: number };
  /** Native frames since it was fired (an impulse shot grows with age, 0047df10). */
  age?: number;
  /** Beam: its life in native frames (5, or 10 at a big hull, 00471f50) and the frames left of it; the pulse runs from the shooter to the target as `left` falls (00472360). */
  life?: number;
  left?: number;
  /** Beam: weapons in the turret, drawn side by side 5 native units apart. */
  count?: number;
  /** Rocket: where it was the last few ticks, newest first (its smoke trail, 00464990). */
  trail?: Vec2[];
};

/** A shot's sound (the weapon's CWReg Sound, played where it was fired: 00471f50 / 00465090 -> 0046a380). */
export type BattleSound = {
  /** The sound's name: public/audio/sfx/weapons/<name>.ogg. */
  name: string;
  pos: Vec2;
};

/** What a hit or a kill leaves on the field for a moment (native explosion list, 0047a2b0 / 0047a2f0 / 0047a4e0, drawn by 0047a470).
 * kind 0 rocket hit on a bare hull, 1 shot or beam hit on a bare hull, 2 hit on a shielded ship (a shield flash), 4 ship destroyed. */
export type BattleEffect = {
  id: number;
  kind: 0 | 1 | 2 | 4;
  pos: Vec2;
  /** Native frame counter, from 1; the effect ends at its kind's frame count. */
  age: number;
  /** Half its size in native units (kind 4 and 2: half the ship's native width). */
  half: number;
  /** The ship hit or destroyed (kinds 2 and 4). */
  shipId?: ShipId;
  /** Kind 2: the ship's centre at the hit (pos is the hit point); the flash faces away from it (0047a580). */
  center?: Vec2;
  /** The ship's native body type number (kind 2: a small craft's flash is wider). */
  typeNo?: number;
};

export type BattleResult = {
  /** "won" = the enemy side has no ships left, "lost" = the player's side has none, "retreated" = the player left the field with the survivors. */
  outcome: "won" | "lost" | "retreated";
  /** Ships of the player's side still alive, by design name and count; the star's fleets are reduced to these. */
  playerSurvivors: { name: string; count: number }[];
  enemySurvivors: { name: string; count: number }[];
  /** Each side entry's health left (the group's +0x24), in the side list's order, 0 = destroyed; the stacks are set to these one by one.
   * Absent (a stub result) = the by-name totals above are handed out over the stacks. */
  playerHealth?: number[];
  enemyHealth?: number[];
  ticks: number;
  /** Every ship of both sides as the fight ended, with what it did (the screen's after-battle report). Absent = not recorded. */
  stats?: BattleShipStats[];
};

/** Shots of one weapon kind: fired, and how many of them reached their target (the rest missed or lost their target). */
export type BattleShotStats = { fired: number; hit: number };
/** Damage split into what the shield took and what came off the hull (the group's health, so hull damage is ships lost). */
export type BattleDamage = { shield: number; hull: number };

/** One ship (stack) of the fight, as the after-battle report lists it. */
export type BattleShipStats = {
  id: ShipId;
  side: BattleSide;
  race: number;
  name: string;
  hullClass: BattleHullClass;
  /** The native body type number (design sizeIndex, 0 fighter .. 10 orbital platform; BODY_TYPE_NAMES in game/ships/hulls.ts names it). */
  typeNo: number;
  /** Ships in the group at the start and at the end: its health over the design's health, rounded up. */
  start: number;
  left: number;
  /** The group's hit points: the full health of its ships (maxHp) and its health at the end. */
  hull: { start: number; left: number };
  /** destroyed; retreated (left by the retreat link, with what was left of it); damaged (lost some of its health); intact. */
  fate: "destroyed" | "retreated" | "damaged" | "intact";
  /** It spent the whole fight in its carrier's hangar. */
  neverLaunched?: boolean;
  /** beam = laser, bolt = impulse (plasma), rocket = missile. */
  shots: Record<BattleProjectile["kind"], BattleShotStats>;
  dealt: BattleDamage;
  taken: BattleDamage;
  /** Enemy stacks it finished off. */
  kills: number;
  /** The ship whose shot destroyed it. */
  killedBy?: ShipId;
};

/** The whole state the screen draws; a fresh object every tick (the screen may keep the previous one for interpolation). */
export type BattleView = {
  tick: number;
  /** The arena in world units; (0, 0) is the top left; the whole native field of the battle is shown (sim.ts fieldScaleOf). */
  arena: { width: number; height: number };
  starName: string;
  ships: BattleShip[];
  projectiles: BattleProjectile[];
  /** Explosions and shield flashes still showing. Absent = none. */
  effects?: BattleEffect[];
  /** Arena units per native unit (sim.ts fieldScaleOf): the screen sizes native-sized effects with it. Absent = 1/16. */
  fieldScale?: number;
  /** The shots fired during the `step` call that returned this view, for the screen to play; absent = none (view() never carries them). */
  sounds?: BattleSound[];
  /** Races fighting on each side (allies share a side). */
  sides: { player: number[]; enemy: number[] };
  /** Ids the player currently has selected (the engine keeps the selection so a reload of the view does not lose it). */
  selected: ShipId[];
  paused: boolean;
  /** True while the player may still arrange ships before the fight (native: "You can position your ships before the battle begins"): the clock does not run, move commands place ships at once, `start` ends it. */
  deployment?: boolean;
  /** During deployment: the player's half of the field (arena x from x0 to x1, any y), the only place its ships may be put. Null or absent otherwise. */
  deployZone?: { x0: number; x1: number } | null;
  /** The ten control groups (native Create group / Group n), each a list of ship ids; index 0 = group 1. */
  groups?: ShipId[][];
  /** True when the player may still order a retreat (a retreat link exists). */
  canRetreat: boolean;
  /** Real ms until the fight times out and both sides disengage (the sooner of the 20-minute cap and the 5-minute no-damage stalemate). Absent = no clock. */
  timeLeft?: number;
  /** Null while the fight goes on. */
  result: BattleResult | null;
};

/** Orders of the player; ships of the enemy side are never commanded from outside. */
export type BattleCommand =
  | { type: "select"; ships: ShipId[] }
  /** `push`: on top of each ship's orders (it goes there first, then resumes what it was doing) instead of replacing them. */
  | { type: "move"; ships: ShipId[]; to: Vec2; origins?: Partial<Record<ShipId, Vec2>>; push?: boolean }
  | { type: "continueStraight"; ships: ShipId[] }
  /** `push` as for move: attack this ship first, then resume the earlier orders. */
  | { type: "attack"; ships: ShipId[]; target: ShipId; push?: boolean }
  /** Stop where it is but keep fighting: turn on the spot to the nearest enemy and fire at it; the next order lifts it (NOT NATIVE). */
  | { type: "hold"; ships: ShipId[] }
  /** The ships (absent or empty = every ship of the player's side) that may retreat (canRetreat, not a carrier's fighter) turn to the farthest field corner and fly off
   * it gaining speed (native Retreat, 00472e00 case 2); when the player's side has no ship left on the field and some retreated, the battle ends with "retreated". */
  | { type: "retreat"; ships?: ShipId[] }
  /** Select by size. "fighters" includes small craft through assault shuttles, "large" starts at corvettes. `add` keeps the current selection (native "Add to selection"). */
  | { type: "selectKind"; kind: "fighters" | "large" | "all"; add?: boolean }
  /** Control groups, slot 1..10 (native Create group Alt+F1..F10 / Group n F1..F10). */
  | { type: "createGroup"; slot: number; ships: ShipId[] }
  | { type: "selectGroup"; slot: number; toggle?: boolean }
  /** Small ships follow the target and any other selected large ships, defending the whole group. */
  | { type: "cancelEscort"; ships: ShipId[] }
  | { type: "escort"; ships: ShipId[]; target: ShipId }
  /** Stop, drop the target and act on command from now on: the ship stays put after later orders too (native Wait, 00472e00 case 6). */
  | { type: "wait"; ships: ShipId[] }
  | { type: "autonomy"; ships: ShipId[]; mode: "independent" | "on-command" }
  | {
      type: "missiles";
      ships: ShipId[];
      mode: "allow" | "allow-one" | "forbid";
    }
  /** All selected ships fly at the speed of the slowest (native Match speed) / at their own top speed (Normal speed). */
  | { type: "matchSpeed"; ships: ShipId[] }
  | { type: "normalSpeed"; ships: ShipId[] }
  | { type: "formation"; ships: ShipId[]; formation: BattleFormation }
  /** Fighters leave their hangars (ships = carriers or fighters; empty list = every docked fighter of the player). */
  | { type: "launchFighters"; ships: ShipId[] }
  /** Fighters return to their carrier and dock (native "To hangars"). */
  | { type: "toHangars"; ships: ShipId[] }
  /** Deployment only: put a fighter into another carrier's hangar slot (native fighter rearrangement). */
  | { type: "assignHangar"; fighter: ShipId; carrier: ShipId }
  /** Ends the deployment phase; the clock starts. */
  | { type: "start" }
  | { type: "pause"; paused: boolean }
  /** Simulation speed factor of the screen's own timer, 1 = native pace. */
  | { type: "speed"; factor: 1 | 2 | 4 | 8 | 16 };

/** What the engine exposes to the screen: dispatch a command, step the sim by `ticks`, read the view. */
export interface BattleSession {
  view(): BattleView;
  command(cmd: BattleCommand): void;
  /** Advance the simulation; returns the new view. A finished battle keeps returning its final view. */
  step(ticks: number): BattleView;
  /** Debug only (the global dumpBattle): the opponent's retreat AI state. */
  debug?(): { oddsWeighed: boolean; lastOdds: number | null; lastOddsTick: number | null };
}
