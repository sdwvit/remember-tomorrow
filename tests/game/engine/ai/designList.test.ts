import { describe, expect, it } from "vitest";
import { EQUIP_ARMOUR, EQUIP_ENGINE, type EquipItem } from "../../../../src/game/engine/ai/equip";
import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";
import {
  insertItem,
  makeNode,
  mergeInto,
  removeItem,
  removeUnflagged,
  type DesignEnv,
  type DesignList,
} from "../../../../src/game/engine/ai/designList";

const body = BODY_TABLE.find((b) => !!b)!;
const item = (name: string, o: Partial<EquipItem>): EquipItem =>
  ({
    name,
    class: 6,
    cellsType: 1,
    cellsWH: [2, 2],
    powerCons: 10,
    ...o,
  }) as unknown as EquipItem;
const env: DesignEnv = {
  mode: 1,
  fit: () => 0.5,
  available: () => true,
  items: [],
};
const names = (l: DesignList): string[] => {
  const out: string[] = [];
  for (let n = l.head; n; n = n.next) {
    out.push(n.item.name);
  }
  return out;
};

describe("design list primitives (00405550..00405710)", () => {
  it("makeNode: kind 2 for engines, 0 for armour, fit only for kind 1, cost = -power", () => {
    expect(makeNode(env, item("e", { class: EQUIP_ENGINE, cellsType: 1 }), body)).toMatchObject({
      kind: 2,
      fit: 1,
      cost: -10,
      size: 4,
    });
    expect(makeNode(env, item("a", { class: EQUIP_ARMOUR }), body)).toMatchObject({ kind: 0, fit: 1 });
    expect(makeNode(env, item("s", {}), body)).toMatchObject({
      kind: 1,
      fit: 0.5,
    });
  });
  it("kind 1 nodes keep descending size order, others go to the front", () => {
    const l: DesignList = { head: null };
    insertItem(env, l, item("small", { cellsWH: [1, 1] }), body);
    insertItem(env, l, item("big", { cellsWH: [3, 3] }), body);
    insertItem(env, l, item("mid", { cellsWH: [2, 2] }), body);
    expect(names(l)).toEqual(["big", "mid", "small"]);
    insertItem(env, l, item("eng", { class: EQUIP_ENGINE }), body);
    expect(names(l)[0]).toBe("eng");
  });
  it("removeItem returns the cost of the first match, 0 when absent", () => {
    const l: DesignList = { head: null };
    const a = item("a", {});
    insertItem(env, l, a, body);
    expect(removeItem(l, a)).toBe(-10);
    expect(l.head).toBeNull();
    expect(removeItem(l, a)).toBe(0);
  });
  it("removeUnflagged keeps flagged nodes only", () => {
    const l: DesignList = { head: null };
    for (const n of ["a", "b", "c"]) {
      insertItem(env, l, item(n, { cellsWH: [1, 1] }), body);
    }
    l.head!.next!.flag = 1;
    removeUnflagged(l);
    expect(names(l)).toEqual(["b"]);
  });
  it("mergeInto inserts all of src and empties it", () => {
    const d: DesignList = { head: null },
      s: DesignList = { head: null };
    insertItem(env, s, item("x", {}), body);
    insertItem(env, s, item("y", { cellsWH: [3, 3] }), body);
    mergeInto(env, d, s, body);
    expect(names(d)).toEqual(["y", "x"]);
    expect(s.head).toBeNull();
  });
});
