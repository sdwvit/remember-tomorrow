// 0049eca0 adjust_defenders: per star of the value list where e has presence and no enemy fleet stands, scale the defence wanted from the star's urgency and release / add defenders.
import type { MsvcRng } from "../rng";
import { buildDangerFleet } from "./dangerfleet";
import { starUrgency } from "./defenders";
import { removeExtraDefenders, type DefenseEnv } from "./extrafighters";
import { type Empire, type Galaxy } from "./model";
import {
  releaseHoldingAttackers,
  releaseHoldingAttackersIfSafe,
  releaseKeepers,
  releaseKeepersIfSafe,
} from "./orders";
import { winProbability } from "./strength";
import { intersects } from "./empireSet";

const f32 = Math.fround;

/** 0049eca0 (e = EBX, a = s_4 max star value, b = s_8 max safe star value, c = s_c mean AI value, d = s_10, f = s_14). The native debug line is dropped.
 *  Wanted strength (sa, sb) = (d, f) * urgency / 10 (float32). With urgency <= 0 every keeper / holding attacker at the star is released (0049d8e0, 0049dca0) and 0049e380 trims with (0, 0).
 *  Otherwise, with the pairs force[0..1] + [2..3] (own, keepers) = P0, + [4..5] = P1, + [6..7] + [8..9] = P2: P2 < 501 or the planned-and-standing defence (force[8]+force[0]) < 501 -> 0049df80 builds more;
 *  else when the standing defence alone (force[0], force[1]) is < 501: with P1 > 500 releases holding attackers where safe (0049db90) and then with P0 > 500 keepers where safe (0049dab0);
 *  else (enough already): 0049d8e0, 0049e380, 0049dca0 in that order. */
export function adjustDefenders(
  g: Galaxy,
  rng: MsvcRng,
  env: DefenseEnv,
  e: Empire,
  a: number,
  b: number,
  c: number,
  d: number,
  f: number,
): void {
  for (let node = g.valueList; node !== null; node = node.next) {
    const star = node.star;
    if (
      !star.presence.has(e) ||
      intersects(star.fleetOwners, g.races[e].enemies)
    )
      continue;
    const urgency = starUrgency(node, a, b, c);
    if (urgency <= 0) {
      releaseKeepers(star, e);
      releaseHoldingAttackers(star, e);
      removeExtraDefenders(g, env, star, e, 0, 0);
      continue;
    }
    const F = star.force;
    const sa = f32((d * urgency) / 10.0);
    const sb = f32((f * urgency) / 10.0);
    const y = f32(F[3] + F[1]);
    const x = f32(F[2] + F[0]);
    const p0 = winProbability(x, y, sa, sb);
    const p1 = winProbability(f32(F[4] + x), f32(F[5] + y), sa, sb);
    const p2 = winProbability(
      f32(F[6] + x + F[8]),
      f32(F[7] + y + F[9]),
      sa,
      sb,
    );
    if (
      p2 < 501 ||
      winProbability(f32(F[8] + F[0]), f32(F[9] + F[1]), sa, sb) < 501
    ) {
      buildDangerFleet(g, rng, star, e, sa, sb);
    } else if (winProbability(F[0], F[1], sa, sb) < 501) {
      if (p1 > 500) {
        releaseHoldingAttackersIfSafe(star, e, sa, sb);
        if (p0 > 500) releaseKeepersIfSafe(star, e, sa, sb);
      }
    } else {
      releaseKeepers(star, e);
      removeExtraDefenders(g, env, star, e, sa, sb);
      releaseHoldingAttackers(star, e);
    }
  }
}
