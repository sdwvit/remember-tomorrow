// Fleet arrival handlers of the AI orders (c16_ai_orders): 0049cd80 and its children 0049c790, 0049c9f0, 0049cc50, 0049cd30, 0049d1b0, 0049ab80, plus the helpers 004aa520, 004aa380,
// 004aa360, 004aa340, 004aad70, 004978c0, 00492a90. Debug logs (00485670) are dropped.
// Everything the native code hands to the economy / script / UI is behind `OrderHost` (see below); the engine wires it, the default throws.
import { INT32_MIN } from "./nativeInts";
import type { DesignWorld } from "./bodies";
import { removeFleet } from "./fleetops";
import { hangarIsFull } from "./invasion";
import { cleanInvasions } from "./invasionlist";
import { hangarDivisor, NO_EMPIRE, type Empire, type Fleet, type Galaxy, type PlanetMods, type Star } from "./model";
import { clearFleetOrders } from "./ordercancel";
import type { MsvcRng } from "../rng";
import { GroupKind as K, GroupState as S } from "./model";
import { intersects, isOnly } from "./empireSet";
import { firstPlanetIndex } from "./planetindex";
import { ACADEMY_KIND } from "../economy/itemTypes";

/** What the native arrival handlers call outside the AI: the economy (planet takeover), the script event queue (war), the idle-hold reset and the UI. */
export interface OrderHost {
  /** 0042f850(slot, star, owner, takeAll): the planet `slot` of `star` changes to `owner` (buildings, queues, stocks, messages); takeAll = native s_8 (0 colonised, 1 invaded). */
  colonize(g: Galaxy, slot: number, star: Star, owner: Empire, invaded: boolean): void;
  /** 0044f210(attacker, defender): the war event ("START WAR ANNOUNCE" to the player, message, script event). */
  startWar(g: Galaxy, attacker: Empire, defender: Empire): void;
  /** 00431270(owner): clears the idle hold of the owner's fleets (looks for a kind 1 / 6 fleet in state 6) and the planet field +0 of its planets. */
  releaseHold(g: Galaxy, owner: Empire): void;
  /** DAT_005b45a4: the fleet selected in the UI. */
  selectedFleet(): Fleet | null;
  /** 004a9000: drop the UI selection and redraw. */
  clearSelection(): void;
  /** DAT_005230ff = 1: the fleet lists changed (host flag). */
  fleetsChanged(): void;
}

const notWired = (what: string): never => {
  throw new Error(`${what}: order host not wired`);
};
export const unwiredOrderHost: OrderHost = {
  colonize: () => notWired("0042f850 colonize"),
  startWar: () => notWired("0044f210 start war"),
  releaseHold: () => notWired("00431270 release hold"),
  selectedFleet: () => notWired("DAT_005b45a4 selection"),
  clearSelection: () => notWired("004a9000 clear selection"),
  fleetsChanged: () => notWired("DAT_005230ff"),
};

const f32 = Math.fround;
const byte = (n: number): number => n & 0xff;

/** 00492a90(star): presence = the owners of the slots (empty without slots). */
export const recomputePresence = (star: Star): void => {
  star.presence = new Set(star.slots.map((s) => s.owner));
};

/** 004978c0(star, e): every slot is free (9) or owned by e (true also without slots). */
export const slotsFreeOrOwn = (star: Star, e: Empire): boolean =>
  star.slots.every((s) => s.owner === NO_EMPIRE || s.owner === e);

/** 004aa340(fleet): the first group with a colony module loaded loses one. */
export const unloadColonyModule = (fleet: Fleet): void => {
  const grp = fleet.groups.find((x) => x.modules !== 0);
  if (grp) {
    grp.modules = byte(grp.modules - 1);
  }
};

/** 004aa360(fleet): descent modules loaded over the groups (byte sum). */
export const descentLoaded = (fleet: Fleet): number => {
  let n = 0;
  for (const grp of fleet.groups) {
    n = byte(n + (grp.descent ?? 0));
  }
  return n;
};

/** The planets of a star as the native loops see them: from the first planet record of that star on, while the record is still of that star. */
export const planetRun = (g: Galaxy, star: Star): PlanetMods[] => {
  const first = firstPlanetIndex(g, star);
  const run: PlanetMods[] = [];
  if (first < 0) {
    return run;
  }
  for (let i = first; i < g.planets.length && g.planets[i].star === star; i++) {
    run.push(g.planets[i]);
  }
  return run;
};

