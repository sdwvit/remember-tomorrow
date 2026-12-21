import { useEffect, useRef, useState } from "react";
import { Text } from "../../../ui/Text";
import { useT } from "../../../lib/i18n";
import { useGame } from "../../../app/store";
import { raceByName } from "../../../engine/races";
import type { BattleCommand, BattleView, ShipId } from "../../../engine/battle/types";
import { frameFor, ownSelected } from "../battleField";
import { CARD_ROWS, type Card } from "../commandCard";
import { nativeWidthOf, spriteOf } from "../../../lib/hullSprites";
import type { BattleShip } from "../../../engine/battle/types";
import {
  CellStyleModule,
  ClientSideRowModelModule,
  RowAutoHeightModule,
  RowSelectionModule,
  themeQuartz,
  type ColDef,
  type GridApi,
  type GridOptions,
  type IRowNode,
} from "ag-grid-community";
import { AgGridReact, type CustomCellRendererProps } from "ag-grid-react";
import "./BattlePanel.css";

const ROW_SHIFT = [0, 0.5, 0.75, 1.25]; // each row's indent in cells, as on a keyboard

// The command panel Escape opens on the right (native battle HUD, 0046b3b0): the command card (commandCard.ts, a keyboard grid of the orders,
// speeds and groups; BattleScreen runs it on the keys too), then the fleet cards. Key help is data in battleKeys.ts.
// The card picture: the ship's own isometric sprite (finest zoom column), nose to the right-down like the native card; drawn once the sheet has loaded.
/** width: the frame's drawn width in canvas pixels (the battle report draws every hull at its field size); absent = the frame fits the canvas.
 *  The canvas is 4 x its CSS size (96 x 72), shown scaled down to it, as in the battle report: the big hulls' finest frames (400 x 300) near 1:1. */
