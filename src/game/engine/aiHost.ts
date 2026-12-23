// The engine's side of the AI turn: what the ported AI code (engine/ai) asks of the economy, the diplomacy scripts and the UI.
// Seams that are not ported yet stay explicit throws (see unwiredTurnHost).
import { unwiredTurnHost } from "./ai/wiring";
import type { TurnHost } from "./ai/aictx";
import { runBriefBattle } from "./ai/battle";
import { queueInteractiveBattle, startInteractiveBattle, type BattleSlot } from "./battle/pending";
import { logMessage, MESSAGE_KIND } from "./ai/messages";
import { NO_EMPIRE, type Empire, type Galaxy } from "./ai/model";
import type { ScriptHost } from "./ai/script";
import { fighterBuildTime } from "./economy/buildtime";
import { changePlanetOwner, type ColonizeEnv } from "./economy/colonize";
import { EMPIRE_RACES } from "./races";

/** Message kind of diplomacy news in the log (native 00491900 kind 10). */
const MSG_WAR = MESSAGE_KIND.war;
const MSG_ALLIANCE = MESSAGE_KIND.alliance;

const raceKnownToPlayer = (g: Galaxy, race: Empire): boolean => g.races[race].knownBy.has(g.player);
const name = (race: Empire): string => EMPIRE_RACES[race];

export const makeTurnHost = (script: ScriptHost, economy?: Omit<ColonizeEnv, "g">, battles?: BattleSlot): TurnHost => {
  /**
   * Wars asked of the script while a conversation was open ("attacker defender"). DEVIATION: native's war announcement is a modal dialog, so the script's "START WAR" has marked
   * the war before 0044f210 returns; here the announcement parks the script and "START WAR" waits behind it, so until the player answers the war is not marked yet and every
   * further fleet of the attacker that meets the player the same day would declare it again (one log line and one announcement each).
   */
  const queuedWars = new Set<string>();
  const host: TurnHost = {
    ...unwiredTurnHost,
    selectedFleet: () => null,
    clearSelection: () => {},
    fleetsChanged: () => {},
    redrawStar: () => {},
    scriptEvent: (_g, statement, args) => {
      script.ask(statement, args);
    },

    /** native 0042f850: a planet changes hands (colony ship landed or invasion won). */
    colonize: (g, slot, star, owner, invaded) => {
      if (!economy) {
        throw new Error("0042f850 colonize: no economy state");
      }
      changePlanetOwner({ ...economy, g }, slot, star, owner, invaded);
    },

    /**
     * 004aae30 + 0044c470: the battle screen where the player takes part. The turn parks the fight in the battle slot; the player's `battleResult` command applies it.
     * A fight that begins while another one waits is queued behind it. Without a slot (no UI) the fight is resolved like an AI battle (004ac800).
     * DEVIATION: the side that entered the star is the first side (the opponent when a foreign fleet came in).
     */
    interactiveBattle: (g, ctx) => {
      if (!economy) {
        throw new Error("interactive battle: no random source");
      }
      const first = ctx.fleetOwnerIsForeign ? ctx.opponent : g.player;
      if (!battles) {
        runBriefBattle(g, economy.rng, host, ctx.star, first);
        return;
      }
      const setup = {
        seed: economy.rng.rand(),
        star: ctx.star,
        opponent: ctx.opponent,
        playerRetreat: ctx.playerRetreat,
        opponentRetreat: ctx.opponentRetreat,
        playerAttacked: ctx.fleetOwnerIsForeign,
      };
      if (battles.pending) {
        queueInteractiveBattle(battles, g, host, setup);
      } else {
        startInteractiveBattle(battles, g, host, setup);
      }
    },

    fighterBuildTime: (g, race, star, design, count) => fighterBuildTime(g.planets, race, star, design.capacity, count),

    /** native 00431270: gives up the idle hold of the empire's planets unless one of its colony / invader fleets is still waiting in state 6. */
    releaseHold: (g, owner) => {
      const waiting = g.fleets.some(
        (f) =>
          f.owner === owner &&
          f.groups.length > 0 &&
          (f.groups[0].kind === 1 || f.groups[0].kind === 6) &&
          f.groups[0].state === 6,
      );
      if (waiting) {
        return;
      }
      for (const planet of g.planets) {
        if (planet.owner === owner) {
          planet.setI(0, 0);
        }
      }
    },

    /** native 0044f210: the script decides what a war does to the relations; this announces it and drops the cached relation value. */
    startWar: (g, attacker, defender) => {
      if (attacker >= NO_EMPIRE || defender >= NO_EMPIRE || !g.races[attacker].present || !g.races[defender].present) {
        return;
      }
      const key = `${attacker} ${defender}`;
      if (g.races[attacker].enemies.has(defender) || (queuedWars.has(key) && script.pendingDialog?.())) {
        return;
      }
      queuedWars.delete(key);
      if (defender === g.player) {
        script.ask("START WAR ANNOUNCE", [{ kind: 0, value: attacker }]);
      }
      script.ask("START WAR", [
        { kind: 1, value: defender },
        { kind: 0, value: attacker },
      ]);
      if (!g.races[attacker].enemies.has(defender) && script.pendingDialog?.()) {
        queuedWars.add(key);
      }
      if (defender === g.player || attacker === g.player) {
        const other = defender === g.player ? attacker : defender;
        g.rel.stamp[other] = -1;
        logMessage(g, MSG_WAR, null, `${name(other)} declared war on us!`, [name(other)]);
      } else if (raceKnownToPlayer(g, attacker) && raceKnownToPlayer(g, defender)) {
        logMessage(g, MSG_WAR, null, `${name(attacker)} and ${name(defender)} went to war!`, [
          name(attacker),
          name(defender),
        ]);
      }
    },

    /** native 0044f3f0: `joiner` joins the alliance of `target` unless they are allied or at war already. */
    createAlliance: (g, joiner, target) => {
      if (g.races[target].allies.has(joiner) || g.races[target].enemies.has(joiner)) {
        return;
      }
      if (raceKnownToPlayer(g, target) && raceKnownToPlayer(g, joiner)) {
        logMessage(g, MSG_ALLIANCE, null, `${name(target)} and ${name(joiner)} formed an alliance`, [
          name(target),
          name(joiner),
        ]);
      }
      script.ask("CREATE ALLIANCE", [
        { kind: 1, value: joiner },
        { kind: 0, value: target },
      ]);
    },
  };
  return host;
};
