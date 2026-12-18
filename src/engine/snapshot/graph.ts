// A JSON codec for object graphs with shared and cyclic references (RT-199): the galaxy, the economy planets and the script world are such graphs
// (Star <-> Fleet <-> ShipGroup, EconPlanet.star, ...), so a save has to keep identity, not copy values. Plain objects, arrays, Map, Set, typed arrays
// and registered classes round-trip; a function or an unregistered class instance throws with its path, so state that is not data shows up at once.

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type EncodedGraph = { objs: Json[]; roots: Record<string, Json> };

type ClassEntry = { name: string; proto: object };
const TYPED = { Float32Array, Float64Array, Int32Array, Uint32Array, Int16Array, Uint16Array, Int8Array, Uint8Array } as const;
type TypedName = keyof typeof TYPED;

export type GraphOpts = {
  /** Classes whose instances are data plus methods: restored with `new C()` (a no-argument constructor) and their own data fields; function-valued own fields (bound arrows) belong to the constructor and are not stored. */
  classes?: Record<string, new (...a: never[]) => object>;
  /** Objects kept out of the graph and stored under a key (a parsed script node, a shared table); `resolve` gives them back on decode. */
  external?: (o: object) => string | undefined;
  resolve?: (key: string) => object;
};

const isTyped = (o: object): TypedName | undefined => {
  for (const n of Object.keys(TYPED) as TypedName[]) {
    if (o instanceof TYPED[n]) {
      return n;
    }
  }
  return undefined;
};

const specialName = (v: number): string => {
  if (Number.isNaN(v)) {
    return "NaN";
  }
  if (Object.is(v, -0)) {
    return "-0";
  }
  return v > 0 ? "Inf" : "-Inf";
};

// A path is a linked list built per field and joined only for an error message: building the strings for every field of a big world dominated the encode.
type Path = { up: Path | null; seg: string };
const pathText = (p: Path | null): string => (p ? pathText(p.up) + p.seg : "");
const sub = (up: Path | null, seg: string): Path => ({ up, seg });

export function encodeGraph(roots: Record<string, unknown>, opts: GraphOpts = {}): EncodedGraph {
  const classes: ClassEntry[] = Object.entries(opts.classes ?? {}).map(([name, c]) => ({ name, proto: c.prototype }));
  const ids = new Map<object, number>();
  const objs: Json[] = [];
  const queue: { o: object; id: number; path: Path | null }[] = [];

  const val = (v: unknown, path: Path | null): Json => {
    switch (typeof v) {
      case "undefined":
        return { u: 1 };
      case "boolean":
      case "string":
        return v;
      case "number":
        if (Number.isFinite(v) && !Object.is(v, -0)) {
          return v;
        }
        return { n: specialName(v) };
      case "bigint":
        return { b: v.toString() };
      case "function":
        throw new Error(`snapshot: a function at ${pathText(path)}`);
      case "symbol":
        throw new Error(`snapshot: a symbol at ${pathText(path)}`);
    }
    if (v === null) {
      return null;
    }
    const o = v as object;
    let id = ids.get(o);
    if (id === undefined) {
      id = objs.length;
      ids.set(o, id);
      objs.push(null);
      queue.push({ o, id, path });
    }
    return { r: id };
  };

  const fields = (o: object, path: Path | null, skipFns = false): Record<string, Json> => {
    const f: Record<string, Json> = {};
    for (const k of Object.keys(o)) {
      const v = (o as Record<string, unknown>)[k];
      if (skipFns && typeof v === "function") {
        continue;
      }
      f[k] = val(v, sub(path, `.${k}`));
    }
    return f;
  };

  const fill = (o: object, path: Path | null): Json => {
    const ext = opts.external?.(o);
    if (ext !== undefined) {
      return { x: ext };
    }
    if (Array.isArray(o)) {
      return { a: o.map((x, i) => val(x, sub(path, `[${i}]`))) };
    }
    if (o instanceof Map) {
      return { m: [...o].map(([k, x], i) => [val(k, sub(path, `<key ${i}>`)), val(x, sub(path, `<${String(k)}>`))]) };
    }
    if (o instanceof Set) {
      return { s: [...o].map((x, i) => val(x, sub(path, `{${i}}`))) };
    }
    const t = isTyped(o);
    if (t) {
      return { t, v: Array.from(o as unknown as ArrayLike<number>) };
    }
    const proto = Object.getPrototypeOf(o);
    if (proto === Object.prototype || proto === null) {
      return { o: fields(o, path) };
    }
    const cls = classes.find((c) => c.proto === proto);
    if (!cls) {
      throw new Error(`snapshot: an instance of ${proto.constructor?.name ?? "?"} at ${pathText(path)} (register the class)`);
    }
    return { c: cls.name, o: fields(o, path, true) };
  };

  const out: Record<string, Json> = {};
  for (const [name, root] of Object.entries(roots)) {
    out[name] = val(root, sub(null, name));
  }
  for (let i = 0; i < queue.length; i++) {
    const { o, id, path } = queue[i];
    objs[id] = fill(o, path);
  }
  return { objs, roots: out };
}

