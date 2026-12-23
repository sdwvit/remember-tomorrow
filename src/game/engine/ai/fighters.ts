// 00498880 get_available_fighters_to_load: how many fighter slots are free at a star for the carriers of an empire.
import { loadedFighterUnits } from "./designs";
import type { Empire, Fleet, Galaxy, ShipDesign, Star } from "./model";
import { GroupKind as K, GroupState as S } from "./model";

/** 00498880(e, star, exclude, design) -> { available, free }. `free` is the out-count s_14 (free kind-0 groups standing at the star, state 0); `available` is the return value: those groups,
 *  minus the hangar units already filled by the loaded kind-4 groups of the fleets standing here, minus the loaded units of fleets en route to the star under a state-6 order
 *  (loadedFighterUnits = 00498790). Fleets of other empires and the excluded fleet are skipped. The native log "GetAvailableFightersToLoad %s" is dropped. */
export function availableFightersToLoad(
  g: Galaxy,
  e: Empire,
  star: Star,
  exclude: Fleet | null,
  design: ShipDesign,
): { available: number; free: number } {
  let total = 0;
  let free = 0;
  for (const f of g.fleets) {
    if (f.owner !== e || f === exclude) {
      continue;
    }
    const head = f.groups[0];
    if (f.star === star && f.route.length === 0) {
      if (head.kind === K.Fighter && head.state === S.Free) {
        free += f.groups.length;
        total += f.groups.length;
      }
      if (head.kind === K.Attacker) {
        total -= loadedFighterUnits(f, design);
      } // iVar6 = 0, summed per group, local_8 - sum
    } else if (head.state === S.Supply && head.target === star) {
      total -= loadedFighterUnits(f, design);
    }
  }
  return { available: total, free };
}
