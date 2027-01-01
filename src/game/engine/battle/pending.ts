import { recordAid } from "../mergerHistory";
// The interactive battle between the AI turn and the player: 004aae30 + 0044c470 build the fight and block in the battle screen, 004ab510 then applies the losses.
// The web cannot block inside the turn, so the turn only parks the session here (BattleSlot) and the player's `battleResult` command applies the result later.
// A retreat sends the player's surviving fleets to the star of the retreat link (004ab510: route search, 004ad960); a fleet without a route is lost.
// The opponent's ships retreat by its own link (DAT_005b469c): when the player wins and opponent ships are left (they fled the field), their fleets go to its star.
// APPROXIMATION: the groups' order states are not reset (native 004ab510 clears them).
import { killFleet } from "../ai/arrival";
import type { BattleHost } from "../ai/battle";
import {
  isSatellite,
  hangarDivisor,
  type Empire,
  type Fleet,
  type Galaxy,
  type ShipDesign,
  type ShipGroup,
  type Star,
  type StarLink,
} from "../ai/model";
import { retreatLinks } from "../ai/orbit";
import { planRoute } from "../ai/playerorders";
import { setFleetRoute, unlinkKilledFleets } from "../ai/fleetops";
import { logMessage, MESSAGE_KIND } from "../ai/messages";
import { createBattleSession } from "./session";
import { buildBattleSides, type BattleSides, type SideEntry } from "./sides";
import type { BattleResult, BattleSession } from "./types";
import { MsvcRng } from "../rng";

/** What a fight is made from: a save made while it waits keeps this (snapshot/state.ts), and a restore sets the same fight up again, from its start. */
export type BattleSetup = {
  star: Star;
  opponent: Empire;
  playerRetreat: StarLink | null;
  /** The opponent's retreat link (DAT_005b469c); absent (a save made before it was kept) = none. */
  opponentRetreat?: StarLink | null;
  playerAttacked: boolean;
  /** The fight's own random stream (MSVC rand seeded with this, one draw of the game's stream when it started): the fight does not draw from the game's
   * stream, so the game's random state is the same however the fight goes, and the fight replays the same from a save. DEVIATION: native fights draw from the one CRT rand. */
  seed: number;
};
export type PendingBattle = {
  session: BattleSession;
  /** Where the fight is: a star's name, or the race of a duel. */
  place: string;
  /** What a save keeps to set the fight up again; null for a duel (the script run waits on it, so no save is made while it is fought). */
  setup: BattleSetup | null;
  resolve(result: BattleResult): void;
};
/** A fight that began while another one waited: `start` parks it in the slot, unless one of its sides is gone by then. */
export type QueuedBattle = { setup: BattleSetup; start(): void };
/** One battle at a time: the player is in one fight, the turn does not go on while it waits. Further fights of the same step wait in `queue`, in order. */
export type BattleSlot = { pending: PendingBattle | null; queue: QueuedBattle[] };

type Survivors = BattleResult["playerSurvivors"];

/** Sets each stack to its own ship's health left (`health`, one per entry); a stack with none left leaves its fleet (and a hangar child leaves its carrier).
 * Without `health` (a stub result) a stack takes what is left of its design name's total. Before, the total was always handed out in list order, so the damage of
 * several stacks of one design piled onto the last ones: three damaged corvettes (one per stack) came back as two. */
const applySurvivors = (
  g: Galaxy,
  host: BattleHost,
  entries: SideEntry[],
  survivors: Survivors,
  health?: number[],
): void => {
  const budget = new Map(survivors.map((s) => [s.name, s.count]));
  for (const [i, entry] of entries.entries()) {
    const kept = health
      ? Math.min(entry.count, health[i] ?? 0)
      : Math.min(entry.count, budget.get(entry.design.name) ?? 0);
    budget.set(entry.design.name, (budget.get(entry.design.name) ?? 0) - kept);
    if (kept > 0) {
      entry.group.count = kept;
      continue;
    }
    const { fleet, group, carrier } = entry;
    if (carrier) {
      const at = carrier.children.indexOf(group);
      if (at < 0) {
        continue;
      }
      carrier.children.splice(at, 1);
      carrier.loaded += hangarDivisor(group.design); // the hangar room the fighters held is free again
    } else {
      const at = fleet.groups.indexOf(group);
      if (at < 0) {
        continue;
      }
      fleet.groups.splice(at, 1);
    }
    group.design.refs = group.design.refs! - 1;
    for (const child of group.children) {
      if (isSatellite(child)) {
        child.design.refs = child.design.refs! - 1;
      }
    }
    group.children = [];
  }
  for (const fleet of new Set(entries.map((e) => e.fleet))) {
    if (fleet.groups.length === 0) {
      killFleet(g, host, fleet);
    }
  }
};

