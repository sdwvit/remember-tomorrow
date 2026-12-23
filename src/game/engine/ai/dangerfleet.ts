// 0049df80 build_danger_fleet: put idle fighters at a star on guard and queue more fighter / interceptor designs until the defence wins.
import type { MsvcRng } from "../rng";
import { fatal } from "./fatal";
import { designStrength, generateShipDesigns } from "./designgen";
import { designFor } from "./designs";
import type { Empire, Galaxy, Star } from "./model";
import { addPlan } from "./plans";
import { groupStrength, winProbability } from "./strength";
import { GroupKind as K, GroupState as S } from "./model";

const f32 = Math.fround;

/** 0049df80 (star = ECX, e = s_4, a = s_8, b = s_c). Phase 1: every free (state 0) group of e's fleets here whose head group is a kind-0 fighter takes state 3 with this star as the target and is added to
 *  force[0]/[1] (+0x30/+0x34) until winProbability(force[0]+force[8], force[1]+force[9], a, b) reaches 500. Phase 2 (still < 500): each round rolls a sub 0..1 (rand()*2/32767, capped; +2 while the toggle
 *  is set, the toggle starts set and flips after every round that stays under 500) of type 3 of race e, books its strength in force[8]/[9] and queues a plan (kind 3, flag 3), then asks 0049dd60 for more
 *  (min count 10 in the first call; 0 after a plan was added). 1000 rounds -> native fatal_error "Hang up!". The debug logs (00485670) are dropped. */
export function buildDangerFleet(g: Galaxy, rng: MsvcRng, star: Star, e: Empire, a: number, b: number): void {
  const F = star.force;
  let p = winProbability(f32(F[8] + F[0]), f32(F[9] + F[1]), a, b);
  let toggle = true;
  for (const fleet of star.fleets) {
    if (p >= 500) {
      break;
    }
    if (fleet.owner !== e || fleet.groups[0]?.kind !== K.Fighter) {
      continue;
    }
    for (const grp of fleet.groups) {
      if (p >= 500) {
        break;
      }
      if (grp.state !== S.Free) {
        continue;
      }
      grp.state = S.Guard;
      grp.target = star;
      const s = groupStrength(grp);
      F[0] = F[0] + s.attack;
      F[1] = s.defence + F[1];
      p = winProbability(f32(F[0] + F[8]), f32(F[1] + F[9]), a, b);
    }
  }
  if (p >= 500) {
    return;
  }
  let rounds = 0;
  do {
    const r = rng.rand();
    const sub = toggle ? Math.min(1, Math.trunc((r + r) / 32767.0)) + 2 : Math.min(1, Math.trunc((r + r) / 32767.0));
    const design = g.designs[e * 0x2a + 0x12 + sub] ?? (e !== g.player ? designFor(g, e, sub, 3) : null);
    const { att, def } = designStrength(design);
    p = generateShipDesigns(g, rng, star, e, a, b, att, def, 10);
    if (p < 500) {
      toggle = !toggle;
      addPlan(g, e, K.Defender, sub, 3, star);
      F[8] = F[8] + att;
      F[9] = def + F[9];
      p = winProbability(f32(F[8] + F[0]), f32(F[9] + F[1]), a, b);
      if (p < 500) {
        p = generateShipDesigns(g, rng, star, e, a, b, att, def, 0);
      }
    }
    rounds++;
    if (rounds > 1000) {
      fatal("Hang up!");
    }
  } while (p < 500);
}
