// What the Constructor works on: the item table, the hull table and the stock designs, loaded from public/design (tools/assets/design_data.py),
// and the editable draft of one design. Pure helpers, no React.
import { type Equip, EQUIP_KINDS, type EquipKind } from "./equip";
import { findEquip, type Design, type DesignItem } from "./designs";
import { parseHulls, type Hull } from "./hulls";
import { cellInfoFromJson, type CellInfo, type CellInfoJson } from "./cellinfo";
import { assetUrl } from "../lib/assetUrl";
import { placeableItems } from "../engine/ai/designeditor";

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
    const [equip, hl, ds] = await Promise.all([
      json<Equip[]>("/json/design/equip.json"),
      fetch(assetUrl("/json/design/hulls.json")).then((r) => r.text()),
      fetch(assetUrl("/json/design/default.json")).then(async (r) => JSON.parse(await r.text()) as Design[]),
    ]);
    const stock = ds.map((d) => withArmour(fromNative(d.name, d.bodyId, d.layers)));
    return { equip, hulls: parseHulls(hl), stock };
  })().catch((e) => ((cache = null), Promise.reject(e))));

const fromNative = (name: string, bodyId: number, layers: DesignItem[][]): Draft => ({
  name,
  bodyId,
  layers: layers.map((l) =>
    l.map((i) => ({
      x: i.x,
      y: i.y,
      tech: i.ref.tech,
      forClass: i.ref.forClass,
      // a turret mount keeps the weapon it carries; the native flag is how many of it
      ...(i.turret
        ? { turret: { weapon: { tech: i.turret.ref.tech, forClass: i.turret.ref.forClass }, count: i.turret.flag } }
        : {}),
    })),
  ),
});

export const cellCache = new Map<string, Promise<CellInfo>>();
export const loadCells = (file: string) => {
  let p = cellCache.get(file);
  if (!p) {
    cellCache.set(
      file,
      (p = fetch(assetUrl(`/json/design/cellinfo/${file}`)).then(async (r) =>
        cellInfoFromJson((await r.json()) as CellInfoJson),
      )),
    );
  }
  return p;
};

/** The design with Aluminum armour of its hull class when it carries no armour: armour is never left unselected. */
export const withArmour = (d: Draft): Draft => {
  const armour = placeableItems(d.bodyId).filter((e) => e.class === 4);
  const alu = armour.find((e) => e.tech === "SCAALU");
  if (!alu || d.layers.length === 0 || d.layers.flat().some((i) => armour.some((e) => e.tech === i.tech && e.forClass === i.forClass))) {
    return d;
  }
  return { ...d, layers: d.layers.map((l, i) => (i === 0 ? [...l, { x: 0, y: 0, tech: alu.tech, forClass: alu.forClass }] : l)) };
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
