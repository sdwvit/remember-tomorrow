// Formation layouts of the battle panel, ported from 004773f0 (called by 00477ee0 with the panel id 0x1b..0x23).
// Native: every selected ship gets a slot (+0x68 = rank offset, +0x64 = lateral offset) relative to the group; spacing = twice the mean ship radius (the +0x14 field).
// Here a slot is { x: -rank offset, y: lateral } with the group facing +x, so rank 0 is the front. The sign of the native rank axis was not checked (APPROXIMATION of direction only).
// Panel id -> shape: 0x1b Front, 0x1c Scatter (random scatter of the group, done by the session), 0x1d Phalanx, 0x1e Hammer, 0x1f Wedge, 0x21 Reinforced phalanx, 0x22 Triple hammer.
import type { BattleFormation, Vec2 } from "./types";

/** Next lateral offset of the alternating widening sequence: ... 0, +h, -s, +1.5 s ... (native "if (v < 1) v = h - v else v = -(v + h)", h = half spacing; the 0 start goes positive). */
const widen = (v: number, half: number, zeroGoesPositive: boolean): number =>
  (zeroGoesPositive ? v < 1 : v < 0) ? half - v : -(v + half);

/** Rank count k such that 3 + 5 + 7 ... ranks fit n ships (the native loop at the start of cases 3, 4 and 7). */
const rankCount = (n: number): number => {
  let k = 0;
  let previous = 0;
  let left = n;
  if (3 < n) {
    do {
      k++;
      left += -3 - previous;
      previous = k * 2;
    } while (previous + 3 < left);
  }
  return k;
};

/** Front (case 0): one rank, ships alternate left and right with growing offsets s, -1.5 s, 2 s, ... */
const front = (n: number, s: number): Vec2[] => {
  const out: Vec2[] = [];
  let lateral = s;
  for (let i = 0; i < n; i++) {
    out.push({ x: 0, y: lateral });
    lateral = lateral < 1 ? s / 2 - lateral : -(lateral + s / 2);
  }
  return out;
};

/** Phalanx (case 2): ranks of floor(n/4) + 2 ships, each rank centred by the widening sequence starting at 0, ranks one spacing apart. */
const phalanx = (n: number, s: number): Vec2[] => {
  const perRank = Math.trunc(n / 4) + 1;
  const half = s / 2;
  const out: Vec2[] = [];
  let rank = 0;
  let inRank = 0;
  let lateral = 0;
  let next = 0;
  for (let i = 0; i < n; i++) {
    out.push({ x: -rank * s, y: lateral });
    next = widen(next, half, false);
    if (inRank < perRank) {
      inRank++;
      lateral = next;
    } else {
      rank++;
      next = 0;
      lateral = 0;
      inRank = 0;
    }
  }
  return out;
};

/** Ranks that start at `first` ships and change by `step` each rank (Hammer: 3, 5, 7 ... growing; Wedge: widest first, narrowing). */
const ranksOf = (n: number, s: number, first: number, step: number): Vec2[] => {
  const half = s / 2;
  const out: Vec2[] = [];
  let width = first;
  let rank = 0;
  let lateral = 0;
  let next = 0;
  let left = first;
  for (let i = 0; i < n; i++) {
    out.push({ x: -rank * s, y: lateral });
    next = widen(next, half, true);
    if (left < 1) {
      rank++;
      next = 0;
      lateral = 0;
      width += step;
      left = width;
    } else {
      left--;
      lateral = next;
    }
  }
  return out;
};

const hammer = (n: number, s: number): Vec2[] => ranksOf(n, s, 3, 2);
const wedge = (n: number, s: number): Vec2[] =>
  ranksOf(n, s, rankCount(n) * 2 + 3, -2);

/** Reinforced phalanx (case 6): the first two thirds in ranks of floor(n/6) + 1 ships, the last third as flank guards far to one side in ranks of floor(n/12) + 1. */
const reinforcedPhalanx = (n: number, s: number): Vec2[] => {
  const half = s / 2;
  const out: Vec2[] = [];
  let depth = 0;
  let lateral = 0;
  for (let i = 0; i < n; i++) {
    out.push({ x: -depth * s, y: lateral });
    let next = lateral < 1 ? half - lateral : -(lateral + half);
    if (i < Math.trunc((n * 2) / 3)) {
      if (i % (Math.trunc(n / 6) + 1) === 0) {
        next = 0;
        depth++;
      }
    } else if (i % (Math.trunc(n / 12) + 1) === 0) {
      next = Math.trunc(n / 16) * s;
      depth++;
    }
    lateral = next;
  }
  return out;
};

/** Triple hammer (case 7): three hammers of floor(n/3) + 1 ships, side by side; the lateral recurrence is the native one on absolute offsets (it widens by whole spacings, not halves). */
const tripleHammer = (n: number, s: number): Vec2[] => {
  const each = Math.trunc(n / 3);
  const ranks = rankCount(each);
  const bases = [
    0,
    (Math.trunc(ranks / 2) + 3) * s,
    -(Math.trunc(ranks / 2) + 3) * s,
  ];
  const out: Vec2[] = [];
  bases.forEach((base, h) => {
    let depth = h === 0 ? 0 : ranks * s;
    let lateral = base;
    let left = 3;
    let width = 3;
    for (let i = 0; i <= each && out.length < n; i++) {
      out.push({ x: -depth, y: lateral });
      lateral = lateral < 1 ? s - lateral : -(lateral + s);
      left--;
      if (left < 1) {
        depth += s;
        width += 2;
        left = width;
        lateral = base;
      }
    }
  });
  return out.slice(0, n);
};

/** Scatter (0x1c): the native sends every ship to a random spot near its place (00454220); the session scatters with its own random source, so the layout itself is the centre. */
const scatter = (n: number): Vec2[] =>
  Array.from({ length: n }, () => ({ x: 0, y: 0 }));

/** The slots of `n` ships in the formation; `spacing` is twice the mean ship radius. */
export const formationOffsets = (
  formation: BattleFormation,
  n: number,
  spacing: number,
): Vec2[] => {
  switch (formation) {
    case "front":
      return front(n, spacing);
    case "scatter":
      return scatter(n);
    case "phalanx":
      return phalanx(n, spacing);
    case "hammer":
      return hammer(n, spacing);
    case "wedge":
      return wedge(n, spacing);
    case "reinforcedPhalanx":
      return reinforcedPhalanx(n, spacing);
    case "tripleHammer":
      return tripleHammer(n, spacing);
  }
};
