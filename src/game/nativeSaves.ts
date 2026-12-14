import { saveSlot } from "../app/persist";

// The browser's slots (IndexedDB) are the one place saves live. A save of the original game gets in only when the player asks:
// Shift+click on a slot opens a file dialog, and the chosen save folder (game/SAVEn: GALAXY.SCN, ecosav.11, ...) or its files
// are stored in that slot, replacing what it held. The payload is { native: { <file name>: ArrayBuffer } }.

/** Opens the file dialog (a folder or several files). Must run inside the click handler, or the browser blocks the dialog. Resolves to [] when cancelled. */
export const pickSaveFiles = (): Promise<File[]> =>
  new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.webkitdirectory = true; // choosing the SAVEn folder is one pick; the browser lists the files inside it
    input.addEventListener("change", () => resolve([...(input.files ?? [])]), {
      once: true,
    });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });

/** Stores the files as the native save of slot n. Returns false (slot untouched) when they are not a native save. */
export const importNativeFiles = async (
  n: number,
  picked: File[],
): Promise<boolean> => {
  const files: Record<string, ArrayBuffer> = {};
  for (const f of picked) files[f.name] = await f.arrayBuffer(); // a folder pick gives the files of every subfolder too; the names are the same set, the save has no subfolders
  if (!files["GALAXY.SCN"]) return false;
  await saveSlot(
    n,
    { native: files },
    new Date(Math.max(...picked.map((f) => f.lastModified))),
  );
  return true;
};
