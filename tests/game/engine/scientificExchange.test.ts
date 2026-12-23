import { describe, expect, it } from "vitest";
import type { RaceRow } from "../../../src/game/engine/ai/model";
import { agreementsOf, exchangeGain, partnerBonus, setScientific } from "../../../src/game/engine/scientificExchange";

const rows = (n: number) => Array.from({ length: n }, () => ({ scientific: new Set<number>() }) as unknown as RaceRow);

describe("setScientific", () => {
  it("marks both sides and stamps the signing date", () => {
    const r = rows(3);
    setScientific(r, 0, 1, true, 7);
    expect(r[0].scientific.has(1) && r[1].scientific.has(0)).toBe(true);
    expect(r[0].scientificSigned?.get(1)).toBe(7);
    expect(r[1].scientificSigned?.get(0)).toBe(7);
  });
  it("keeps the first date of a standing agreement", () => {
    const r = rows(2);
    setScientific(r, 0, 1, true, 7);
    setScientific(r, 1, 0, true, 20);
    expect(r[0].scientificSigned?.get(1)).toBe(7);
  });
  it("clears the date when the agreement ends", () => {
    const r = rows(2);
    setScientific(r, 0, 1, true, 7);
    setScientific(r, 0, 1, false, 9);
    expect(r[0].scientific.size + r[1].scientific.size).toBe(0);
    expect(r[0].scientificSigned?.size).toBe(0);
    expect(r[1].scientificSigned?.size).toBe(0);
  });
});

describe("exchangeGain", () => {
  it("each side gains a tenth of the smaller race", () => {
    expect(exchangeGain([100, 400], [{ a: 0, b: 1, signed: 0 }])).toEqual([10, 10]);
  });
  it("sends at least one scientist", () => {
    expect(exchangeGain([3, 50], [{ a: 0, b: 1, signed: 0 }])).toEqual([1, 1]);
  });
  it("adds up per agreement: +80% with 8 agreements", () => {
    const sci = Array(9).fill(100);
    const ag = [];
    for (let b = 1; b < 9; b++) {
      ag.push({ a: 0, b, signed: b });
    }
    expect(exchangeGain(sci, ag)[0]).toBe(80);
  });
  it("never sends more than the race has; the oldest agreement is served first", () => {
    const g = exchangeGain(
      [1, 10, 10],
      [
        { a: 0, b: 2, signed: 9 },
        { a: 0, b: 1, signed: 3 },
      ],
    );
    expect(g).toEqual([1, 1, 0]);
  });
});

describe("partnerBonus", () => {
  it("vanilla: a quarter of the biggest partner that lists the race", () => {
    const r = rows(3);
    setScientific(r, 0, 1, true, 1);
    setScientific(r, 0, 2, true, 2);
    expect(partnerBonus(r, [10, 40, 80], 0, false)).toBe(20);
    expect(partnerBonus(r, [10, 40, 80], 1, false)).toBe(2);
  });
  it("exchange: the gain of the race", () => {
    const r = rows(2);
    setScientific(r, 0, 1, true, 1);
    expect(partnerBonus(r, [100, 200], 0, true)).toBe(10);
    expect(agreementsOf(r)).toHaveLength(1);
  });
  it("no agreement, no bonus", () => {
    expect(partnerBonus(rows(2), [100, 200], 0, true)).toBe(0);
    expect(partnerBonus(rows(2), [100, 200], 0, false)).toBe(0);
  });
});
