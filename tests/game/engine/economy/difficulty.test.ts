import { describe, expect, it } from "vitest";
import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import { payItemSublist } from "../../../../src/game/engine/economy/tickQueue";
import { tickStockPay } from "../../../../src/game/engine/economy/tickBalance";

const LOCAL = 0,
  AI = 1;
const planetWithStock = (empire: number, stock: number) =>
  new EconPlanet({ empire, floats: { 0x34: stock } });
const item = (amt: number) => ({
  type: 0x6f,
  costs: null,
  w8: 0,
  mark: 0,
  sub: [{ kind: 0, amt }],
});

describe("AI skill in the economy tick (DAT_004dd17f)", () => {
  it("payItemSublist: from skill 2 up an AI planet gets the missing stock for free (kinds 0-5)", () => {
    for (const [skill, paid] of [
      [0, false],
      [1, false],
      [2, true],
      [3, true],
    ] as const) {
      const p = planetWithStock(AI, 3),
        it1 = item(10);
      payItemSublist(p, it1, skill > 1, LOCAL);
      expect(it1.sub!.length === 0, `skill ${skill}`).toBe(paid);
      expect(
        p.getF(0x34),
        `skill ${skill}: the stock is used up either way`,
      ).toBe(0);
    }
  });
  it("payItemSublist: the local empire always pays from its own stock", () => {
    const p = planetWithStock(LOCAL, 3),
      it1 = item(10);
    payItemSublist(p, it1, true, LOCAL);
    expect(it1.sub![0].amt).toBe(7);
  });
  it("tickStockPay: the AI pays its stock only when (production + 1) * multiplier < need (3 at skill 1, 5 at skill 2, else 2)", () => {
    for (const [skill, pays] of [
      [0, true],
      [1, false],
      [2, false],
      [3, true],
    ] as const) {
      const rows = new Float64Array(90);
      rows[AI * 9] = 10;
      const prodB = new Float64Array(90);
      prodB[AI * 9] = 1;
      const counts = Array<number>(9).fill(0);
      counts[AI] = 1;
      const p = planetWithStock(AI, 5);
      p.setI(0xc, AI);
      tickStockPay(rows, prodB, [p], counts, LOCAL, skill);
      expect(p.getF(0x34), `skill ${skill}`).toBe(pays ? 0 : 5);
    }
  });
});