export function decodeGraph(g: EncodedGraph, opts: GraphOpts = {}): Record<string, unknown> {
  const classes = opts.classes ?? {};
  const made: object[] = g.objs.map((e) => {
    const d = e as Record<string, Json>;
    if ("x" in d) {
      if (!opts.resolve) {
        throw new Error("snapshot: an external reference and no resolver");
      }
      return opts.resolve(d.x as string);
    }
    if ("a" in d) {
      return [];
    }
    if ("m" in d) {
      return new Map();
    }
    if ("s" in d) {
      return new Set();
    }
    if ("t" in d) {
      return new TYPED[d.t as TypedName]((d.v as number[]).length);
    }
    if ("c" in d) {
      const c = classes[d.c as string];
      if (!c) {
        throw new Error(`snapshot: unknown class ${String(d.c)}`);
      }
      return new (c as new () => object)();
    }
    // a copy of the encoded field record, whose values the second pass replaces: the object gets all its fields at once (one map, in-object
    // storage, as the parsed record has), where adding them one by one to {} left every restored star, fleet and design slower to read
    return { ...(d.o as object) };
  });
  const val = (j: Json): unknown => {
    if (j === null || typeof j !== "object") {
      return j;
    }
    const d = j as Record<string, Json>;
    if ("r" in d) {
      return made[d.r as number];
    }
    if ("u" in d) {
      return undefined;
    }
    if ("n" in d) {
      return { NaN, "-0": -0, Inf: Infinity, "-Inf": -Infinity }[d.n as string] ?? Number(d.n);
    }
    if ("b" in d) {
      return BigInt(d.b as string);
    }
    throw new Error("snapshot: bad value");
  };
  g.objs.forEach((e, i) => {
    const d = e as Record<string, Json>;
    const o = made[i];
    if ("x" in d) {
      return;
    }
    if ("a" in d) {
      (o as unknown[]).push(...(d.a as Json[]).map(val));
    } else if ("m" in d) {
      for (const [k, v] of d.m as [Json, Json][]) {
        (o as Map<unknown, unknown>).set(val(k), val(v));
      }
    } else if ("s" in d) {
      for (const v of d.s as Json[]) {
        (o as Set<unknown>).add(val(v));
      }
    } else if ("t" in d) {
      (d.v as number[]).forEach((x, k) => ((o as unknown as number[])[k] = x));
    } else {
      for (const [k, v] of Object.entries(d.o as Record<string, Json>)) {
        (o as Record<string, unknown>)[k] = val(v);
      }
    }
  });
  const roots: Record<string, unknown> = {};
  for (const [name, j] of Object.entries(g.roots)) {
    roots[name] = val(j);
  }
  return roots;
}
