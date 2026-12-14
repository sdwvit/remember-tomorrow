// 0049ef70 process_peace_makers: send the free peacekeepers (kind-8 groups with no target) to the stars that need defence most.
import { createFleet, removeFleet, setFleetRoute } from "./fleetops";
import { type Empire, type Galaxy } from "./model";
import { nearestFreeKeeper, starUrgency } from "./defenders";
import { fatal } from "./fatal";
import { initRoute, relaxRoutes, routeResult } from "./reach";
import { fleetStrength, winProbability } from "./strength";
import { GroupKind as K, GroupState as S } from "./model";
import { intersects } from "./empireSet";

const f = Math.fround;

/** 0049ef70(e, a, b, c, d1, d2): a, b, c are the urgency parameters of 0049ebd0 (maxStarValue, maxSafeStarValue, meanAIValue as 0049eca0 passes them), d1 / d2 scale the strength a star needs.
 *  The native log lines (00485670) are dropped; "Stalled!" (1000 rounds) is the native fatal_error, thrown as NativeFatal; DAT_005230ff = 1 (fleet list changed, UI redraw) is left to the host. */
export function processPeaceMakers(
  g: Galaxy,
  e: Empire,
  a: number,
  b: number,
  c: number,
  d1: number,
  d2: number,
): void {
  let count = 0;
  for (const fl of g.fleets) {
    if (fl.owner === e && fl.groups[0].kind === K.StateSeven && fl.route.length === 0 && fl.groups[0].target === null) {
      count++;
    }
  }
  let rounds = 0;
  while (count >= 1) {
    let best: import("./model").Star | null = null;
    let minDef = 500;
    for (let n = g.valueList; n !== null; n = n.next) {
      const s = n.star;
      if (!s.presence.has(e) || intersects(s.fleetOwners, g.races[e].enemies)) {
        continue;
      }
      const u = starUrgency(n, a, b, c);
      if (u > 0) {
        const need1 = f(d1 * u); // fVar4
        const need2 = f(u * d2); // fVar5
        const p = winProbability(
          f(f(s.force[2] + s.force[0]) + s.force[6]),
          f(f(s.force[3] + s.force[1]) + s.force[7]),
          f(need1 / 10),
          f(need2 / 10),
        );
        if (p < minDef) {
          best = s;
          minDef = p;
        }
      }
    }
    if (best === null) {
      return;
    }
    if (++rounds > 1000) {
      return fatal("Stalled!");
    } // 0049ef70 calls fatal_error("Stalled!") (00487700: logs and exit()s the game) when the round counter passes 1000
    const found = nearestFreeKeeper(g, e, best);
    if (found === null) {
      skip(best.force, d1, d2);
      continue;
    }
    const { fleet, group } = found;
    const from = fleet.star!;
    initRoute(g, from, best, e, e !== g.player ? 0x80000000 : 0xffffffff);
    relaxRoutes(g, e, from);
    const route = routeResult(g);
    if (route === null) {
      skip(best.force, d1, d2);
      continue;
    }
    count--;
    fleet.groups.splice(fleet.groups.indexOf(group), 1);
    fleet.owners = new Set(fleet.groups.map((gr) => gr.owner!));
    if (fleet.groups.length === 0) {
      removeFleet(g, fleet);
    }
    const nf = createFleet(g, [group], from);
    group.state = S.StateSevenTrip;
    group.target = best;
    setFleetRoute(g, nf, route);
    const s = fleetStrength(nf);
    best.force[6] = best.force[6] + s.attack;
    best.force[7] = best.force[7] + s.defence;
  }
}

/** No keeper / no route: raise the star's +0x48/+0x4c pair by the wanted strength plus one so the next round looks elsewhere. */
function skip(force: Float32Array, d1: number, d2: number): void {
  force[6] = force[6] + d1 + 1;
  force[7] = force[7] + d2 + 1;
}
