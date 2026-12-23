// 004ad290 (fleet, star): a fleet enters orbit at a star. Debug logs are dropped; the interactive battle and the script event are behind BattleHost.
import type { DesignWorld } from "./bodies";
import { handleArrival } from "./arrival";
import { runBriefBattle, type BattleHost } from "./battle";
import { addFleetToStar } from "./fleetops";
import { cleanInvasions, deleteInvasionByTarget } from "./invasionlist";
import { NO_EMPIRE, type Empire, type Fleet, type Galaxy, type Star, type StarLink } from "./model";
import { cancelOrdersToStar, orderAttackersToHoldStar } from "./ordercancel";
import type { MsvcRng } from "../rng";
import { GroupKind as K } from "./model";
import { intersects, isOnly, unionOf, type EmpireSet } from "./empireSet";

/** Every empire with a stake at the star: planet owners, natives and fleet owners. */
const occupants = (s: Star): EmpireSet => unionOf(s.presence, s.fleetOwners);

/** 004ad290, before the interactive battle: the retreat link of the player (DAT_005b4698) and of the opponent (DAT_005b469c). A link qualifies when none of
 * the side's enemies is at its star; the last one where the side itself is wins, else the shortest (a later link replaces one where the side is not). */
export function retreatLinks(
  g: Galaxy,
  star: Star,
  opponent: Empire,
): { playerRetreat: StarLink | null; opponentRetreat: StarLink | null } {
  const playerEnemies = g.races[g.player].enemies;
  const opponentEnemies = g.races[opponent].enemies;
  let playerRetreat: StarLink | null = null;
  let opponentRetreat: StarLink | null = null;
  for (const link of star.links) {
    const adj = occupants(link.star);
    if (
      !intersects(playerEnemies, adj) &&
      (playerRetreat === null ||
        adj.has(g.player) ||
        (link.dist >>> 0 < playerRetreat.dist >>> 0 && !occupants(playerRetreat.star).has(g.player)))
    ) {
      playerRetreat = link;
    }
    if (
      !intersects(opponentEnemies, adj) &&
      (opponentRetreat === null ||
        adj.has(opponent) ||
        (link.dist >>> 0 < opponentRetreat.dist >>> 0 && !occupants(opponentRetreat.star).has(opponent)))
    ) {
      opponentRetreat = link;
    }
  }
  return { playerRetreat, opponentRetreat };
}

/** 004ad290(fleet, star). The fleet leaves its in-transit list, joins the star's resident list and gets its range back (non-player); outside a game load the arrival handler runs (0049cd80),
 *  the "FLEET %d ENTERED ORBIT" script event goes out and enemies standing together fight: a brief battle (004ac800) between AI races, or the interactive battle when the player is
 *  at the star and the arriving fleet's race (or a race there) is the player's enemy. Then the invasion records and the orders aimed at the star are cleaned. */
export function enterOrbit(
  g: Galaxy,
  rng: MsvcRng,
  tick: number,
  world: DesignWorld,
  host: BattleHost,
  fleet: Fleet,
  star: Star,
): void {
  fleet.route = [];
  fleet.plannedEnemyFleets = undefined;
  fleet.dest = null;
  if (fleet.star !== null) {
    const i = fleet.star.transit.indexOf(fleet);
    if (i >= 0) {
      fleet.star.transit.splice(i, 1);
    }
  }
  fleet.star = star;
  const before = occupants(star); // local_54
  const head = fleet.groups[0];
  const isWar = head.kind === K.Attacker || head.kind === K.BigAttacker; // local_85
  addFleetToStar(star, fleet);
  if (fleet.owner !== g.player) {
    for (const grp of fleet.groups) {
      grp.range = grp.design.range!;
    }
  }
  if (g.loading) {
    return;
  }
  if (fleet.owner !== NO_EMPIRE && !handleArrival(g, rng, tick, world, host, fleet)) {
    return;
  }
  const owner: Empire = fleet.owner;
  if (owner === NO_EMPIRE) {
    return;
  }
  host.scriptEvent(g, `FLEET ${owner} ENTERED ORBIT`, [
    { kind: 1, value: star },
    { kind: 0, value: fleet },
  ]);

  const playerEnemies = g.races[g.player].enemies;
  const ownerEnemies = g.races[owner].enemies;
  const owners = star.fleetOwners;
  if (!intersects(owners, playerEnemies) || !owners.has(g.player)) {
    if (intersects(ownerEnemies, owners)) {
      runBriefBattle(g, rng, host, star, owner);
      if (isWar) {
        deleteInvasionByTarget(g, owner, star);
      }
    }
  } else if (intersects(ownerEnemies, owners)) {
    // the player is at the star: pick the opponent of the player and the retreat links of both sides
    let opponent = owner;
    if (!playerEnemies.has(owner)) {
      for (const s of star.slots) {
        if (playerEnemies.has(s.owner)) {
          opponent = s.owner;
          break;
        }
      }
      if (!playerEnemies.has(opponent)) {
        for (const f of star.fleets) {
          if (playerEnemies.has(f.owner)) {
            opponent = f.owner;
            break;
          }
        }
      }
    }
    const { playerRetreat, opponentRetreat } = retreatLinks(g, star, opponent);
    host.interactiveBattle(g, {
      star,
      opponent,
      fleetOwnerIsForeign: owner !== g.player,
      playerRetreat,
      opponentRetreat,
    });
    if (isWar) {
      deleteInvasionByTarget(g, opponent, star);
    }
  }

  cleanInvasions(g, rng, tick);
  const enemiesNear = intersects(ownerEnemies, before);
  if (
    (enemiesNear || isOnly(before, NO_EMPIRE)) &&
    !intersects(star.fleetOwners, ownerEnemies) &&
    star.fleetOwners.has(owner)
  ) {
    if (enemiesNear) {
      orderAttackersToHoldStar(star, owner);
    }
    cancelOrdersToStar(g, rng, tick, star, owner);
  }
}
