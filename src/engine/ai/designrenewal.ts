// Design renewal of the AI empires (native 004a0d20, every 16th step at tick & 0xf == 0xb): when enough new techs opened for a race (science.ts counts them), all seven of its design
// types are renewed one type per call, from type 6 down to 0: the generation counter of the type goes up (the "G" in the design names) and the type's six design slots are
// emptied, so designFor / 00494df0 creates fresh designs from the new techs the next time the AI needs one.
// With AISkill 2 (00496250) the idle fleets of the race are switched to the new designs right away.
import type { AiCtx } from "./aictx";
import { DESIGNS_PER_TYPE, DESIGN_TYPES, designFor, designIndex } from "./designs";
import {} from "./model";
import type { Empire, Galaxy, ShipDesign, ShipGroup } from "./model";
import { EMPIRE_COUNT } from "../races";
import { skillOf } from "./tuning";

/** New techs a race needs before its designs are renewed (native: more than 6). */
const RENEWAL_THRESHOLD = 6;

/** The race with the most new techs (the first on ties); null while none has more than the threshold. */
const raceDueForRenewal = (counts: readonly number[]): number | null => {
  let best = 0;
  let race = 0;
  for (let r = 0; r < EMPIRE_COUNT; r++) {
    if (counts[r] > best) {
      best = counts[r];
      race = r;
    }
  }
  return best > RENEWAL_THRESHOLD ? race : null;
};

/** native 004a0d20. Throws like the native "Cannot create design for dead race!" when the chosen race is gone. */
export function renewDesigns(ctx: AiCtx): void {
  const { g } = ctx;
  const m = g.science;
  let started = false;
  if (m.pendingDesignType[m.designRace] < 0) {
    const due = raceDueForRenewal(m.newTechCount);
    m.designRace = due ?? 0; // the native scan leaves DAT_005b4517 at the race it ended on, also when nobody is due
    if (due === null && m.pendingDesignType[m.designRace] < 0) {
      return;
    }
    started = due !== null;
  }
  const race = m.designRace;
  if (!g.races[race].present) {
    throw new Error("Cannot create design for dead race!");
  }
  if (started) {
    m.pendingDesignType[race] = DESIGN_TYPES - 1;
    m.newTechCount[race] = 0;
  }
  const type = m.pendingDesignType[race];
  g.designGeneration[race * 11 + type]++;
  const old = Array.from({ length: DESIGNS_PER_TYPE }, (_, sub) => g.designs[designIndex(race, type, sub)]);
  for (let sub = 0; sub < DESIGNS_PER_TYPE; sub++) {
    g.designs[designIndex(race, type, sub)] = null;
  }
  if (skillOf(g, race) === 2) {
    switchFleetsToNewDesigns(g, race, type, old);
  }
  m.pendingDesignType[race]--;
}

/** The group takes the new design: the reference counts move, the health is the new design's, the loaded fighters fit its hangar (native 00496250 for a top-level group). */
const takeDesign = (group: ShipGroup, design: ShipDesign, child: boolean): void => {
  group.design.refs = group.design.refs! - 1;
  group.count = child ? Math.min(group.count, design.health) : design.health;
  if ((design.hangarLimit ?? 0) < group.loaded) {
    group.loaded = design.hangarLimit ?? 0;
  }
  design.refs = (design.refs ?? 0) + 1;
  group.design = design;
};

/**
 * native 00496250 (AISkill 2 only): every idle fleet of the race (not moving, not seen by the player) whose groups of design type `type` use one of the designs that were just
 * dropped gets the new design of the same sub-type, created on demand (00494df0). The native group stores its sub-type; here it is the slot the old design sat in.
 */
export function switchFleetsToNewDesigns(
  g: Galaxy,
  race: Empire,
  type: number,
  old: readonly (ShipDesign | null)[],
): void {
  if (race === g.player) {
    return;
  }
  for (const fleet of g.fleets) {
    if (fleet.owner !== race || fleet.route.length > 0 || fleet.owners.has(g.player)) {
      continue;
    }
    for (const group of fleet.groups) {
      switchGroup(g, race, type, old, group, false);
      for (const child of group.children) {
        switchGroup(g, race, type, old, child, true);
      }
    }
  }
}

const switchGroup = (
  g: Galaxy,
  race: Empire,
  type: number,
  old: readonly (ShipDesign | null)[],
  group: ShipGroup,
  child: boolean,
): void => {
  if (group.kind !== type) {
    return;
  }
  const sub = old.indexOf(group.design);
  if (sub < 0) {
    return;
  }
  const design = designFor(g, race, sub, type);
  if (design !== null) {
    takeDesign(group, design, child);
  }
};
