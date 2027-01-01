import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";
import { EQUIPMENT, EQUIP_ENGINE, EQUIP_SPECIAL, SPECIAL_FUEL } from "../../../../src/game/engine/ai/equip";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import type { Design } from "../../../../src/game/ships/designs";
import { designStats, itemOf, mountCheck, ownHulls, placeCheck, placeableItems, type PlacedItem } from "../../../../src/game/engine/ai/designeditor";

const root = new URL("../../../../public/json/design/", import.meta.url);
const stock = JSON.parse(fs.readFileSync(new URL("default.json", root), "utf8")) as Design[];

/** The stock designs of the game as decks of PlacedItems. */
const decksOf = (d: (typeof stock)[number]): PlacedItem[][] =>
  d.layers.map((l) =>
    l.map((i) => ({
      x: i.x,
      y: i.y,
      tech: i.ref.tech,
      forClass: i.ref.forClass,
      ...(i.turret ? { turret: { weapon: i.turret.ref, count: i.turret.flag } } : {}),
    })),
  );

describe("stock designs obey the placement rules", () => {
  it("every item of every stock design is accepted", () => {
    const bad: string[] = [];
    for (const d of stock) {
      const decks = decksOf(d);
      decks.forEach((deck, layer) => {
        deck.forEach((p, i) => {
          const others = deck.filter((_, j) => j !== i);
          const it = itemOf(p)!;
          let r;
          if (it.class === 1 && it.kind === 200) {
            r = mountCheck(d.bodyId, layer, others, p);
          } else if (it.class === 4) {
            r = { ok: true as const };
          } else {
            r = placeCheck(d.bodyId, layer, others, p, p.x, p.y);
          }
          if (!r.ok) {
            bad.push(`${d.name}/${d.bodyId} deck ${layer} ${p.tech}@${p.x},${p.y}: ${r.reason}`);
          }
        });
      });
    }
    expect(bad.slice(0, 30)).toEqual([]);
  });
});

describe("placeCheck", () => {
  const d = stock[0]; // the stock fighter
  const decks = decksOf(d);
  const engine = decks[0].find((p) => itemOf(p)!.class === 2)!;
  const others = decks[0].filter((p) => p !== engine);
  it("reports each reason", () => {
    expect(placeCheck(d.bodyId, 0, others, engine, engine.x, engine.y)).toEqual({ ok: true });
    expect(placeCheck(d.bodyId, 0, others, engine, -1, 0)).toEqual({
      ok: false,
      reason: "outside",
    });
    expect(placeCheck(d.bodyId, 0, others, engine, 0, 0)).toEqual({
      ok: false,
      reason: "wrong-cell",
    }); // a hull corner is outside the hull shape
    expect(placeCheck(d.bodyId, 0, decks[0], engine, engine.x, engine.y)).toEqual({ ok: false, reason: "overlap" }); // on top of itself
    expect(placeCheck(d.bodyId, 1, others, engine, engine.x, engine.y)).toEqual({ ok: false, reason: "wrong-layer" });
    expect(placeCheck(d.bodyId, 0, others, { ...engine, forClass: 2 }, engine.x, engine.y)).toEqual({
      ok: false,
      reason: "wrong-class",
    });
    expect(placeCheck(d.bodyId, 0, others, engine, engine.x, engine.y, () => false)).toEqual({
      ok: false,
      reason: "not-available",
    });
    expect(placeCheck(d.bodyId, 0, others, { tech: "NOPE", forClass: 1 }, 5, 5)).toEqual({
      ok: false,
      reason: "unknown-item",
    });
  });
  it("a mount needs 1..5 weapons of the hull class", () => {
    const mount = decks[0].find((p) => p.turret)!;
    const rest = decks[0].filter((p) => p !== mount);
    expect(mountCheck(d.bodyId, 0, rest, mount)).toEqual({ ok: true });
    expect(
      mountCheck(d.bodyId, 0, rest, {
        ...mount,
        turret: { ...mount.turret!, count: 6 },
      }),
    ).toEqual({ ok: false, reason: "bad-weapon" });
    expect(mountCheck(d.bodyId, 0, rest, { ...mount, turret: undefined })).toEqual({ ok: false, reason: "bad-weapon" });
  });
});

