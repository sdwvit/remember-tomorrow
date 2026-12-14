// What the Constructor works on: the item table, the hull table and the stock designs, loaded from public/design (tools/assets/design_data.py),
// and the editable draft of one design. Pure helpers, no React.
import { parseEquip, type Equip, EQUIP_KINDS, type EquipKind } from "./equip";
import { parseDesigns, findEquip, type DesignItem } from "./designs";
import { parseHulls, type Hull } from "./hulls";
import { parseCellInfo, type CellInfo } from "./cellinfo";
import { assetUrl } from "../assetUrl";

export interface DraftItem { x: number; y: number; tech: string; forClass: number; /** a turret mount's load: the weapon and how many of it */ turret?: { weapon: { tech: string; forClass: number }; count: number } }
/** An editable design: the hull and, per deck, the fitted items (cell coordinates of the hull grid). */
export interface Draft { name: string; bodyId: number; layers: DraftItem[][] }
export interface DesignData { equip: Equip[]; hulls: Hull[]; stock: Draft[] }

const bytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

let cache: Promise<DesignData> | null = null;
export const loadDesignData = (): Promise<DesignData> =>
  (cache ??= (async () => {
    const [eq, hl, ds] = await Promise.all([bytes(assetUrl("/design/equip.all")), fetch(assetUrl("/design/hulls.json")).then((r) => r.text()), bytes(assetUrl("/design/default.ds"))]);
    const equip = parseEquip(eq);
    const stock = parseDesigns(ds, equip).map((d) => fromNative(d.name, d.bodyId, d.layers));
    return { equip, hulls: parseHulls(hl), stock };
  })().catch((e) => ((cache = null), Promise.reject(e))));

const fromNative = (name: string, bodyId: number, layers: DesignItem[][]): Draft => ({
  name,
  bodyId,
  layers: layers.map((l) => l.map((i) => ({ x: i.x, y: i.y, tech: i.ref.tech, forClass: i.ref.forClass }))),
});

export const cellCache = new Map<string, Promise<CellInfo>>();
export const loadCells = (file: string) => {
  let p = cellCache.get(file);
  if (!p) cellCache.set(file, (p = bytes(assetUrl(`/design/cellinfo/${file}`)).then(parseCellInfo)));
  return p;
};

export const emptyDraft = (hull: Hull, name = ""): Draft => ({ name, bodyId: hull.id, layers: Array.from({ length: hull.layers }, () => []) });

export const itemOf = (equip: Equip[], i: DraftItem) => findEquip(equip, { tag: 0, tech: i.tech, forClass: i.forClass });

export const kindsOf = (equip: Equip[], kind: EquipKind, forClass: number) => equip.filter((e) => e.kind === kind && e.forClass === forClass);
export { EQUIP_KINDS };

/** Provisional totals from the item table only (weight, power balance); the native cost / attack / speed formulas are not ported yet. */
export const draftTotals = (equip: Equip[], d: Draft) => {
  let weight = 0, power = 0, count = 0;
  for (const l of d.layers) for (const i of l) {
    const e = itemOf(equip, i);
    if (!e) continue;
    count++; weight += e.weight; power += e.power;
  }
  return { weight, power, count };
};
