// Relation values between two empires, as the AI sees them (diplomacy module, update_relation_value).
import type { Galaxy, Empire } from "./model";
import { NO_EMPIRE } from "./model";
import type { ScriptHost } from "./script";

/** 0044f0e0 (update_relation_value): the attitude of empire `a` toward `b`, 1 (war) .. 9 (allied), 5 neutral.
 *  Pairs without the player come straight from the race table (allies +4 -> 9, enemies +0 -> 1, else 5).
 *  Pairs with the player are asked of the script "GET RELATIONS VALUE %d" once per game step per other empire (DAT_005b4b38 stamp / DAT_005b4b3c value); an
 *  unanswered script (DAT_005b4b28 stays 1) leaves the value 5. */
export const relationValue = (g: Galaxy, script: ScriptHost, tick: number, a: Empire, b: Empire): number => {
  if (a === NO_EMPIRE || b === NO_EMPIRE) {
    return 5;
  }
  let a0: number = a;
  if (a === g.player) {
    a0 = b;
  } else if (b !== g.player) {
    if (g.races[a0].allies.has(b)) {
      return 9;
    }
    return g.races[a0].enemies.has(b) ? 1 : 5;
  }
  if (g.rel.stamp[a0] !== tick) {
    g.rel.stamp[a0] = tick;
    const answer = script.ask(`GET RELATIONS VALUE ${a0}`);
    if (answer !== undefined) {
      g.rel.value[a0] = answer;
      return answer;
    }
    g.rel.value[a0] = 5;
  }
  return g.rel.value[a0];
};
