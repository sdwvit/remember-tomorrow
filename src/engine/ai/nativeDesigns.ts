// Native save designs (designs.dat + the id table of aistate.dat) as the ShipDesign records of the AI design table (Galaxy.designs, native DAT_005e13a0).
// The file stores each design's record only in part: the stats that the design creator computes (capacity, attack, defence, speed) come from the
// stored fields the same way createDesign.ts derives them (capacity = resource cost 5 / mode divisor, speed / range = tail words), the hull class and size from the body table.
import type { Design } from "../../game/designs";
import type { NativeAiState } from "../nativeTypes";
import { combatOfNativeDesign } from "../battle/combat";
import { BODY_TABLE } from "./bodyTable";
import { DESIGNS_PER_RACE, DESIGNS_PER_TYPE, DESIGN_TYPES, designIndex } from "./designs";
import { EMPIRE_COUNT } from "../races";
import type { Galaxy, ShipDesign } from "./model";
import { fuelOf } from "./equip";

/** Hull capacity divisor of createDesign.ts (design mode = AISkill: 1, 2, else). */
const capacityOf = (cargoCost: number, mode: number): number => {
  let c;
  if (mode === 1) {
    c = cargoCost / 12;
  } else if (mode === 2) {
    c = cargoCost * 0.0625;
  } else {
    c = cargoCost * 0.125;
  }
  return Math.trunc(c <= 1 ? 1 : c);
};

/** One stored design as the AI reads it. Throws when the body id is not in the body table (a corrupt save). */
export const shipDesignOf = (d: Design, mode: number): ShipDesign => {
  const body = BODY_TABLE.find((b) => b !== null && b.id === d.bodyId);
  if (!body) {
    throw new Error(`native design ${d.name}: unknown body id ${d.bodyId}`);
  }
  const [id, , health] = d.body;
  const fuelTank = fuelOf(d.layers.flat().map((i) => i.ref));
  return {
    id,
    bodyId: body.id,
    name: d.name,
    invasionModules: d.head[2],
    colonyModules: d.head[1],
    scannerRange: d.head[0],
    fuelTank,
    health,
    shieldReload: d.s54,
    shipClass: body.class,
    sizeIndex: body.typeNo,
    range: d.tail.w2c > 0 ? fuelTank : 0, // NOT NATIVE: the tanks' volume (map units), 0 without tanks; not the stored link-length sum (toShipDesign)
    speed: d.tail.w30,
    refs: 0,
    hangarLimit: d.head[3],
    attack: d.tail.d0[0],
    defence: d.tail.d2[0],
    capacity: capacityOf(d.base[5], mode),
    costs: [d.base[0], d.base[1], d.base[2], d.base[3], d.base[4]],
    combat: combatOfNativeDesign(d),
  };
};

/** Every stored design by id (fleet groups refer to designs by id). */
export const shipDesignsById = (designs: readonly Design[], mode: number): Map<number, ShipDesign> =>
  new Map(designs.map((d) => [d.body[0], shipDesignOf(d, mode)]));

/** Ids of aistate.dat that designs.dat has no design for. Native leaves such a slot empty (NULL), so the save still loads; callers report the list. */
export const danglingDesignIds = (ai: NativeAiState, designs: readonly Design[]): { race: number; id: number }[] => {
  const known = new Set(designs.map((d) => d.body[0]));
  return ai.races.flatMap((r) =>
    r.designs
      .flat()
      .filter((id) => id !== -1 && !known.has(id))
      .map((id) => ({ race: r.race, id })),
  );
};

/** Fills Galaxy.designs from the id table of aistate.dat; slots the save leaves at -1 stay empty (createDesign fills them lazily). Returns the by-id map for the fleets. */
export const installNativeDesigns = (
  g: Galaxy,
  ai: NativeAiState,
  designs: readonly Design[],
): Map<number, ShipDesign> => {
  const byId = shipDesignsById(designs, ai.aiSkill);
  g.designs = Array<ShipDesign | null>(EMPIRE_COUNT * DESIGNS_PER_RACE).fill(null);
  for (const r of ai.races) {
    for (let type = 0; type < DESIGN_TYPES; type++) {
      for (let sub = 0; sub < DESIGNS_PER_TYPE; sub++) {
        const id = r.designs[type]?.[sub] ?? -1;
        if (id === -1) {
          continue;
        }
        const design = byId.get(id);
        if (!design) {
          continue;
        } // 00495870: the id indexes table DAT_004e3e68 without a check; an id with no design reads NULL = empty slot (see danglingDesignIds)
        g.designs[designIndex(r.race, type, sub)] = design;
      }
    }
  }
  return byId;
};