/** A fleet may board specialists at a star with a completed academy of its own empire. */
export const hasAcademyAt = (g: Galaxy, star: Star, owner: Empire): boolean =>
  planetRun(g, star).some((p) => p.owner === owner && p.queue.includes(ACADEMY_KIND));

export const stocks = (p: PlanetMods): { owner: number; s48: number; s50: number; s5c: number } => {
  if (p.owner === undefined || p.stock48 === undefined || p.stock50 === undefined || p.stock5c === undefined) {
    throw new Error("planet record without owner / stocks (+0xc, +0x48, +0x50, +0x5c); the engine fills them");
  }
  return { owner: p.owner, s48: p.stock48, s50: p.stock50, s5c: p.stock5c };
};

/** 004aa520(fleet, race): for every group that has fewer colony modules than its design asks (+0x34) take the price from the planets of the star: 1000 off one planet's +0x50 / +0x5c
 *  (a planet counts above 1000 / 2000), and for the player also 10000 of +0x48 above 6000. A group whose price cannot be paid stays as it is. True when a module was loaded. */
export const loadColonyModules = (g: Galaxy, fleet: Fleet, race: Empire): boolean => {
  if (!hasAcademyAt(g, fleet.star!, race)) {
    return false;
  }
  let loaded = false;
  const run = planetRun(g, fleet.star!);
  for (const grp of fleet.groups) {
    const limit = grp.design.colonyModules ?? 0;
    while (grp.modules < limit) {
      let rest = 1000;
      let cash = race === g.player ? 10000 : 0;
      for (const p of run) {
        const s = stocks(p);
        if (s.owner === race && s.s5c > 2000) {
          if (s.s50 > 1000) {
            rest = Math.trunc(rest - s.s50);
          }
          if (s.s48 > 6000) {
            cash = Math.trunc(cash - (s.s48 - 5000));
          }
        }
      }
      if (rest > 0 || cash > 0) {
        break;
      }
      rest = 1000;
      cash = race === g.player ? 10000 : 0;
      for (const p of run) {
        const s = stocks(p);
        if (s.owner === race && s.s5c > 2000) {
          if (s.s50 > 1000) {
            const took = rest;
            rest = 0;
            p.stock50 = f32(s.s50 - took);
            p.stock5c = f32(s.s5c - took);
          }
          const s48 = p.stock48!;
          if (s48 > 6000) {
            const have = cash;
            if (s48 - 5000 <= have) {
              cash = Math.trunc(cash - (s48 - 5000));
              p.stock48 = 5000; // 0x459c4000
            } else {
              cash = 0;
              p.stock48 = f32(s48 - have);
            }
          }
        }
      }
      grp.modules = byte(grp.modules + 1);
      loaded = true;
    }
  }
  return loaded;
};

/** 0042fc00(star, e, out, 1) in its check-only form: true when the planets of the star can pay one colony module (1000 of the +0x50 stocks of e's planets above 2000 total, and for the player 10000 of the +0x48 stocks above 6000). */
export const canPayColony = (g: Galaxy, star: Star, e: Empire): boolean => {
  if (!hasAcademyAt(g, star, e)) {
    return false;
  }
  let rest = 1000;
  let cash = e === g.player ? 10000 : 0;
  for (const p of planetRun(g, star)) {
    const s = stocks(p);
    if (s.owner === e && s.s5c > 2000) {
      if (s.s50 > 1000) {
        rest = Math.trunc(rest - s.s50);
      }
      if (s.s48 > 6000) {
        cash = Math.trunc(cash - (s.s48 - 5000));
      }
    }
  }
  return rest <= 0 && cash <= 0;
};

/** 0042fe50(star, e, 1) in its check-only form: true when e's planets at the star hold enough (+0x50 above 1000 each) to pay one descent module (1000). */
export const canPayDescent = (g: Galaxy, star: Star, e: Empire): boolean => {
  if (!hasAcademyAt(g, star, e)) {
    return false;
  }
  let rest = 1000;
  for (const p of planetRun(g, star)) {
    const s = stocks(p);
    if (s.owner === e && s.s50 > 1000) {
      rest = Math.trunc(rest - s.s50);
    }
  }
  return rest <= 0;
};

