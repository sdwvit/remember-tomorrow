// Restores the AI state of a loaded native save (aistate.dat, native reader 00495870 with 00494480 and 00495320) into the galaxy:
// which empires are alive, each AI empire's invasion records and queued ships, and the global counters.
import { fromMask } from "./empireSet";
import type { NativeAiState } from "../../game/native/aistate";
import type { Galaxy, InvasionRecord, Star } from "./model";
import { addPlan } from "./plans";

export const applyAiState = (g: Galaxy, saved: NativeAiState): void => {
  const star = (name: string): Star => {
    const found = g.stars.find((s) => s.name === name);
    if (found === undefined) {
      throw new Error(`aistate.dat: star "${name}" is not in the scenario`);
    }
    return found;
  };
  g.races.forEach((row, race) => {
    row.present = (saved.aliveMask & (1 << race)) !== 0;
  });
  g.serial = saved.idCounter;
  g.fleetCounter = saved.humansFleetNum;
  g.aiSkill = saved.aiSkill;
  for (const rec of saved.races) {
    const ai = g.ai[rec.race];
    ai.invasions = [];
    // the file lists primary plans first; the native loader pushes those at the head and appends the others, which is the file order again
    for (const p of rec.invasionPlans) {
      const record: InvasionRecord = {
        target: star(p.target),
        start: p.startStar === null ? null : star(p.startStar),
        value: p.value,
        primary: p.primary,
        plannedEnemies: fromMask(p.plannedEnemiesMask),
        executing: p.executing,
      };
      if (p.primary) {
        ai.invasions.unshift(record);
      } else {
        ai.invasions.push(record);
      }
    }
    for (const ship of rec.ships) {
      const node = addPlan(
        g,
        rec.race,
        ship.kind,
        ship.role,
        ship.order,
        ship.target === null ? null : star(ship.target),
      );
      node.serial = ship.id;
      node.dpn = ship.dpn;
      if (ship.buildStar !== null) {
        node.buildStar = star(ship.buildStar);
      }
      if (ship.build !== null) {
        node.build = g.designs.find((d) => d?.name === ship.build) ?? null;
      }
    }
  }
  g.serial = saved.idCounter; // the nodes above drew serials; the saved counter is the truth
};
