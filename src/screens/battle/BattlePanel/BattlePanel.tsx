import { useEffect, useMemo, useRef, useState } from "react";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { Text } from "../../../components/Text/Text";
import { useT } from "../../../i18n/i18n";
import { useGame } from "../../../app/state/store";
import { HANGAR_DIVISOR } from "../../../game/engine/ai/model";
import { raceByName } from "../../../game/engine/races";
import type { BattleCommand, BattleView, ShipId } from "../../../game/engine/battle/types";
import { frameFor } from "../battleField";
import { CARD_ROWS, cardTooltip, type Card } from "../commandCard";
import { BODY_TYPE_NAMES } from "../../../game/ships/hulls";
import { bodyOf, nativeWidthOf, spriteOf } from "../hullSprites";
import type { BattleShip } from "../../../game/engine/battle/types";
import {
  CellStyleModule,
  ClientSideRowModelModule,
  RowAutoHeightModule,
  RowSelectionModule,
  themeQuartz,
  type ColDef,
  type GridOptions,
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

type Hangar = { used: number; contents: Map<string, number> };
type CardRow = { ship: BattleShip; lit: boolean; hangar?: Hangar };

const dockedCraft = (ships: BattleView["ships"]) => {
  const hangars = new Map<ShipId, Hangar>();
  for (const ship of ships) {
    if (!ship.docked || ship.carrierId === null || ship.action === "destroyed") {
      continue;
    }
    const hangar = hangars.get(ship.carrierId) ?? { used: 0, contents: new Map<string, number>() };
    const count = ship.shipCount ?? 1;
    hangar.used += count * HANGAR_DIVISOR[ship.typeNo ?? 0];
    hangar.contents.set(ship.name, (hangar.contents.get(ship.name) ?? 0) + count);
    hangars.set(ship.carrierId, hangar);
  }
  return hangars;
};

// Battle snapshots copy every ship on every tick. Only invalidate grid rows when card content changes.
const createCardRows = () => {
  let previous: CardRow[] = [];
  return (view: BattleView, fighter: ShipId | null) => {
    const selected = new Set(view.selected);
    const hangars = dockedCraft(view.ships);
    const rows: CardRow[] = [];
    let changed = false;
    for (const ship of view.ships) {
      if (!selected.has(ship.id) || ship.action === "destroyed") {
        continue;
      }
      const lit = fighter === null || fighter === ship.id;
      const row = previous[rows.length];
      const old = row?.ship;
      const hangar = hangars.get(ship.id);
      if (
        old && old.id === ship.id && row.lit === lit && old.name === ship.name && old.side === ship.side &&
        old.docked === ship.docked && Math.ceil(old.hp) === Math.ceil(ship.hp) && old.maxHp === ship.maxHp &&
        Math.ceil(old.shield) === Math.ceil(ship.shield) && old.maxShield === ship.maxShield &&
        old.designSpeed === ship.designSpeed && old.hangarLimit === ship.hangarLimit &&
        row.hangar?.used === hangar?.used && row.hangar?.contents.size === hangar?.contents.size &&
        (!hangar || [...hangar.contents].every(([name, count]) => row.hangar?.contents.get(name) === count)) &&
        old.weapons === ship.weapons && old.bodyId === ship.bodyId && old.race === ship.race &&
        old.hullClass === ship.hullClass && old.typeNo === ship.typeNo && old.shipCount === ship.shipCount
      ) {
        rows.push(row);
      } else {
        changed = true;
        rows.push({ ship, lit, hangar });
      }
    }
    if (changed || rows.length !== previous.length) {
      previous = rows;
    }
    return previous;
  };
};

// a fleet card: the ship's picture, name, armour and weapons; lit when selected (or the fighter waiting for a carrier)
const ShipCard = ({ data }: CustomCellRendererProps<CardRow>) => {
  const t = useT();
  if (!data) {
    return null;
  }
  const { ship: s, lit, hangar } = data;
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
        {s.side === "player" && s.weapons?.map((w) => (
          <Text key={w.name} size={12}>{`${w.name} x${w.count}`}</Text>
        ))}
      </div>
      <div className="battlepanel__cardtext">
        {s.shield > 0 && <Text size={12}>{`${t("Shields")}: ${Math.ceil(s.shield)} / ${s.maxShield}`}</Text>}
        <Text size={12}>{s.designSpeed ? `${t("Speed")}: ${s.designSpeed}` : t("Can't move")}</Text>
        {hangar && (
          <>
            <Text size={12}>{`${t("Hangars")}: ${hangar.used}/${s.hangarLimit ?? 0}`}</Text>
            {[...hangar.contents].map(([name, count]) => (
              <Text className="battlepanel__craft" key={name} size={12}>{`${name} x${count}`}</Text>
            ))}
          </>
        )}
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
  rowHeight: 88, // estimate until visible cards have measured their weapon lists
  rowBuffer: 3,
  animateRows: false,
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
  const cardRows = useMemo(createCardRows, []);
  const rows = cardRows(view, fighter);
  const enableClickSelection = !view.deployment && !rows.some(({ ship }) => ship.side === "enemy");
  const rowSelection = useMemo<GridOptions<CardRow>["rowSelection"]>(
    () => ({ mode: "multiRow", checkboxes: false, headerCheckbox: false, enableClickSelection }),
    [enableClickSelection],
  );
  const counts = BODY_TYPE_NAMES.map(() => 0);
  for (const { ship } of rows) {
    const type = ship.typeNo ?? (ship.bodyId ?? bodyOf(ship)) % 16;
    counts[type] += ship.shipCount ?? 1;
  }
  const summary = BODY_TYPE_NAMES.flatMap((name, type) => {
    const count = counts[type];
    return count ? [`${count}x ${t(count === 1 ? name : name + "s")}`] : [];
  }).join(", ");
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
          <Text bold>{t("Selected Ships")}</Text>
          {onClose && (
            <PlateButton className="battlepanel__close" w={28} h={28} onPress={onClose} ariaLabel={t("Close")}>
              ✕
            </PlateButton>
          )}
        </div>
        {summary && <Text className="battlepanel__summary" size={12}>{summary}</Text>}
        {rows.length > 0 && (
          <div className="battlepanel__cards">
            <AgGridReact<CardRow>
              modules={MODULES}
              theme={CARDS_THEME}
              gridOptions={OPTIONS}
              columnDefs={COLUMNS}
              rowData={rows}
              // deployment: a click picks a fighter or gives it a carrier, so the grid does not select; otherwise click selects one ship,
              // Ctrl+click toggles one and Shift+click selects the range from the last clicked card
              rowSelection={rowSelection}
              onRowDataUpdated={({ api }) => {
                // Rows keep their selection across armour updates.
                if (api.getSelectedNodes().length !== rows.length) {
                  api.selectAll();
                }
              }}
              onRowClicked={(e) => view.deployment && e.data?.ship.side === "player" && cardClick(e.data.ship.id, e.data.ship.hullClass)}
              onSelectionChanged={(e) => {
                if (e.source === "rowClicked") {
                  send({ type: "select", ships: e.api.getSelectedRows().map((r) => r.ship.id) });
                }
              }}
            />
          </div>
        )}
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
                  title={cardTooltip(c, t)}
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
