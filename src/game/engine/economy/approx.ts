// Test helper: the economy now runs on plain JS numbers, the native oracles hold float32 values. Equal means: within a small relative tolerance.
export const REL = 1e-6;
export const near = (a: number, b: number, rel = REL): boolean =>
  a === b || Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
/** Deep comparison of numbers / arrays / plain objects with `near` for numbers; returns the first difference path or null. */
export const diff = (a: unknown, b: unknown, path = "", rel = REL): string | null => {
  if (typeof a === "number" && typeof b === "number") {
    return near(a, b, rel) ? null : `${path}: ${a} vs ${b}`;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return `${path}.length: ${a.length} vs ${b.length}`;
    }
    for (let i = 0; i < a.length; i++) {
      const d = diff(a[i], b[i], `${path}[${i}]`, rel);
      if (d) {
        return d;
      }
    }
    return null;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a),
      kb = Object.keys(b);
    if (ka.join() !== kb.join()) {
      return `${path} keys: ${ka} vs ${kb}`;
    }
    for (const k of ka) {
      const d = diff((a as never)[k], (b as never)[k], `${path}.${k}`, rel);
      if (d) {
        return d;
      }
    }
    return null;
  }
  return a === b ? null : `${path}: ${String(a)} vs ${String(b)}`;
};