/** 004aa380(fleet, race): the same for descent modules (design +0x35): 1000 of the +0x50 / +0x5c of planets of race above 1000; no +0x48 part. True when a module was loaded. */
export const loadDescentModules = (g: Galaxy, fleet: Fleet, race: Empire): boolean => {
  if (!hasAcademyAt(g, fleet.star!, race)) {
    return false;
  }
  let loaded = false;
  const run = planetRun(g, fleet.star!);
  for (const grp of fleet.groups) {
    const limit = grp.design.invasionModules;
    while ((grp.descent ?? 0) < limit) {
      let rest = 1000;
      for (const p of run) {
        const s = stocks(p);
        if (s.owner === race && s.s50 > 1000) {
          rest = Math.trunc(rest - s.s50);
        }
      }
      if (rest > 0) {
        break;
      }
      rest = 1000;
      for (const p of run) {
        const s = stocks(p);
        if (s.owner === race && s.s50 > 1000) {
          if (rest < s.s50) {
            p.stock50 = f32(s.s50 - rest);
            p.stock5c = f32(s.s5c - rest);
            break;
          }
          rest = Math.trunc(rest - s.s50);
          p.stock5c = f32(s.s5c - s.s50);
          p.stock50 = 0;
        }
      }
      grp.descent = byte((grp.descent ?? 0) + 1);
      loaded = true;
    }
  }
  return loaded;
};

/** 004aad70(star, fleet): every group whose race has a partner level above 1 towards an empire present at the star gets its jump range back from the design (+0x18 = design +0x2c).
 *  Not native: at partner level 3 or more toward another empire present at the star the group (and its escort children) is also repaired to its design's health,
 *  as the treaty dialog promises at that level ("to repair and refuel your ships"). The own race is level 3 toward itself (the own allies bit), so its own stars repair too. */
export const applyPartnerRange = (g: Galaxy, star: Star, fleet: Fleet): void => {
  const presence = star.presence;
  // the answer depends only on the group's owner (a fleet's groups mostly share one): kept for the last owner asked within this call
  let lastOwner: Empire | undefined;
  let lastPartnered = false;
  let lastRepairs = false;
  for (const grp of fleet.groups) {
    const owner = grp.owner!;
    if (owner !== lastOwner) {
      lastOwner = owner;
      lastPartnered = false;
      lastRepairs = false;
      const levels = g.races[owner].partners;
      if (levels.length < 0x20) {
        for (let i = 0; i < levels.length; i++) {
          if (levels[i] > 1 && presence.has(i)) {
            lastPartnered = true;
            if (levels[i] >= 3) {
              lastRepairs = true;
              break;
            }
          }
        }
      }
    }
    if (lastPartnered) {
      grp.range = grp.design.range!;
    }
    if (lastRepairs) {
      repairGroup(grp);
    }
  }
};

/** Not native: a group and its children back to their design's health (a group that holds more than one ship's health keeps it). */
const repairGroup = (grp: Fleet["groups"][number]): void => {
  grp.count = Math.max(grp.count, grp.design.health);
  for (const child of grp.children) {
    repairGroup(child);
  }
};

/** 004aa9b0(fleet) with its UI part: a selected fleet is deselected first (004a9000); then 004aa9b0's kill (removeFleet). */
export const killFleet = (g: Galaxy, host: OrderHost, fleet: Fleet): void => {
  if (fleet.owner === NO_EMPIRE) {
    return;
  }
  if (host.selectedFleet() === fleet) {
    host.clearSelection();
  }
  removeFleet(g, fleet);
};

/** 0049ab80(owner, star): the owner declares war on every slot owner of the star that is neither itself, free nor an enemy yet. */
export const declareWarOnSlotOwners = (g: Galaxy, host: OrderHost, owner: Empire, star: Star): void => {
  for (const s of star.slots) {
    if (s.owner !== owner && s.owner !== NO_EMPIRE && !g.races[owner].enemies.has(s.owner)) {
      host.startWar(g, owner, s.owner);
    }
  }
};

const freeOrders = (fleet: Fleet): void => {
  for (const grp of fleet.groups) {
    grp.state = S.Free;
    grp.target = null;
    grp.dpn = 0;
  }
};

/** 0049d1b0(fleet, star): carriers of the fleet (groups whose pool +0x2c fills the hangar divisor, 004b0610) take the kind 0 groups of idle fleets of the same owner standing at the star:
 *  a group whose divisor fits the pool moves to the head of the carrier's child list and its price comes off the pool. A fleet left without groups is killed. */
