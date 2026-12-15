import { saveSlot } from "../app/persist";

// The browser's slots (IndexedDB) are the one place saves live. A save made elsewhere gets in only when the player asks: Shift+click on a slot
// opens a file dialog, and the chosen slot file (JSON: { engine, scenarioFile, race?, level? }, what tools/native-save/convert.mts writes from a save
// of the original game) is stored in that slot, replacing what it held.

/** Opens the file dialog. Must run inside the click handler, or the browser blocks the dialog. Resolves to null when cancelled. */
export const pickSlotFile = (): Promise<File | null> =>
  new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });

/** Stores the file as slot n. Returns false (slot untouched) when it is not a slot file. */
export const importSlotFile = async (n: number, file: File): Promise<boolean> => {
  let p: { engine?: { scenario?: unknown }; scenarioFile?: unknown } | null;
  try {
    p = JSON.parse(await file.text());
  } catch {
    return false;
  }
  if (!p || typeof p !== "object" || !p.engine || typeof p.engine.scenario !== "string" || typeof p.scenarioFile !== "string") {
    return false;
  }
  await saveSlot(n, p, new Date(file.lastModified));
  return true;
};
