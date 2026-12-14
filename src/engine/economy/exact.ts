// Exact arithmetic for places where the exe's x87 extended precision (64-bit mantissa) gives a different answer than JS doubles.
// Example: 60 / 1.2 is 50 in double but 50.0000000000000018 on the x87 (1.2 is a double slightly above 1.2), so
// trunc(58 - 60 / 1.2) is 7 natively and 8 with doubles. These helpers do the operation exactly with BigInt rationals
// (the x87 result equals the exact one unless the exact value is within 2^-64 relative of an integer or tie).
const toRat = (x: number): [bigint, bigint] => {
  if (Number.isInteger(x)) {
    return [BigInt(x), 1n];
  }
  let den = 1n,
    v = x;
  while (!Number.isInteger(v)) {
    v *= 2;
    den *= 2n;
  }
  return [BigInt(v), den];
};

// trunc(a - b / c) as an int (the native _ftol of the x87 result); NaN / out of range follow ftol (0x80000000)
export function truncSubDiv(a: number, b: number, c: number): number {
  const [bn, bd] = toRat(b),
    [cn, cd] = toRat(c);
  const num = BigInt(a) * bd * cn - bn * cd;
  const den = bd * cn;
  const q = den < 0n ? -num / -den : num / den; // BigInt division truncates toward zero
  const n = Number(q);
  return n > -2147483649 && n < 2147483648 ? n | 0 : -2147483648;
}

// a * c <= y exactly (a int, c and y doubles)
export function mulLE(a: number, c: number, y: number): boolean {
  const [cn, cd] = toRat(c),
    [yn, yd] = toRat(y);
  return BigInt(a) * cn * yd <= yn * cd;
}
