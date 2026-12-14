// The player's attitude per race is script state: a native save's dipsav.11 holds it, and the diplomacy screen must show that value.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../index";
import { loadNativeSave } from "../../game/nativeSave";
import { parseEquip } from "../../game/equip";
import { EMPIRE_RACES } from "../races";
import { installScriptData } from "./vmhost";
import { readScriptText } from "./vm/scriptFile";

const equip = parseEquip(
  new Uint8Array(
    readFileSync(resolve(__dirname, "../../../../game/equip.all")),
  ),
);
const slot = (dir: string) => {
  const base = resolve(__dirname, "../../game/fixtures", dir);
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(
      b.byteOffset,
      b.byteOffset + b.byteLength,
    ) as ArrayBuffer;
  }
  return files;
};
const gen = () => ({ text: readScriptText() });

describe("diplomacy attitudes from the saved script world", () => {
  it("the screen shows the save's GET RELATIONS VALUE, not a derived value", () => {
    installScriptData(gen());
    try {
      const e = createEngine({
        ...loadNativeSave(slot("native_save8"), 5, equip).init,
        ai: true,
      });
      const entries = e.snapshot().diplomacy!.entries;
      const byRace = new Map(entries.map((x) => [x.race, x]));
      expect(byRace.get(EMPIRE_RACES[1])!.attitude).toBe(4); // dipsav: scope 3 RELATIONS = 4, "GET RELATIONS VALUE 1" answers 4 (loadworld.test.ts)
      expect(byRace.get(EMPIRE_RACES[1])!.band).toBe("hostile");
      expect(entries.every((x) => x.attitude >= 1 && x.attitude <= 9)).toBe(
        true,
      );
    } finally {
      installScriptData(null);
    }
  });
});