export const tryBoardFighters = (
  g: Galaxy,
  rng: MsvcRng,
  world: DesignWorld,
  host: OrderHost,
  star: Star,
  fleet: Fleet,
): void => {
  let go = true;
  let moved = true;
  let ci = 0;
  while (ci < fleet.groups.length && go) {
    const carrier = fleet.groups[ci];
    if (hangarIsFull(g, rng, world, carrier)) {
      do {
        if (!moved) {
          break;
        }
        go = false;
        moved = false;
        for (const f of [...star.fleets]) {
          if (f.owner !== fleet.owner || f.groups.length === 0 || f.groups[0].state !== S.Free) {
            continue;
          }
          for (let k = 0; k < f.groups.length;) {
            const node = f.groups[k];
            let taken = false;
            if (node.kind === K.Fighter) {
              go = true;
              if (hangarDivisor(node.design) <= carrier.loaded) {
                moved = true;
                f.groups.splice(k, 1);
                carrier.children.unshift(node);
                carrier.loaded -= hangarDivisor(node.design);
                taken = true;
              }
            }
            if (!taken) {
              k++;
            }
          }
          if (f.groups.length === 0) {
            killFleet(g, host, f);
            host.fleetsChanged();
            break;
          }
          if (!hangarIsFull(g, rng, world, carrier)) {
            break;
          }
        }
      } while (hangarIsFull(g, rng, world, carrier));
    }
    const at = fleet.groups.indexOf(carrier);
    if (at < 0) {
      throw new Error(
        "0049d1b0: the carrier itself boarded another carrier; the native next pointer would then lead into the child list",
      );
    }
    ci = at + 1;
  }
};

/** 0049cc50(fleet) kind 4 / 5 arrival: not an arrived attack order -> try to board fighters; an attack order at its target: when the star is held only by the owner, by an enemy, or contested without an ally, war
 *  is declared on the slot owners (0049ab80); the orders are freed. */
export const arrivedAttacker = (
  g: Galaxy,
  rng: MsvcRng,
  world: DesignWorld,
  host: OrderHost,
  fleet: Fleet,
): boolean => {
  const star = fleet.star!;
  const head = fleet.groups[0];
  if (head.state !== S.Attack || star !== head.target) {
    tryBoardFighters(g, rng, world, host, star, fleet);
    return true;
  }
  const owner = fleet.owner;
  const mask = star.fleetOwners;
  const row = g.races[owner];
  if (
    isOnly(mask, owner) ||
    intersects(row.enemies, mask) ||
    (intersects(mask, star.presence) && !intersects(row.allies, star.presence))
  ) {
    declareWarOnSlotOwners(g, host, owner, star);
  }
  freeOrders(fleet);
  return true;
};

/** 0049c790(fleet) kind 1 arrival (colony ships): a state-6 order tries to load colony modules and frees the orders; a state-2 order at its target with modules founds the colony on slot dpn when it is free. */
export const arrivedColonizer = (g: Galaxy, host: OrderHost, fleet: Fleet): boolean => {
  const head = fleet.groups[0];
  const owner = fleet.owner;
  const star = fleet.star!;
  const isPlayer = owner === g.player;
  const holdOrFree = (): boolean => {
    if (isPlayer) {
      for (const grp of fleet.groups) {
        grp.target = null;
      }
      for (const grp of fleet.groups) {
        grp.state = S.GoToStar;
      }
    } else {
      clearFleetOrders(fleet);
    }
    return true;
  };
  if (head.state === S.Supply) {
    let loadedSum = 0;
    for (const grp of fleet.groups) {
      loadedSum = byte(loadedSum + grp.modules);
    }
    if (loadedSum !== 0) {
      return true;
    }
    if (star.presence.has(owner) && loadColonyModules(g, fleet, owner)) {
      if (isPlayer) {
        for (const grp of fleet.groups) {
          grp.target = null;
        }
        for (const grp of fleet.groups) {
          grp.state = S.GoToStar;
        }
      } else {
        clearFleetOrders(fleet);
        host.releaseHold(g, owner);
      }
    }
    if (fleet.groups[0].target !== star) {
      return true;
    }
    return holdOrFree();
  }
  if (head.state !== S.Colonize || head.target !== star) {
    return true;
  }
  let mods = 0;
  for (const grp of fleet.groups) {
    mods = byte(mods + grp.modules);
  }
  const dpn = head.dpn ?? 0;
  // Not native: the player's auto-colonization may settle beside other races' colonies, just not beside a race at war with it (the target pick also kept away from hostile ones).
  const mayFound = isPlayer
    ? !star.slots.some((s) => s.owner !== NO_EMPIRE && g.races[owner].enemies.has(s.owner))
    : slotsFreeOrOwn(star, owner);
  if (mods !== 0 && mayFound) {
    const slot = star.slots[dpn];
    if (slot === undefined) {
      throw new Error("0049c790: slot index out of range; the native code reads past the star record");
    }
    if (slot.owner === NO_EMPIRE) {
      slot.owner = owner;
      recomputePresence(star);
      host.colonize(g, dpn, star, owner, false);
      unloadColonyModule(fleet);
      for (const f of star.fleets) {
        if (f.owner === g.player) {
          applyPartnerRange(g, star, f);
        }
      }
    }
  }
  return holdOrFree();
};