/** 004ab510: the survivors of both sides replace the stacks of the star's fleets; emptied fleets die. */
export const applyBattleResult = (
  g: Galaxy,
  host: BattleHost,
  star: Star,
  sides: BattleSides,
  result: BattleResult,
): void => {
  applySurvivors(g, host, sides.player, result.playerSurvivors, result.playerHealth);
  applySurvivors(g, host, sides.enemy, result.enemySurvivors, result.enemyHealth);
  host.fleetsChanged();
  host.redrawStar(star);
};

/** 0044c470 end: the script event; the args head first: the star, the opponent race and 1 when the player's side won (StartE1XE returned true). */
const announceBattle = (g: Galaxy, host: BattleHost, star: Star, opponent: Empire, result: BattleResult): void =>
  host.scriptEvent(g, "BATTLE FINISHED", [
    { kind: 2, value: star },
    { kind: 1, value: opponent },
    { kind: 0, value: result.outcome === "won" ? 1 : 0 },
  ]);

/** 004ab510, retreat branch: every surviving fleet of the side goes to the star of the retreat link, or dies when there is no route. */
const retreatFleets = (g: Galaxy, host: BattleHost, star: Star, entries: SideEntry[], link: StarLink): void => {
  for (const fleet of new Set(entries.map((e) => e.fleet))) {
    if (fleet.groups.length === 0 || fleet.star !== star || fleet.route.length > 0) {
      continue;
    }
    for (const group of fleet.groups) {
      group.range = group.design.range;
    } // 004ab510 refuels the retreating groups to the design's range
    const route = planRoute(g, fleet, link.star);
    if (route) {
      setFleetRoute(g, fleet, route);
    } else {
      killFleet(g, host, fleet);
    }
  }
};

/** Debug: the global `dumpBattle()` (browser console) returns the fight in progress, the setup, both side lists and the session view, and saves it
 * as a JSON file. Set up with each fight; it keeps describing the last one. */
