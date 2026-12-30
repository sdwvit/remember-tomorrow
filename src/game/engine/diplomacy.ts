// Diplomacy state of the nine empires, native layout: the race table at 0x608c80, stride 0x38 (14 dwords) per race number:
//   +0 enemies mask, +4 allies mask, +8 partners list (byte per race = partnership level), +0xc knownby mask, +0x10 scientific mask.
// Seeded from the scenario [Relations] section (parse_relations_section 004b1ca0 / print_race_relations 004b1a10: enemies, allies, partners;
// knownby and scientific are only in saved scenarios (a native save's GALAXY.SCN carries them); a shipped scenario has neither, so knownby is just the OR of own / allies / enemies and no joint research).
// The attitude value toward the player is script state in the original ("GET RELATIONS VALUE", default 5, 1..9; update_relation_value 0044f0e0);
// between two AI races it is derived from the masks: allied 9, enemy 1, else 5. The player pair keeps a stored value here.
// What is NOT native: the AI scripts that answer proposals live in script data of the exe and are not decoded. proposeAlliance is accepted
// by a fixed rule (see proposeAlliance), breakAgreement drops the attitude to neutral; attitude recovery (+1 per 100 years up to neutral) is in recoverAttitudes.
import { setScientific } from "./scientificExchange";
import { EMPIRE_RACES } from "./races";
import type { RaceRow } from "./ai/model";
import { empireSet, unionOf, without, type EmpireSet } from "./ai/empireSet";
import type { ScnRace } from "../scenarios/scenarioFull";

export type RelationBand = "war" | "hostile" | "neutral" | "friendly" | "allied";
export type RelationStatus = "war" | "neutral" | "allied";
export type DiplomacyEntry = {
  merger?: import("./mergers").MergerView;
  race: string; // scenario (Russian) race name, as in EMPIRE_RACES
  fate?: "Eliminated" | "Merged";
  met: boolean; // knownby bit: the two empires have made contact
  attitude: number; // 1..9, 5 = neutral
  attitudeMax: number; // 9
  band: RelationBand; // word of the attitude (rt_attitude_word, native thresholds)
  enemies?: string[];
  status: RelationStatus; // from the race's enemies / allies masks toward the local empire
  partner: boolean; // partnership level toward the local empire > 0 (military agreement)
  partnerLevel?: number; // the local empire's partnership level byte toward this race: 1+ no fighting, 2+ our fleets refuel at their stars (004aadd0), 3 after an alliance
  sharedScience: boolean; // scientific mask bit (joint research)
  tech?: TechStanding; // their own scientists (provision total, no partner bonus) against the player's; set by the snapshot
};
export type TechStanding = "farBehind" | "behind" | "par" | "ahead" | "farAhead";
/** Words for the ratio of a race's scientists to the player's: <0.5, <0.8, <=1.25, <=2, more. None of ours and some of theirs is far ahead; both none is on par. */
export const techStanding = (theirs: number, mine: number): TechStanding => {
  if (mine <= 0) {
    return theirs > 0 ? "farAhead" : "par";
  }
  const r = theirs / mine;
  if (r < 0.5) {
    return "farBehind";
  }
  if (r < 0.8) {
    return "behind";
  }
  if (r <= 1.25) {
    return "par";
  }
  return r <= 2 ? "ahead" : "farAhead";
};
export type DiplomacyView = { me: string; entries: DiplomacyEntry[] };

export const ATTITUDE_MAX = 9;
export const ATTITUDE_NEUTRAL = 5;
/** Attitude recovery: 1 point per 100 game years. */
export const ATTITUDE_RECOVERY_MONTHS = 1200;
/** rt_attitude_word (modules/diplomacy/rt_attitude.h): <=1 war, <=4 hostile, 5 neutral, <=8 friendly, 9 allied. */
export const attitudeBand = (v: number): RelationBand => {
  if (v <= 1) {
    return "war";
  }
  if (v <= 4) {
    return "hostile";
  }
  if (v === 5) {
    return "neutral";
  }
  if (v <= 8) {
    return "friendly";
  }
  return "allied";
};

type RaceRecord = {
  enemies: EmpireSet;
  allies: EmpireSet;
  partners: number[];
  knownBy: EmpireSet;
  scientific: EmpireSet;
};

