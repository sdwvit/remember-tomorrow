import { describe, expect, it, vi } from "vitest";
import type { BattleShip, BattleView } from "../../../src/game/engine/battle/types";
import { tr, ukOf } from "../../../src/i18n/i18n";
import { stubBattle } from "../../helpers/stubBattle";
import { cardTooltip, commandCard, pinCenter, RETREAT_CONFIRM_MSG, type CardPage } from "../../../src/screens/battle/commandCard";

const t = (text: string) => tr("uk", text);

const makeCard = (view: BattleView, page: CardPage = "main", retreatAsk = false) => {
  const send = vi.fn();
  const card = commandCard({
    view,
    send,
    armed: null,
    setArmed: vi.fn(),
    page,
    setPage: vi.fn(),
    pinned: false,
    togglePin: vi.fn(),
    healthBars: true,
    toggleHealthBars: vi.fn(),
    creating: false,
    setCreating: vi.fn(),
    speed: 1,
    setSpeed: vi.fn(),
    retreatAsk,
    setRetreatAsk: vi.fn(),
  });
  return { card, send };
};

const withFighter = (fighter: Partial<BattleShip> = {}, selected = [1]): BattleView => {
  const view = stubBattle().view();
  return {
    ...view,
    selected,
    ships: [
      { ...view.ships[0], hullClass: "carrier" },
      ...view.ships.slice(1),
      { ...view.ships[0], id: 5, typeNo: 1, hullClass: "fighter", carrierId: 1, ...fighter },
    ],
  };
};

describe("battle command card", () => {
  it("requires both deployed small and large ships to escort", () => {
    expect(makeCard(withFighter({}, [5])).card.E?.disabled).toBe(true);
    expect(makeCard(withFighter({}, [1])).card.E?.disabled).toBe(true);
    expect(makeCard(withFighter({ docked: true }, [1, 5])).card.E?.disabled).toBe(true);
    expect(makeCard(withFighter({ typeNo: 3 }, [1, 5])).card.E?.disabled).toBe(false);
  });

  it("lets active escorts stand down with or without their leader selected", () => {
    for (const selection of [[1, 5], [5]]) {
      const { card, send } = makeCard(withFighter({ order: "escort" }, selection));
      expect(card.E).toMatchObject({ selected: true, disabled: false });
      card.E?.run(false);
      expect(send).toHaveBeenCalledWith({ type: "cancelEscort", ships: [5] });
    }
  });

  it("enables V for one or more ships on the field", () => {
    expect(makeCard(withFighter({}, [])).card.V?.disabled).toBe(true);
    expect(makeCard(withFighter({}, [1, 5])).card.V?.disabled).toBe(false);
    expect(makeCard(withFighter({ docked: true }, [5])).card.V?.disabled).toBe(true);
    expect(makeCard(withFighter()).card.V?.disabled).toBe(false);
  });

  it("tracks the moving center until the selection changes or no ships remain", () => {
    const view = withFighter({ pos: { x: 300, y: 400 } }, [1, 5]);
    const pinned = new Set(view.selected);
    expect(pinCenter(view, pinned)).toEqual({ cx: 200, cy: 300 });
    view.ships[0].pos.x += 100;
    expect(pinCenter(view, pinned)).toEqual({ cx: 250, cy: 300 });
    const remaining = { ...view, selected: [5] };
    expect(pinCenter(remaining, pinned)).toBeNull();
    view.ships[0].action = "destroyed";
    expect(pinCenter(remaining, pinned)).toEqual({ cx: 300, cy: 400 });
    view.ships[view.ships.length - 1].retreated = true;
    expect(pinCenter(remaining, pinned)).toBeNull();
  });

  it("allows S before a move and shows its state after other orders", () => {
    expect(makeCard(withFighter({}, [])).card.S?.disabled).toBe(true);
    expect(makeCard(withFighter({ order: "hold", continueStraight: true }, [5])).card.S?.selected).toBe(true);
    const { card, send } = makeCard(withFighter({ order: "move" }, [1, 5]));
    expect(card.S?.disabled).toBe(false);
    card.S?.run(false);
    expect(send).toHaveBeenCalledWith({ type: "continueStraight", ships: [1, 5] });
  });

  it.each<[BattleView, string]>([
    [stubBattle().view(), "Виберіть свої винищувачі, щоб повернути їх до ангарів"],
    [{ ...stubBattle().view(), selected: [1] }, "Серед вибраних кораблів немає винищувачів"],
    [withFighter({ docked: true }), "Вибрані винищувачі вже в ангарах"],
    [withFighter({ carrierId: 99 }, [5]), "Вибраним винищувачам нікуди повертатися: їхні авіаносці втрачені"],
  ])("translates each reason the return to hangars command is disabled", (view, expected) => {
    const { card } = makeCard(view);
    expect(card.R?.disabled).toBe(true);
    expect(cardTooltip(card.R, t)).toBe(expected);
  });

  it("allows launching and recovering fighters through the selected carrier or fighter", () => {
    const launched = makeCard(withFighter());
    expect(launched.card.R?.disabled).toBe(false);
    expect(launched.card.T?.disabled).toBe(true);
    expect(cardTooltip(launched.card.R, t)).toBe("В ангари");
    expect(cardTooltip(launched.card.T, t)).toBe("В ангарах вибраних кораблів немає винищувачів");
    launched.card.R?.run(false);
    expect(launched.send).toHaveBeenCalledWith({ type: "toHangars", ships: [1] });

    const docked = makeCard(withFighter({ docked: true }, [5]));
    expect(docked.card.R?.disabled).toBe(true);
    expect(docked.card.T?.disabled).toBe(false);
    expect(cardTooltip(docked.card.T, t)).toBe("Запустити винищувачі");
    docked.card.T?.run(false);
    expect(docked.send).toHaveBeenCalledWith({ type: "launchFighters", ships: [5] });
  });

  it("localizes both the current and next modes in toggle tooltips", () => {
    const view = withFighter({ autonomy: "on-command", missiles: "allow-one" }, [5]);
    const { card, send } = makeCard(view);
    expect(card.A?.label).toBe("Act independently");
    card.A?.run(false);
    expect(send).toHaveBeenCalledWith({ type: "autonomy", ships: [5], mode: "independent" });
    expect(cardTooltip(card.A, t)).toBe("Діяти за наказом. Натисніть, щоб перемкнути на: Діяти самостійно");
    expect(cardTooltip(card.D, t)).toBe("Дозволено одну ракету. Натисніть, щоб перемкнути на: Ракети заборонено");
    expect(cardTooltip(card.D, (text) => tr("en", text))).toBe(
      "One missile allowed. Press to switch to: Missiles forbidden",
    );
  });

  it("has translations for the command labels, descriptions, disabled hints and retreat confirmation", () => {
    const empty = stubBattle().view();
    const selected = { ...empty, selected: [1] };
    for (const { card } of [
      makeCard(empty),
      makeCard(selected, "main", true),
      makeCard(selected, "group"),
      makeCard({ ...selected, canRetreat: false }),
    ]) {
      for (const cell of Object.values(card)) {
        if (cell && cell.label && !/^x?\d+$/.test(cell.label)) {
          expect(ukOf(cell.label), cell.label).toBeDefined();
        }
        if (cell?.hint) {
          expect(ukOf(cell.hint), cell.hint).toBeDefined();
        }
        if (typeof cell?.about === "string") {
          expect(ukOf(cell.about), cell.about).toBeDefined();
        }
      }
    }
    expect(ukOf(RETREAT_CONFIRM_MSG)).toBeDefined();
  });
});
