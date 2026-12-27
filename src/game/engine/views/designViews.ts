import type { EngineCtx } from "../context";
import { designStats, type DesignStats } from "../ai/designeditor";
import type { ShipDesign } from "../ai/model";
import { designInstanceCounts } from "../ai/playerdesign";
import type { PlayerDesignView } from "../types";

/** The stats of a stored design never change (the hull and items are fixed), so they are worked out once per design object. */
const statsCache = new WeakMap<ShipDesign, DesignStats>();

/** The player's Constructor designs for the snapshot: the layout the editor reopens and the numbers of its status panel. */
export const playerDesignViews = (ctx: EngineCtx): PlayerDesignView[] => {
  const g = ctx.aiGalaxy;
  if (!g) {
    return [];
  }
  let counts: Map<string, number> | undefined;
  const out: PlayerDesignView[] = [];
  for (const d of g.playerDesigns ?? []) {
    if (d.bodyId === undefined || d.layout === undefined) {
      continue;
    } // a design without a layout (made by a script / an older save) has nothing to edit
    let stats = statsCache.get(d);
    if (stats === undefined) {
      const s = designStats(d.bodyId, d.layout, g.aiSkill, g.linkStats.min + g.linkStats.max);
      if (s === null) {
        continue;
      }
      statsCache.set(d, (stats = s));
    }
    counts ??= designInstanceCounts(g);
    out.push({
      name: d.name,
      bodyId: d.bodyId,
      layers: structuredClone(d.layout),
      stats,
      instances: counts.get(d.name) ?? 0,
    });
  }
  return out;
};
