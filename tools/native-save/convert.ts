// A save of the original game (the files of a SAVEn folder) as a slot file of the browser game: { engine, scenarioFile, race, level }.
// The browser's Shift+click on a slot reads it. The seed is the one thing the original does not store.
import { createEngine } from "../../src/engine";
import { loadNativeSave } from "./nativeSave";

export type SlotFile = { engine: ReturnType<ReturnType<typeof createEngine>["save"]>; scenarioFile: string; race: string; level: string };

export function convertNativeSave(files: Record<string, ArrayBuffer | Uint8Array>, seed?: number): SlotFile {
  const n = loadNativeSave(files as Record<string, ArrayBuffer>, seed);
  return { engine: createEngine({ ...n.init, ai: true }).save(), scenarioFile: n.scenarioFile, race: n.race, level: "NORM" };
}
