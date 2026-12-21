import { useEffect, useRef, useState } from "react";
import { Text } from "../../../ui/Text";
import { useT } from "../../../lib/i18n";
import type { BattleCommand, BattleView, ShipId } from "../../../engine/battle/types";
import { frameFor, ownSelected } from "../battleField";
import { CARD_ROWS, type Card } from "../commandCard";
import { nativeWidthOf, spriteOf } from "../../../lib/hullSprites";
import type { BattleShip } from "../../../engine/battle/types";
import "./BattlePanel.css";

const ROW_SHIFT = [0, 0.5, 0.75, 1.25]; // each row's indent in cells, as on a keyboard

// The command panel Escape opens on the right (native battle HUD, 0046b3b0): the command card (commandCard.ts, a keyboard grid of the orders,
// speeds and groups; BattleScreen runs it on the keys too), then the fleet cards. Key help is data in battleKeys.ts.
// The card picture: the ship's own isometric sprite (finest zoom column), nose to the right-down like the native card; drawn once the sheet has loaded.
/** width: the frame's drawn width in canvas pixels (the battle report draws every hull at its field size); absent = the frame fits the canvas. */
export const Thumb = ({
  ship,
  className = "battlepanel__thumb",
  width,
  canvasW = 96,
  canvasH = 72,
}: {
  ship: BattleShip;
  className?: string;
  width?: number;
  canvasW?: number;
  canvasH?: number;
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let id = 0,
      tries = 0;
    const draw = () => {
      const c = ref.current,
        g = c?.getContext("2d"),
        // the sheet nearest the drawn size: native units per canvas pixel, the field's finest frames being 0.5 (hullSprites setFor)
        sp = spriteOf(ship, width ? nativeWidthOf(ship) / width : 0.5);
      if (!c || !g) {
        return;
      }
      if (!sp) {
        if (tries++ < 40) {
          id = window.setTimeout(draw, 250);
        }
        return;
      }
      const f = frameFor(Math.PI / 4, sp.frames),
        // with a width: a whole number of canvas pixels per frame pixel, unsmoothed (crisp, as the field at a whole S), the nearest to the width
        // asked for (the sheet is the nearest zoom, so the drawn size is close to it)
        k = width ? Math.max(1, Math.round(width / sp.w)) : Math.min(c.width / sp.w, c.height / sp.h);
      g.clearRect(0, 0, c.width, c.height);
      g.imageSmoothingEnabled = !width;
      g.drawImage(
        sp.img,
        (f % sp.cols) * sp.w,
        Math.floor(f / sp.cols) * sp.h,
        sp.w,
        sp.h,
        (c.width - sp.w * k) / 2,
        (c.height - sp.h * k) / 2,
        sp.w * k,
        sp.h * k,
      );
    };
    draw();
    return () => clearTimeout(id);
  }, [ship.bodyId, ship.race, ship.hullClass, width, canvasW, canvasH]);
  return <canvas ref={ref} width={canvasW} height={canvasH} className={className} />;
};

export const BattlePanel = ({ view, send, card }: { view: BattleView; send: (c: BattleCommand) => void; card: Card }) => {
  const t = useT();
  const [fighter, setFighter] = useState<ShipId | null>(null); // deployment: the fighter waiting for a carrier card
  const sel = ownSelected(view); // the cards of the selected ships are lit
  const mine = view.ships.filter((s) => s.side === "player" && s.action !== "destroyed");
  const cardClick = (id: ShipId, cls: string) => {
    if (view.deployment && fighter !== null && cls === "carrier") {
      send({ type: "assignHangar", fighter, carrier: id });
      setFighter(null);
      return;
    }
    if (view.deployment && cls === "fighter") {
      setFighter(id);
      return;
    }
    send({ type: "select", ships: [id] });
  };
  return (
    <div className="battlepanel" data-testid="battle-panel">
      <div className="battlepanel__body">
        {/* the command card (commandCard.ts): four keyboard rows, staggered like the keys; each cell shows its key, its hotkey */}
        <div className="battlepanel__card-grid">
          {CARD_ROWS.map((row, r) => (
            <div key={row} className={`battlepanel__keyrow${r === 0 ? " battlepanel__keyrow--numbers" : ""}`} style={{ "--shift": ROW_SHIFT[r] } as React.CSSProperties}>
              {[...row].map((k) => {
                const c = card[k];
                return (
                  <button
                    key={k}
                    type="button"
                    className={`battlepanel__key${c?.selected ? " is-selected" : ""}`}
                    disabled={!c || c.disabled}
                    onClick={(e) => c?.run(e.shiftKey)}
                    title={c?.disabled && c.hint ? t(c.hint) : c?.label ? t(c.label) : undefined}
                  >
                    <span className="battlepanel__keycap">{k}</span>
                    {c?.label && <span className="battlepanel__keylabel">{t(c.label)}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="battlepanel__title">
          <Text bold>{t("Your ships")}</Text>
        </div>
        <ul className="battlepanel__cards">
          {mine.map((s) => (
            <li
              key={s.id}
              className={`battlepanel__card${sel.includes(s.id) || fighter === s.id ? " is-selected" : ""}`}
              onClick={() => cardClick(s.id, s.hullClass)}
            >
              <Thumb ship={s} />
              <div className="battlepanel__cardtext">
                <Text bold>
                  {s.name}
                  {s.docked ? ` (${t("In hangar")})` : ""}
                </Text>
                <Text size={12}>{`${t("Armor")}: ${Math.ceil(s.hp)} / ${s.maxHp}`}</Text>
                {/* Weapon names are shown as the engine gives them (native Russian names); no i18n lookup for equipment names exists yet, translation can come later. */}
                {s.weapons?.map((w) => (
                  <Text key={w.name} size={12}>{`${w.name} x${w.count}`}</Text>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
