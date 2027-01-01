// The game data the engine reads, from public/json (the same files the UI uses): the tech tree, the equipment, the hulls and their cell maps,
// the stock designs and the start economy every scenario shares. main.tsx loads them before the first render (loadEngineData); tests read
// them from disk (test/setup.ts). The tables are filled in place, so the modules that hold them are imported as before.
import { setTechTree, type TechJson } from "./research";
import { setEquipment, type EquipJson } from "./ai/equip";
import { setBodies } from "./ai/bodyTable";
import { hulls, setHulls, type HullFile } from "../ships/hulls";
import { setStockDesigns, type NativeDesignItemJson } from "./ai/playerdesign";
import { setEconomyBase } from "./economy/economyBase";

export interface EngineDataJson {
  tech: TechJson[];
  equip: EquipJson[];
  cells: Record<string, HullFile>;
  designs: { name: string; bodyId: number; layers: NativeDesignItemJson[][] }[];
  economyBase: unknown;
}

export const setEngineData = (d: EngineDataJson): void => {
  setTechTree(d.tech);
  setEquipment(d.equip);
  setHulls(d.cells);
  setBodies(hulls, d.cells);
  setStockDesigns(d.designs);
  setEconomyBase(d.economyBase);
};

// Vite enumerates the public directory for both static builds and development.
declare const __CELL_FILES__: string[];

export const loadEngineData = async (get: (path: string) => Promise<unknown>): Promise<void> => {
  const [tech, equip, designs, economyBase, files] = await Promise.all([
    get("/json/TECH.json") as Promise<TechJson[]>,
    get("/json/design/equip.json") as Promise<EquipJson[]>,
    get("/json/design/default.json") as Promise<EngineDataJson["designs"]>,
    get("/json/economy/base.json"),
    Promise.all(__CELL_FILES__.map(async (file) =>
      [file, (await get(`/json/design/cellinfo/${file}`)) as HullFile] as const,
    )),
  ]);
  setEngineData({ tech, equip, cells: Object.fromEntries(files), designs, economyBase });
};
