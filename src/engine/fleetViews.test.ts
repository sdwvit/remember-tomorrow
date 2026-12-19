import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { createEngine } from "./index";
import { loadNativeSave } from "../../tools/native-save/nativeSave";
import type { Equip } from "../game/equip";

const equip = JSON.parse(readFileSync(resolve(__dirname, "../../public/json/design/equip.json"), "utf8")) as Equip[];
it("fleet marks of a native save come from the hull classes of the groups", () => {
  const base = resolve(__dirname, "../../tools/native-save/fixtures/native_save8");
  const files: Record<string, ArrayBuffer> = {};
  for (const f of readdirSync(base)) {
    const b = readFileSync(resolve(base, f));
    files[f] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const e = createEngine({ ...loadNativeSave(files, 7, equip).init, ai: true });
  const icons = new Map<string, number>();
  for (const f of e.snapshot().fleets) {
    icons.set(f.icon ?? "none", (icons.get(f.icon ?? "none") ?? 0) + 1);
  }
  console.log("ICONS", JSON.stringify([...icons]));
  expect(icons.has("none")).toBe(false);
  // the multi-fleet summary's fields: every fleet with groups says how many colony / troop ships it has
  for (const f of e.snapshot().fleets) {
    expect(f.colonyShips).toBeLessThanOrEqual(f.shipCount);
    expect(f.troopShips).toBeLessThanOrEqual(f.shipCount);
  }
});