describe("hulls, item lists and stats", () => {
  it("ownHulls lists only the race's hulls, smallest first", () => {
    const hulls = ownHulls(0);
    expect(hulls.length).toBeGreaterThan(3);
    expect(hulls.every((h) => h.race === 0)).toBe(true);
    expect(hulls.map((h) => h.typeNo)).toEqual([...hulls.map((h) => h.typeNo)].sort((a, b) => a - b));
  });
  it("placeableItems keeps the hull class and the availability filter", () => {
    const all = placeableItems(0);
    expect(all.length).toBeGreaterThan(10);
    expect(all.every((e) => e.forClass === 1)).toBe(true);
    expect(placeableItems(0, (e) => e.class === 2).every((e) => e.class === 2)).toBe(true);
    expect(placeableItems(-5)).toEqual([]);
  });
  it("every stock design is a buildable design", () => {
    const bad: string[] = [];
    for (const d of stock.slice(0, 40)) {
      const s = designStats(d.bodyId, decksOf(d));
      if (s === null || s.problems.length > 0) {
        bad.push(`${d.name}/${d.bodyId}: ${s?.problems.join(",")}`);
      } else if (!(s.weight > 0 && s.speed >= 0 && s.costs[0] >= 0)) {
        bad.push(`${d.name}/${d.bodyId}: odd numbers`);
      }
    }
    expect(bad).toEqual([]);
  });
  it("an empty hull is reported, an engine-less design too", () => {
    expect(designStats(0, [[]])?.problems).toEqual(["empty"]);
    const fighter = decksOf(stock[0]);
    const noEngine = [fighter[0].filter((p) => itemOf(p)!.class !== 2)];
    expect(designStats(stock[0].bodyId, noEngine)?.problems).toContain("no-engine");
  });
  it("more engines and generators make a faster design", () => {
    const base = decksOf(stock[0]);
    const slim = [
      base[0].filter((p) => itemOf(p)!.class !== 2).concat(base[0].filter((p) => itemOf(p)!.class === 2).slice(0, 1)),
    ];
    expect(designStats(stock[0].bodyId, base)!.speed).toBeGreaterThan(designStats(stock[0].bodyId, slim)!.speed);
  });
});

it.each([9, 10])("stationary hull %i needs no engine and rejects propulsion equipment", (typeNo) => {
  const body = BODY_TABLE.find((b) => b?.typeNo === typeNo)!;
  const catalogue = placeableItems(body.id);
  for (const item of EQUIPMENT.filter((e) => e.forClass === body.class)) {
    if (item.class === EQUIP_ENGINE || (item.class === EQUIP_SPECIAL && item.kind === SPECIAL_FUEL)) {
      expect(catalogue).not.toContain(item);
      expect(placeCheck(body.id, 0, [], item, 0, 0)).toEqual({ ok: false, reason: "wrong-class" });
    }
  }
  const armour = catalogue.find((e) => e.class === 4)!;
  expect(designStats(body.id, [[{ ...armour, x: 0, y: 0 }]])!.problems).not.toContain("no-engine");
});

it("fits colony-shaped satellite bays only on large mobile hulls and counts each separately", () => {
  for (const body of BODY_TABLE) {
    if (!body) {
      continue;
    }
    const catalogue = placeableItems(body.id);
    const bay = catalogue.find((item) => item.tech === "SCSATBAY");
    if (body.typeNo < 4 || body.typeNo >= 9) {
      expect(bay).toBeUndefined();
      continue;
    }
    const colony = catalogue.find((item) => item.tech === "SCCOLONY")!;
    expect(bay?.cellsWH).toEqual(colony.cellsWH);
    const generator = catalogue.find((item) => item.powerCons >= -2 * bay!.powerCons)!;
    const items = [bay!, bay!, generator].map((item, x) => ({ tech: item.tech, forClass: item.forClass, x, y: 0 }));
    expect(designStats(body.id, [items])).toMatchObject({ satelliteBays: 2, colonyModules: 0, hangarLimit: 0 });
  }
});