/** The race table row of one race as parse_race_design_file 004b1760 builds it from its [Relations] block: enemies without the own bit, allies with it, partner levels (an ally is at least level 3),
 *  knownby = listed | allies | enemies | own (every save of version >= 0x67 lists it; older / shipped files do not, then it is only the OR), scientific = listed. */
export const nativeRaceRecord = (r: ScnRace | undefined, name: string): RaceRecord => {
  const own = EMPIRE_RACES.indexOf(name);
  const empiresOf = (names: readonly string[] | undefined): EmpireSet =>
    new Set((names ?? []).map((n) => EMPIRE_RACES.indexOf(n)).filter((e) => e >= 0));
  const enemies = without(empiresOf(r?.enemies), own);
  const allies = unionOf(empiresOf(r?.allies), empireSet(own));
  const partners = EMPIRE_RACES.map((p, i) => {
    const level = r?.partnerLevel[p] ?? 0;
    return allies.has(i) && level < 3 ? 3 : level;
  });
  return {
    enemies,
    allies,
    partners,
    knownBy: unionOf(empiresOf(r?.knownby), allies, enemies, empireSet(own)),
    scientific: empiresOf(r?.scientific),
  };
};

/** The race table (DAT_00608c80) of a scenario: one row per empire. buildGalaxy owns it (g.races); the diplomacy screen reads and writes the same rows. */
export const scenarioRaceRows = (races: readonly ScnRace[]): RaceRow[] =>
  EMPIRE_RACES.map((name): RaceRow => ({
    ...nativeRaceRecord(
      races.find((q) => q.name === name),
      name,
    ),
    present: true,
    room: 0,
  }));

export class Diplomacy {
  private readonly rec: RaceRow[];
  get rows(): RaceRow[] {
    return this.rec;
  }
  private readonly attitude: number[]; // local empire's value per other empire (script state in the original); the fallback without a script world
  /** The script world's answer to "GET RELATIONS VALUE <race>" (0044f0e0): the native source of the player's attitude. Set by the engine when the AI runs. */
  attitudeSource?: (empire: number) => number | undefined;
  /** The game tick, stamped on a new joint-research agreement as its signing date (the engine sets it; 0 without). */
  now: () => number = () => 0;
  inheritWar(e: number): void {
    this.attitude[e] = 1;
    this.changed.delete(e);
  }
  private readonly changed = new Set<number>(); // empires whose value a diplomacy action here set (the actions are not scripts yet), shown instead of the script's value
  /** The rival's script value excludes local overrides made by the player's diplomacy actions. */
  towardPlayer(e: number): RelationBand {
    return attitudeBand(this.attitudeSource?.(e) ?? this.derived(e));
  }

  shown(e: number): number {
    return (!this.changed.has(e) ? this.attitudeSource?.(e) : undefined) ?? this.attitude[e];
  }

  /** `rows` = the galaxy's table (g.races), so both read and write the same relations; without it the scenario's own rows are built (tests). */
  constructor(
    races: readonly ScnRace[],
    readonly local: number,
    rows?: RaceRow[],
  ) {
    this.rec = rows ?? scenarioRaceRows(races);
    this.attitude = EMPIRE_RACES.map((_, e) => this.derived(e));
  }

  // 0044f0e0 for a pair without the player: allied 9, enemy 1, else 5
  private derived(other: number): number {
    if (this.rec[other].allies.has(this.local)) {
      return ATTITUDE_MAX;
    }
    if (this.rec[other].enemies.has(this.local)) {
      return 1;
    }
    return ATTITUDE_NEUTRAL;
  }

  /** The state this class owns besides the race rows (those belong to the galaxy): for a save. */
  dump(): { attitude: number[]; changed: number[] } {
    return { attitude: [...this.attitude], changed: [...this.changed] };
  }
  load(s: { attitude: number[]; changed: number[] }): void {
    s.attitude.forEach((v, i) => (this.attitude[i] = v));
    this.changed.clear();
    s.changed.forEach((e) => this.changed.add(e));
  }

  /** Empires whose race record lists `empire` as an ally (the rule of FUN_0048dcf0 for shared scientists); the empire itself is excluded. */
  alliesOf(empire: number): number[] {
    return EMPIRE_RACES.flatMap((_, e) => (e !== empire && this.rec[e].allies.has(empire) ? [e] : []));
  }