const installBattleDump = (g: Galaxy, ctx: BattleSetup, sides: BattleSides, session: BattleSession): void => {
  const link = (l: StarLink | null | undefined) => (l ? { star: l.star.name, dist: l.dist } : null);
  const entries = (list: SideEntry[]) =>
    list.map((e) => ({
      fleet: e.fleet.id,
      owner: e.fleet.owner,
      design: e.design.name,
      kind: e.group.kind,
      count: e.count,
      designRange: e.design.range ?? null,
      groupRange: e.group.range ?? null,
      canRetreat: e.canRetreat,
      mounts: e.design.combat?.mounts.length ?? 0,
      attack: e.design.attack,
      defence: e.design.defence,
      carrier: e.carrier?.design.name ?? null,
    }));
  const dump = () => {
    const out = {
      star: ctx.star.name,
      opponent: ctx.opponent,
      player: g.player,
      playerAttacked: ctx.playerAttacked,
      playerRetreat: link(ctx.playerRetreat),
      opponentRetreat: link(ctx.opponentRetreat),
      // a link is a side's retreat when no enemy of that side is in the star's presence (+0x94) or fleet-owner mask (+0x90) (004ad290)
      links: ctx.star.links.map((l) => ({
        star: l.star.name,
        dist: l.dist,
        fleets: [...new Set(l.star.fleets.map((f) => f.owner))],
        presence: [...l.star.presence],
        fleetOwners: [...l.star.fleetOwners],
      })),
      playerEnemies: [...g.races[g.player].enemies],
      opponentEnemies: [...g.races[ctx.opponent].enemies],
      sides: { player: entries(sides.player), enemy: entries(sides.enemy) },
      ai: session.debug?.() ?? null,
      view: session.view(),
    };
    if (typeof document !== "undefined") {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: "application/json" }));
      a.download = `battle-${ctx.star.name}-${out.view.tick}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    }
    return out;
  };
  (globalThis as unknown as { dumpBattle?: typeof dump }).dumpBattle = dump;
};

/** Sets up the fight of the player (the player's side is always the "player" side, whoever entered the star first) at `star` and parks it in the slot.
 * `announce` false: a restore setting up again a fight that was waiting in the save (its log message is already there). */
export const startInteractiveBattle = (
  slot: BattleSlot,
  g: Galaxy,
  host: BattleHost,
  ctx: BattleSetup,
  announce = true,
): void => {
  const stream = new MsvcRng(ctx.seed),
    rng = () => stream.rand();
  const sides = buildBattleSides(
    g,
    ctx.star,
    g.player,
    ctx.playerRetreat ? ctx.playerRetreat.dist : null,
    ctx.opponentRetreat ? ctx.opponentRetreat.dist : null,
  );
  const session = createBattleSession({
    starName: ctx.star.name,
    sides,
    rng,
    canRetreat: ctx.playerRetreat !== null,
    deployment: ctx.playerAttacked,
    attacker: ctx.playerAttacked ? "enemy" : "player",
  });
  if (import.meta.env?.DEV) {
    installBattleDump(g, ctx, sides, session);
  }
  if (announce) {
    logMessage(g, MESSAGE_KIND.battle, ctx.star, `Battle at ${ctx.star.name}`, [ctx.star.name]);
  }
  slot.pending = {
    session,
    place: ctx.star.name,
    setup: { ...ctx },
    resolve: (result) => {
      slot.pending = null;
      applyBattleResult(g, host, ctx.star, sides, result);
      if (result.outcome === "retreated" && ctx.playerRetreat) {
        retreatFleets(g, host, ctx.star, sides.player, ctx.playerRetreat);
      }
      if (result.outcome === "won" && ctx.opponentRetreat) {
        retreatFleets(g, host, ctx.star, sides.enemy, ctx.opponentRetreat); // the opponent's survivors left the field by retreating
      }
      if (result.outcome === "won") {
        recordAid(g, g.player, ctx.opponent);
      }
      if (result.outcome === "lost") {
        recordAid(g, ctx.opponent, g.player);
      }
      announceBattle(g, host, ctx.star, ctx.opponent, result);
      unlinkKilledFleets(g); // the fight ran outside the fleet step, whose sweep would leave the dead fleets listed until the next step
    },
  };
};

/** Puts a fight behind the one that waits. Its retreat links and side lists are made when its turn comes: the fights before it may have changed them. */
export const queueInteractiveBattle = (slot: BattleSlot, g: Galaxy, host: BattleHost, setup: BattleSetup): void => {
  slot.queue.push({
    setup,
    start: () => {
      const sides = buildBattleSides(g, setup.star, g.player, null);
      if (sides.player.length === 0 || sides.enemy.length === 0) {
        return; // an earlier fight (at the same star) left nobody to fight
      }
      startInteractiveBattle(slot, g, host, { ...setup, ...retreatLinks(g, setup.star, setup.opponent) });
    },
  });
};

/** After a fight is resolved: parks the next queued one that still has two sides. */
export const startNextBattle = (slot: BattleSlot): void => {
  while (!slot.pending && slot.queue.length > 0) {
    slot.queue.shift()!.start();
  }
};

/** Ships on each side of the duel (0044c640 links 20 records per side). */
const DUEL_SHIPS = 20;

/**
 * The duel of script id 65 (0044c640): 20 ships of `first` (the player's side) against 20 of `second`, each ship with its design's health (design +0x48) as hit points,
 * in the battle screen (StartE1XE with no retreat). The ships are not in any fleet and nothing is lost: `done` gets the result byte of 0045e1c0, 1 when the first
 * side has no ship left, else 0. `seed` starts the fight's own random stream (see BattleSetup.seed).
 */
export const startDuelBattle = (
  slot: BattleSlot,
  duel: { first: ShipDesign; second: ShipDesign; firstOwner: Empire; secondOwner: Empire; place: string; seed: number },
  done: (result: number) => void,
): void => {
  const entries = (design: ShipDesign, owner: Empire): SideEntry[] =>
    Array.from({ length: DUEL_SHIPS }, () => ({
      group: {
        kind: 0,
        state: 0,
        target: null,
        design,
        count: design.health,
        modules: 0,
        loaded: 0,
        children: [],
        owner,
      } satisfies ShipGroup,
      fleet: { owner } as Fleet, // the session reads only the owner
      design,
      count: design.health,
      carrier: null,
      canRetreat: false,
    }));
  const stream = new MsvcRng(duel.seed);
  const session = createBattleSession({
    starName: duel.place,
    sides: { player: entries(duel.first, duel.firstOwner), enemy: entries(duel.second, duel.secondOwner) },
    rng: () => stream.rand(),
    canRetreat: false,
  });
  slot.pending = {
    session,
    place: duel.place,
    setup: null,
    resolve: (result) => {
      slot.pending = null;
      done(result.playerSurvivors.some((s) => s.count > 0) ? 0 : 1);
    },
  };
};
