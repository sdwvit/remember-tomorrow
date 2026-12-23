import { describe, expect, it } from "vitest";
import { decodeGraph, encodeGraph } from "../../../../src/game/engine/snapshot/graph";

class Box {
  n = 1;
}

describe("graph codec", () => {
  it("keeps shared and cyclic references", () => {
    const a: { name: string; peer?: unknown; list: unknown[] } = { name: "a", list: [] };
    const b = { name: "b", peer: a };
    a.peer = b;
    a.list.push(b, b, a);
    const back = decodeGraph(JSON.parse(JSON.stringify(encodeGraph({ a, b })))) as { a: typeof a; b: typeof b };
    expect(back.a.peer).toBe(back.b);
    expect(back.b.peer).toBe(back.a);
    expect(back.a.list).toEqual([back.b, back.b, back.a]);
    expect(back.a.list[0]).toBe(back.b);
  });

  it("round-trips Map, Set, typed arrays, special numbers, undefined and registered classes", () => {
    const x = {
      m: new Map<unknown, unknown>([[1, "one"], ["k", { deep: true }]]),
      s: new Set([3, 1, 2]),
      f: new Float32Array([0.1, 2.5]),
      nums: [NaN, -0, Infinity, -Infinity, 1.5],
      un: undefined,
      box: Object.assign(new Box(), { n: 7 }),
    };
    const back = decodeGraph(JSON.parse(JSON.stringify(encodeGraph({ x }, { classes: { Box } }))), {
      classes: { Box },
    }).x as typeof x;
    expect(back.m).toEqual(x.m);
    expect([...back.s]).toEqual([3, 1, 2]);
    expect(back.f).toEqual(x.f);
    expect(Object.is(back.nums[1], -0)).toBe(true);
    expect(back.nums[0]).toBeNaN();
    expect("un" in back).toBe(true);
    expect(back.box).toBeInstanceOf(Box);
    expect(back.box.n).toBe(7);
  });

  it("names the path of a function or an unregistered class", () => {
    expect(() => encodeGraph({ a: { deep: [{ f: () => 1 }] } })).toThrow("a.deep[0].f");
    expect(() => encodeGraph({ a: { b: new Box() } })).toThrow("Box at a.b");
  });

  it("stores external objects by key", () => {
    const node = { shared: true };
    const enc = encodeGraph({ t: { node } }, { external: (o) => (o === node ? "n1" : undefined) });
    const back = decodeGraph(enc, { resolve: (k) => (k === "n1" ? node : {}) }).t as { node: unknown };
    expect(back.node).toBe(node);
  });
});