  index(race: string): number {
    const e = EMPIRE_RACES.indexOf(race);
    return e === this.local ? -1 : e;
  }

  private statusOf(r: RaceRecord): RelationStatus {
    if (r.enemies.has(this.local)) {
      return "war";
    }
    return r.allies.has(this.local) ? "allied" : "neutral";
  }

  view(): DiplomacyView {
    return {
      me: EMPIRE_RACES[this.local],
      entries: EMPIRE_RACES.flatMap((race, e): DiplomacyEntry[] => {
        if (e === this.local) {
          return [];
        }
        const r = this.rec[e];
        return [
          {
            race,
            met: this.rec[this.local].knownBy.has(e),
            attitude: this.shown(e),
            attitudeMax: ATTITUDE_MAX,
            band: attitudeBand(this.shown(e)),
            status: this.statusOf(r),
            enemies: EMPIRE_RACES.filter((_, id) => r.enemies.has(id)),
            partner: (r.partners[this.local] ?? 0) > 0,
            partnerLevel: this.rec[this.local].partners[e] ?? 0,
            sharedScience: r.scientific.has(this.local),
          },
        ];
      }),
    };
  }

  /** First contact: both knownby masks get the bit (the native script sets it on a meeting, not decoded). */
  meet(e: number): string | null {
    this.rec[this.local].knownBy.add(e);
    this.rec[e].knownBy.add(this.local);
    return null;
  }

  /** Native create_alliance (0044f3f0) refuses a pair that is already allied or enemies. The AI's own answer is script data; the rule here: met, not at war, attitude >= neutral. Returns an error text or null. */
  proposeAlliance(e: number): string | null {
    const r = this.rec[e];
    if (r.allies.has(this.local)) {
      return "already allied";
    }
    if (r.enemies.has(this.local)) {
      return "at war";
    }
    if (!this.rec[this.local].knownBy.has(e)) {
      return "not met";
    }
    if (this.shown(e) < ATTITUDE_NEUTRAL) {
      return "refused";
    }
    r.allies.add(this.local);
    this.rec[this.local].allies.add(e);
    r.partners[this.local] = 3;
    this.rec[this.local].partners[e] = 3; // level 3, as the script command at fn_0044d3a0 case 0x1f sets
    setScientific(this.rec, this.local, e, true, this.now()); // the allied dialog offers [Stop joint research], so an alliance starts with it
    this.attitude[e] = ATTITUDE_MAX;
    this.changed.add(e);
    return null;
  }

  /** [Break the military agreement]: allies, partners and joint research go; the attitude falls back to neutral (the script's value is not decoded). */
  breakAgreement(e: number): string | null {
    const r = this.rec[e];
    if (!r.allies.has(this.local) && !((r.partners[this.local] ?? 0) > 0)) {
      return "no agreement";
    }
    r.allies.delete(this.local);
    this.rec[this.local].allies.delete(e);
    r.partners[this.local] = 0;
    this.rec[this.local].partners[e] = 0;
    setScientific(this.rec, this.local, e, false, this.now());
    this.attitude[e] = ATTITUDE_NEUTRAL;
    this.changed.add(e);
    return null;
  }

  private monthsRecovering = 0;
  /** The "Attitude recovery" setting, called once a month: every 100 game years (1200 months) an attitude below neutral (not at war) gains 1 point, until it reaches neutral. */
  recoverAttitudes(): void {
    if (++this.monthsRecovering < ATTITUDE_RECOVERY_MONTHS) {
      return;
    }
    this.monthsRecovering = 0;
    for (let e = 0; e < EMPIRE_RACES.length; e++) {
      const v = this.shown(e);
      if (e !== this.local && !this.rec[e].enemies.has(this.local) && v < ATTITUDE_NEUTRAL) {
        this.attitude[e] = v + 1;
        this.changed.add(e);
      }
    }
  }

  /** [Stop joint scientific research]: clears the scientific bit both ways. */
  stopJointResearch(e: number): string | null {
    const r = this.rec[e];
    if (!r.scientific.has(this.local)) {
      return "no joint research";
    }
    setScientific(this.rec, this.local, e, false, this.now());
    return null;
  }
}
