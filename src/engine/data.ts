// The game data the engine reads, from public/json (the same files the UI uses): the tech tree, the equipment, the hulls and their cell maps,
// the stock designs and the start economy every scenario shares. main.tsx loads them before the first render (loadEngineData); tests read
// them from disk (test/setup.ts). The tables are filled in place, so the modules that hold them are imported as before.
import { setTechTree, type TechJson } from "./research";
import { setEquipment, type EquipJson } from "./ai/equip";
import { setBodies, type CellInfoJson, type HullJson } from "./ai/bodyTable";
import { setStockDesigns, type NativeDesignItemJson } from "./ai/playerdesign";
import { setEconomyBase } from "./economy/economyBase";

export interface EngineDataJson {
  tech: TechJson[];
  equip: EquipJson[];
  hulls: HullJson[];
  /** by file name, as HullJson.cells names them */
  cells: Record<string, CellInfoJson>;
  designs: { name: string; bodyId: number; layers: NativeDesignItemJson[][] }[];
  economyBase: unknown;
}

export const setEngineData = (d: EngineDataJson): void => {
  setTechTree(d.tech);
  setEquipment(d.equip);
  setBodies(d.hulls, d.cells);
  setStockDesigns(d.designs);
  setEconomyBase(d.economyBase);
};

/** Reads the files through `get` (a public path such as "/json/TECH.json" -> its parsed JSON) and fills the engine's tables. */
export const loadEngineData = async (get: (path: string) => Promise<unknown>): Promise<void> => {
  const [tech, equip, hulls, designs, economyBase] = (await Promise.all([
    get("/json/TECH.json"),
    get("/json/design/equip.json"),
    get("/json/design/hulls.json"),
    get("/json/design/default.json"),
    get("/json/economy/base.json"),
  ])) as [TechJson[], EquipJson[], HullJson[], EngineDataJson["designs"], unknown];
  const files = [...new Set(hulls.map((h) => h.cells))];
  const cells = Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, (await get(`/json/design/cellinfo/${f}`)) as CellInfoJson] as const)),
  );
  setEngineData({ tech, equip, hulls, cells, designs, economyBase });
};
