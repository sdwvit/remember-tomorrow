// What the Constructor works on: the item table, the hull table and the stock designs, loaded from public/design (tools/assets/design_data.py),
// and the editable draft of one design. Pure helpers, no React.
import { type Equip, EQUIP_KINDS, type EquipKind } from "./equip";
import { findEquip, type Design } from "./designs";
import { hullFiles, hulls, type Hull } from "./hulls";
import { cellInfoFromJson, type CellInfo } from "./cellinfo";
import { assetUrl } from "../../resources/assetUrl";
import { withArmour } from "../engine/ai/designeditor";
import { draftOfNative } from "../engine/ai/playerdesign";

export { withArmour };

export interface DraftItem {
  x: number;
  y: number;
  tech: string;
  forClass: number;
  /** turned a quarter: width and height swap */ rot?: boolean;
  /** a turret mount's load: the weapon and how many of it */ turret?: {
    weapon: { tech: string; forClass: number };
    count: number;
  };
}
/** An editable design: the hull and, per deck, the fitted items (cell coordinates of the hull grid). */
export interface Draft {
  name: string;
  bodyId: number;
  layers: DraftItem[][];
}
export interface DesignData {
  equip: Equip[];
  hulls: Hull[];
  stock: Draft[];
}

let cache: Promise<DesignData> | null = null;
export const loadDesignData = (): Promise<DesignData> =>
  (cache ??= (async () => {
    const json = async <T>(url: string) => JSON.parse(await (await fetch(assetUrl(url))).text()) as T;
    const [equip, ds] = await Promise.all([
      json<Equip[]>("/json/design/equip.json"),
      json<Design[]>("/json/design/default.json"),
    ]);
    const stock = ds.map((d) => withArmour(draftOfNative(d.name, d.bodyId, d.layers)));
    return { equip, hulls, stock };
  })().catch((e) => ((cache = null), Promise.reject(e))));

export const cellCache = new Map<string, Promise<CellInfo>>();
export const loadCells = (file: string) => {
  let p = cellCache.get(file);
  if (!p) {
    p = Promise.resolve().then(() => cellInfoFromJson(hullFiles[file]));
    cellCache.set(file, p);
  }
  return p;
};

export const emptyDraft = (hull: Hull, name = ""): Draft =>
  withArmour({
    name,
    bodyId: hull.id,
    layers: Array.from({ length: hull.layers }, () => []),
  });

export const itemOf = (equip: Equip[], i: DraftItem) =>
  findEquip(equip, { tag: 0, tech: i.tech, forClass: i.forClass });

export { EQUIP_KINDS };