/** 0049c9f0(fleet) kind 6 arrival (troop ships): a state-6 order loads descent modules; a state-4 order at its target lands them: each module takes the best enemy planet (highest slot value) of the star. */
export const arrivedInvader = (g: Galaxy, rng: MsvcRng, tick: number, host: OrderHost, fleet: Fleet): boolean => {
  const head = fleet.groups[0];
  const owner = fleet.owner;
  const star = fleet.star!;
  if (head.state === S.Supply) {
    let sum = 0;
    for (const grp of fleet.groups) {
      sum = byte(sum + (grp.descent ?? 0));
    }
    if (sum !== 0) {
      return true;
    }
    if (star.presence.has(owner) && loadDescentModules(g, fleet, owner)) {
      clearFleetOrders(fleet);
      host.releaseHold(g, owner);
    }
    if (fleet.groups[0].target === star) {
      clearFleetOrders(fleet);
    }
    return true;
  }
  if (head.target === star && head.state === S.Attack) {
    let land = isOnly(star.fleetOwners, owner);
    if (!land) {
      land = star.fleets.some((f) => f.owner === owner && f.groups[0].kind !== K.Invader);
    }
    if (land && star.slots.length !== 0) {
      for (let n = descentLoaded(fleet); n !== 0; n--) {
        if (star.slots.length === 0) {
          break;
        }
        let best = -1;
        let bestValue = INT32_MIN;
        star.slots.forEach((s, i) => {
          if (
            s.owner !== NO_EMPIRE &&
            s.owner !== owner &&
            g.races[owner].enemies.has(s.owner) &&
            bestValue < s.value
          ) {
            best = i;
            bestValue = s.value;
          }
        });
        if (best === -1) {
          break;
        }
        star.slots[best].owner = owner;
        recomputePresence(star);
        host.colonize(g, best, star, owner, true);
        const grp = fleet.groups.find((x) => (x.descent ?? 0) !== 0);
        if (grp) {
          grp.descent = byte(grp.descent! - 1);
        }
        cleanInvasions(g, rng, tick);
      }
    }
    freeOrders(fleet);
  }
  return true;
};

/** 0049cd30(fleet) player fleet arrival: with colony modules in the designs, a fleet of several groups is freed, a single group goes the colonizer way (0049c790). */
export const arrivedPlayerFleet = (g: Galaxy, host: OrderHost, fleet: Fleet): boolean => {
  if (fleet.owner === g.player) {
    let n = 0;
    for (const grp of fleet.groups) {
      n = byte(n + (grp.design.colonyModules ?? 0));
    }
    if (n !== 0) {
      if (fleet.groups.length > 1) {
        clearFleetOrders(fleet);
        return true;
      }
      return arrivedColonizer(g, host, fleet);
    }
  }
  return true;
};

/** 0049cd80(fleet): the arrival handler by the head group kind. The player's fleets go to 0049cd30. Kind 1 colony ships, 2 clears a finished state-1 / 5 order, 4 and 5 attackers, 6 troop ships,
 *  8 merges into another kind-8 fleet of the owner at the star (the fleet is killed, DAT_005230ff set: returns false). Every other kind leaves the fleet as it is. */
export const handleArrival = (
  g: Galaxy,
  rng: MsvcRng,
  tick: number,
  world: DesignWorld,
  host: OrderHost,
  fleet: Fleet,
): boolean => {
  if (fleet.owner === g.player) {
    return arrivedPlayerFleet(g, host, fleet);
  }
  const head = fleet.groups[0];
  switch (head.kind) {
    case 1:
      return arrivedColonizer(g, host, fleet);
    case 2:
      if ((head.state === S.FreeStarTrip || head.state === S.GoToStar) && head.target === fleet.star) {
        freeOrders(fleet);
      }
      return true;
    case 4:
    case 5:
      return arrivedAttacker(g, rng, world, host, fleet);
    case 6:
      return arrivedInvader(g, rng, tick, host, fleet);
    case 8: {
      const other = fleet.star!.fleets.find(
        (f) => f !== fleet && f.owner === fleet.owner && f.groups[0].kind === K.StateSeven,
      );
      if (other === undefined) {
        return true;
      }
      other.groups = [...fleet.groups, ...other.groups];
      fleet.groups = [];
      killFleet(g, host, fleet);
      host.fleetsChanged();
      return false;
    }
    default:
      return true;
  }
};
