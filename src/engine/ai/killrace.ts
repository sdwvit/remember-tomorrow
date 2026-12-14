// An empire lost its last presence (native 00434930, called by the AI driver 0049ffa0).
import { RACES } from "../races";
import type { AiCtx } from "./aictx";
import { logMessage, MESSAGE_KIND } from "./messages";
import { type Empire } from "./model";

/** Message kind 8: the one kind that raises the UI flag by default (MESSAGE_NOTIFY_INITIAL). */
const KIND_RACE_DESTROYED = MESSAGE_KIND.raceDestroyed;
/** "Раса полностью уничтожена: %s" (0x4cc778) */
const MSG_RACE_DESTROYED = "Раса полностью уничтожена: ";

/**
 * 00434930(race): tell the script world ("KILLED RACE n"), drop the contact between the dead race and the player, and tell the player when they knew it.
 * The block for the diplomacy screen showing that race (DAT_005b4ae4 == race: selection moves to the player) lives in the screen: Diplomacy.tsx `seatedRace`,
 * driven by the dropped contact bit above.
 * The script (KILLED RACE handler) decides everything else about the race (e.g. marking it inactive, id 23).
 */
export const killRace = (ctx: AiCtx, race: Empire): void => {
  const { g } = ctx;
  const row = g.races[race];
  if (!row.present) return;
  const knewPlayer = row.knownBy.has(g.player);
  ctx.script.ask(`KILLED RACE ${race}`, [{ kind: 0, value: race }]);
  g.races[g.player].knownBy.delete(race);
  row.knownBy.delete(g.player);
  if (knewPlayer)
    logMessage(
      g,
      KIND_RACE_DESTROYED,
      null,
      MSG_RACE_DESTROYED + RACES[race].nativeName,
      [RACES[race].nativeName],
    );
};
