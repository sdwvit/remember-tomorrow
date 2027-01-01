import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EQUIP_KINDS, byKind, forHullClass, type Equip } from "../../../src/game/ships/equip";
import { picOf, type TechPics } from "../../../src/game/tech/techPics";
import { checkStrip, pngSize } from "../../helpers/png";

const file = (p: string) => readFileSync(resolve(__dirname, "../../../", p));
const all = JSON.parse(file("public/json/design/equip.json").toString("utf8")) as Equip[];

describe("equip.json (from equip.all)", () => {
  it("parses 237 items: 108 weapons, 25 engines, 24 generators, 20 shields, 33 armours, 27 specials", () => {
    expect(all).toHaveLength(237);
    expect(Object.fromEntries(EQUIP_KINDS.map((k) => [k, byKind(all, k).length]))).toEqual({
      WEAPON: 108,
      ENGINE: 25,
      GENERATOR: 24,
      SHIELD: 20,
      ARMOUR: 33,
      SPECIAL: 27,
    });
  });
  it("resolves module pictures, list icons and tech previews", () => {
    const previews: TechPics = JSON.parse(file("public/json/research/techpics.json").toString("utf8"));
    for (const item of all) {
      pngSize(`design/pic/${item.picture}.png`);
      pngSize(`design/pic/${item.listPicture}.png`);
    }
    for (const id of new Set(all.map((item) => picOf(item.tech)))) {
      expect(previews).toHaveProperty(id);
      checkStrip(`research/tech/${id}.png`, previews[id]);
    }
  });
  it("every item has its header fields and six research numbers", () => {
    for (const e of all) {
      expect(e.tech, e.name).toMatch(/^SC/);
      expect(e.resReq, e.name).toHaveLength(6);
      expect(e.forClass, e.name).toBeGreaterThan(0);
      expect(e.cells, e.name).not.toBe("");
      expect(e.movie, e.name).not.toBe("");
    }
  });
  it("Laser: weapon attributes, flags and the sound/colour block", () => {
    const l = all.find((e) => e.name === "Laser")!;
    expect(l).toMatchObject({
      kind: "WEAPON",
      power: -25,
      weight: 7,
      forClass: 1,
      movie: "LLSR",
      tech: "SCLLSR",
      cells: "Weapons360",
      flags: ["LASER"],
      sound: "laser",
      color: [252, 0, 0],
    });
    expect(l.stats).toEqual({
      Damage: 1,
      ReloadTime: 15,
      Range: 450,
      Speed: 3000,
    });
    expect(l.resReq).toEqual([0, 0.08, 0.5, 0.1, 1.5, 1]);
  });
  it("engine, generator, shield, armour, fuel cell, hangar", () => {
    expect(all.find((e) => e.name === "Nuclear engine")).toMatchObject({
      kind: "ENGINE",
      power: -40,
      weight: 40,
      cells: "Engine",
      stats: { Output: 50 },
    });
    expect(all.find((e) => e.name === "Nuclear generator")).toMatchObject({
      kind: "GENERATOR",
      power: 100,
    });
    expect(all.find((e) => e.name === "Nuclear shield")!.stats).toEqual({
      DamageCapacity: 10,
      ReloadInterval: 25,
      ReloadValue: 1,
      RocketsPass: 0.4,
      RocketsPassOld: 0.8,
    });
    expect(all.find((e) => e.name === "Alluminium armour")).toMatchObject({
      weight: 0.63,
      stats: { DamageCapacity: 0 },
    });
    expect(all.find((e) => e.name === "Fuel cell I")).toMatchObject({
      forClass: 2,
      flags: ["FUEL"],
      stats: { Capacity: 1000 },
    });
    expect(all.filter((e) => e.flags.includes("HANGAR"))).toHaveLength(6);
  });
  it("the same name can exist for several hull classes", () => {
    expect(all.filter((e) => e.name === "Class 1 hangar").map((e) => e.forClass)).toEqual([2, 3]);
    expect(forHullClass(all, 1).length).toBeGreaterThan(0);
  });
});