export const Thumb = ({
  ship,
  className = "battlepanel__thumb",
  width,
  canvasW = 384,
  canvasH = 288,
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
        // the sheet nearest the drawn size: native units per canvas pixel, the field's finest frames being 0.5 (hullSprites setFor);
        // that sheet only, never a coarser stand-in, as the picture is drawn once
        sp = spriteOf(ship, width ? nativeWidthOf(ship) / width : 0.5, true);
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

type CardRow = { ship: BattleShip; lit: boolean };

// a fleet card: the ship's picture, name, armour and weapons; lit when selected (or the fighter waiting for a carrier)
const ShipCard = ({ data, context }: CustomCellRendererProps<CardRow, unknown, { t: (s: string) => string }>) => {
  if (!data) {
    return null;
  }
  const { ship: s, lit } = data,
    { t } = context;
  return (
    <div className={`battlepanel__card${lit ? " is-selected" : ""}`}>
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
    </div>
  );
};

// the fleet cards as a one-column grid (for its row selection), drawn as the cards were: no header, no borders, no grid colours
const MODULES = [ClientSideRowModelModule, RowSelectionModule, RowAutoHeightModule, CellStyleModule];
const CARDS_THEME = themeQuartz.withParams({
  backgroundColor: "transparent",
  foregroundColor: "inherit",
  oddRowBackgroundColor: "transparent",
  rowHoverColor: "transparent",
  selectedRowBackgroundColor: "transparent",
  rowBorder: false,
  wrapperBorder: false,
  headerHeight: 0,
  fontFamily: "inherit",
  fontSize: "inherit",
  spacing: 0,
  cellHorizontalPadding: 0,
});
const COLUMNS: ColDef<CardRow>[] = [{ colId: "card", flex: 1, autoHeight: true, cellRenderer: ShipCard, cellClass: "battlepanel__cell" }];
const OPTIONS: GridOptions<CardRow> = {
  domLayout: "autoHeight", // the panel body scrolls, not the grid
  getRowId: (p) => String(p.data.ship.id),
  suppressCellFocus: true,
  suppressRowHoverHighlight: true,
};

/** held: the command card key held down on the keyboard; its button shows pressed, as under the mouse */
export const BattlePanel = ({
  view,
  send,
  card,
  held = null,
  onClose,
}: {
  view: BattleView;
  send: (c: BattleCommand) => void;
  card: Card;
  held?: string | null;
  onClose?: () => void;
}) => {
  const t = useT();
  const raceColor = useGame((g) => raceByName(g.playerRace)?.color); // the selected cards are lit in the player's race colour
  const [fighter, setFighter] = useState<ShipId | null>(null); // deployment: the fighter waiting for a carrier card
  const sel = ownSelected(view); // the cards of the selected ships are lit
  const mine = view.ships.filter((s) => s.side === "player" && s.action !== "destroyed");
  const rows: CardRow[] = mine.map((ship) => ({ ship, lit: sel.includes(ship.id) || fighter === ship.id }));
  const apiRef = useRef<GridApi<CardRow> | null>(null);
  // the grid's selection follows the engine's (keys, field clicks and groups select too); "api" so it is not sent back
  const syncSelection = (api: GridApi<CardRow>) => {
    apiRef.current = api;
    const on: IRowNode<CardRow>[] = [],
      off: IRowNode<CardRow>[] = [];
    api.forEachNode((n) => (n.data && sel.includes(n.data.ship.id) ? on : off).push(n));
    api.setNodesSelected({ nodes: on, newValue: true, source: "api" });
    api.setNodesSelected({ nodes: off, newValue: false, source: "api" });
  };
  const selKey = sel.join(",");
  useEffect(() => {
    if (apiRef.current) {
      syncSelection(apiRef.current);
    }
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps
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
    <div className="battlepanel" data-testid="battle-panel" style={raceColor ? ({ "--race": raceColor } as React.CSSProperties) : undefined}>
      <div className="battlepanel__body">
        <div className="battlepanel__title">
          <Text bold>{t("Your ships")}</Text>
          {onClose && (
            <button type="button" className="battlepanel__close" aria-label={t("Close")} title={t("Close")} onClick={onClose}>
              ✕
            </button>
          )}
        </div>
        <div className="battlepanel__cards">
          <AgGridReact<CardRow>
            modules={MODULES}
            theme={CARDS_THEME}
            gridOptions={OPTIONS}
            columnDefs={COLUMNS}
            rowData={rows}
            context={{ t }}
            // deployment: a click picks a fighter or gives it a carrier, so the grid does not select; otherwise click selects one ship,
            // Ctrl+click toggles one and Shift+click selects the range from the last clicked card
            rowSelection={{ mode: "multiRow", checkboxes: false, headerCheckbox: false, enableClickSelection: !view.deployment }}
            onGridReady={(e) => syncSelection(e.api)}
            onRowDataUpdated={(e) => syncSelection(e.api)}
            onRowClicked={(e) => view.deployment && e.data && cardClick(e.data.ship.id, e.data.ship.hullClass)}
            onSelectionChanged={(e) => {
              if (e.source === "rowClicked") {
                send({ type: "select", ships: e.api.getSelectedRows().map((r) => r.ship.id) });
              }
            }}
          />
        </div>
      </div>
      {/* the command card (commandCard.ts): four keyboard rows, staggered like the keys; each cell shows its key, its hotkey */}
      <div className="battlepanel__card-grid">
        {onClose && (
          <div className="battlepanel__keyrow battlepanel__keyrow--numbers" style={{ "--shift": 0 } as React.CSSProperties}>
            <button type="button" className={`battlepanel__key${held === "Escape" ? " is-pressed" : ""}`} onClick={onClose} title={t("Close")}>
              <span className="battlepanel__keycap">Esc</span>
              <span className="battlepanel__keylabel">{t("Close")}</span>
            </button>
          </div>
        )}
        {CARD_ROWS.map((row, r) => (
          <div key={row} className={`battlepanel__keyrow${r === 0 ? " battlepanel__keyrow--numbers" : ""}`} style={{ "--shift": ROW_SHIFT[r] } as React.CSSProperties}>
            {[...row].map((k) => {
              const c = card[k];
              return (
                <button
                  key={k}
                  type="button"
                  className={`battlepanel__key${c?.selected ? " is-selected" : ""}${held === k && c && !c.disabled ? " is-pressed" : ""}`}
                  disabled={!c || c.disabled}
                  onClick={(e) => c?.run(e.shiftKey)}
                  title={c?.disabled && c.hint ? t(c.hint) : c?.about ? t(c.about) : c?.label ? t(c.label) : undefined}
                >
                  <span className="battlepanel__keycap">{k}</span>
                  {c?.label && <span className="battlepanel__keylabel">{t(c.label)}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
