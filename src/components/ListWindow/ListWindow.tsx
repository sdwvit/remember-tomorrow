import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  ClientSideRowModelModule,
  ColumnAutoSizeModule,
  GridStateModule,
  RowStyleModule,
  themeQuartz,
  type AutoSizeStrategy,
  type ColDef,
  type GridOptions,
  type GridState,
} from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import "./ListWindow.css";

const GRID_MODULES = [ClientSideRowModelModule, RowStyleModule, ColumnAutoSizeModule, GridStateModule];
// columns fit their contents, then grow to fill the window; redone when the rows, columns or window size change
const AUTO_SIZE: AutoSizeStrategy = { type: "fitCellContents", scaleUpToFitGridWidth: true, continuous: true };
const ROW_H = 26; // px, one table row
// the bronze/dark look of the window, given to the grid's theme
const gridTheme = themeQuartz.withParams({
  backgroundColor: "rgba(8, 12, 18, 0.88)",
  foregroundColor: "#e6eeeb",
  headerBackgroundColor: "#2a2a2d",
  headerTextColor: "#6e9bb4",
  headerFontWeight: 700,
  borderColor: "#5a4b40",
  rowHoverColor: "rgba(217, 222, 222, 0.08)",
  accentColor: "#6e9bb4",
  fontFamily: "inherit",
  fontSize: 13,
  rowHeight: ROW_H,
  headerHeight: ROW_H,
  spacing: 4,
  wrapperBorderRadius: 0,
  wrapperBorder: { color: "#1d1b1d" },
});
type Row = { key: string; cells: string[] };
// the options every table window shares (planet list, spaceport); each window adds only its columns, rows and saved state
const TABLE_OPTIONS: GridOptions<Row> = {
  autoSizeStrategy: AUTO_SIZE,
  defaultColDef: { minWidth: 40, sortable: false, resizable: false },
  getRowId: (p) => p.data.key,
  suppressCellFocus: true,
  suppressDragLeaveHidesColumns: true,
};
// the grid state of a table (column order, scroll, ...), per window id (kept apart from the positions, which a viewport change drops).
// Only the widths the user dragged are kept: a width restored through the state counts as user-sized, so the auto-size strategy leaves
// that column alone and keeps sizing the others; saving the auto-sized widths too would freeze every column.
const STATE_KEY = "rt.liststate.";
const OLD_COLS_KEY = "rt.listcols."; // the column order alone, saved before the whole state was
const savedState = (id?: string): GridState | undefined => {
  if (!id) {
    return undefined;
  }
  try {
    const v = JSON.parse(localStorage.getItem(STATE_KEY + id) ?? "null");
    if (v && typeof v === "object") {
      return v as GridState;
    }
    const cols = JSON.parse(localStorage.getItem(OLD_COLS_KEY + id) ?? "null");
    return Array.isArray(cols)
      ? { columnOrder: { orderedColIds: cols.filter((k) => typeof k === "string") } }
      : undefined;
  } catch {
    return undefined;
  }
};
const saveState = (id: string, state: GridState, userSized: ReadonlySet<string>) => {
  const { columnSizing, ...keep } = state;
  const sized = columnSizing?.columnSizingModel.filter((c) => userSized.has(c.colId)) ?? [];
  try {
    localStorage.setItem(
      STATE_KEY + id,
      JSON.stringify(sized.length > 0 ? { ...keep, columnSizing: { columnSizingModel: sized } } : keep),
    );
    localStorage.removeItem(OLD_COLS_KEY + id);
  } catch {
    /* storage unavailable: the state is kept while the window is open */
  }
};

// A floating window widget: a title bar with a close box and a scrollable list of choices (native "Выбор Проекта" window of the economy screen).
// The parent centres it (grid/flex); dragging the title bar moves it from there (relative offset, kept inside the parent). The list scrolls when it has more rows than `rows`.
const KEY = "rt.listwin.";
let topZ = 0; // the highest stacking order handed out: a window opened or pressed takes the next one
const SNAP = 12; // px: a dragged window sticks to the edge of another one this close
const savedPos = (id?: string): { x: number; y: number } | null => {
  try {
    const v = id ? JSON.parse(localStorage.getItem(KEY + id) ?? "null") : null;
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
  }
};

// the size the user gave a resizable (table) window, per window id; kept across viewport changes (CSS max-width / max-height still cap it)
const SIZE_KEY = "rt.listsize.";
const savedSize = (id?: string): { w: number; h: number } | null => {
  try {
    const v = id ? JSON.parse(localStorage.getItem(SIZE_KEY + id) ?? "null") : null;
    return v && v.w > 0 && v.h > 0 ? { w: v.w, h: v.h } : null;
  } catch {
    return null;
  }
};

// A saved position belongs to the viewport it was dragged in: when the viewport changes every remembered position is dropped (the windows open centred again).
const forgetPositions = () => {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(KEY)) {
        keys.push(k);
      }
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage unavailable */
  }
};

export const ListWindow = ({
  id,
  title,
  items,
  head,
  onHead,
  footer,
  onPick,
  onSelect,
  selected,
  onClose,
  onFocus,
  initial,
  rows = 6,
  closeLabel = "×",
}: {
  id?: string; // when set, the last dragged position is remembered under this id (localStorage) and used the next time the window opens
  title: string;
  items: { key: string; label: string; cells?: string[] }[]; // `cells` (a table row) replaces the single label
  head?: { key: string; label: string }[]; // column headers of a table: each is a button
  onHead?: (key: string) => void;
  footer?: ReactNode; // below the list (an input and an OK button)
  onPick: (key: string) => void;
  onSelect?: (key: string) => void; // with `selected`: the first click on a row only selects it (the owner shows its preview), a click on the selected row picks it
  selected?: string;
  onClose: () => void;
  onFocus?: () => void; // any press inside: the owner raises this window
  initial?: { x: number; y: number }; // starting offset from the centred place, px
  rows?: number;
  closeLabel?: string;
}) => {
  const [z, setZ] = useState(() => ++topZ);
  const [sel, setSel] = useState(items[0]?.key ?? "");
  const lit = selected ?? sel;
  const [pos, setPos] = useState(() => savedPos(id) ?? initial ?? { x: 0, y: 0 });
  const drag = useRef<{
    px: number;
    py: number;
    x: number;
    y: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    me: DOMRect;
    others: DOMRect[]; // the other floating windows of the same parent, at the start of the drag
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [size] = useState(() => (head ? savedSize(id) : null));
  const posRef = useRef(pos);
  posRef.current = pos;
  // a resize from the corner grip: the top-left corner where it started; the window is moved back there whenever the new size shifted it
  const resize = useRef<{ left: number; top: number } | null>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || !head || typeof ResizeObserver === "undefined") {
      return;
    }
    const ro = new ResizeObserver(() => {
      const r = resize.current;
      if (!r) {
        return;
      }
      const box = el.getBoundingClientRect(),
        dx = box.left - r.left,
        dy = box.top - r.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        return;
      }
      const next = { x: posRef.current.x - dx, y: posRef.current.y - dy };
      el.style.left = `${next.x}px`; // at once, so the next measurement already sees it
      el.style.top = `${next.y}px`;
      posRef.current = next;
      setPos(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [head]);
  const resizeDown = (e: PointerEvent<HTMLDivElement>) => {
    // the CSS resize grip belongs to the window box itself: a press on the window element, not on its content
    if (!head || e.target !== root.current) {
      return;
    }
    const box = root.current.getBoundingClientRect();
    resize.current = { left: box.left, top: box.top };
    const end = () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      resize.current = null;
      const el = root.current;
      if (!el || !id) {
        return;
      }
      try {
        localStorage.setItem(SIZE_KEY + id, JSON.stringify({ w: el.offsetWidth, h: el.offsetHeight }));
        localStorage.setItem(KEY + id, JSON.stringify(posRef.current));
      } catch {
        /* storage unavailable: the size is only kept for this open window */
      }
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const home = useRef(initial);
  home.current = initial;
  useEffect(() => {
    const reset = () => {
      drag.current = null;
      forgetPositions();
      setPos(home.current ?? { x: 0, y: 0 });
    };
    window.addEventListener("resize", reset);
    return () => window.removeEventListener("resize", reset);
  }, []);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button") || !root.current?.parentElement) {
      return;
    }
    const me = root.current.getBoundingClientRect(),
      box = root.current.parentElement.getBoundingClientRect();
    // the window may move until its edges touch the parent's: allowed offset range from the current position
    drag.current = {
      px: e.clientX,
      py: e.clientY,
      x: pos.x,
      y: pos.y,
      minX: pos.x + box.left - me.left,
      maxX: pos.x + box.right - me.right,
      minY: pos.y + box.top - me.top,
      maxY: pos.y + box.bottom - me.bottom,
      me,
      others: [...root.current.parentElement.querySelectorAll<HTMLElement>(":scope > .listwin")]
        .filter((o) => o !== root.current)
        .map((o) => o.getBoundingClientRect()),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    let x = Math.min(d.maxX, Math.max(d.minX, d.x + e.clientX - d.px));
    let y = Math.min(d.maxY, Math.max(d.minY, d.y + e.clientY - d.py));
    // snap to the edges of the other windows (outer edge to outer edge, or flush on the same side) when within SNAP px
    const l = d.me.left + x - d.x,
      t = d.me.top + y - d.y,
      r = l + d.me.width,
      b = t + d.me.height;
    let bx = SNAP + 1,
      by = SNAP + 1;
    let sx = 0,
      sy = 0;
    for (const o of d.others) {
      if (b >= o.top - SNAP && t <= o.bottom + SNAP) {
        for (const dx of [o.right - l, o.left - r, o.left - l, o.right - r]) {
          if (Math.abs(dx) < bx) {
            bx = Math.abs(dx);
            sx = dx;
          }
        }
      }
      if (r >= o.left - SNAP && l <= o.right + SNAP) {
        for (const dy of [o.bottom - t, o.top - b, o.top - t, o.bottom - b]) {
          if (Math.abs(dy) < by) {
            by = Math.abs(dy);
            sy = dy;
          }
        }
      }
    }
    if (bx <= SNAP) {
      x = Math.min(d.maxX, Math.max(d.minX, x + sx));
    }
    if (by <= SNAP) {
      y = Math.min(d.maxY, Math.max(d.minY, y + sy));
    }
    setPos({ x, y });
  };
  const [gridState] = useState(() => (head ? savedState(id) : undefined));
  // the columns whose width the user dragged (saved ones included): only their widths are saved
  const userSized = useRef<Set<string>>(
    new Set(gridState?.columnSizing?.columnSizingModel.map((c) => c.colId) ?? []),
  );
  const cols = useMemo<ColDef<Row>[]>(
    () =>
      (head ?? []).map((h, i): ColDef<Row> => ({
        colId: h.key,
        headerName: h.label,
        valueGetter: (p) => p.data?.cells[i] ?? "",
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `head` is rebuilt on every render; its keys and labels are what matter
    [head?.map((h) => `${h.key}:${h.label}`).join("|")],
  );
  const up = () => {
    if (drag.current && id) {
      try {
        localStorage.setItem(KEY + id, JSON.stringify(pos));
      } catch {
        /* storage unavailable: the position is only kept for this open window */
      }
    }
    drag.current = null;
  };
  return (
    <div
      ref={root}
      className={`listwin${head ? " listwin--table" : ""}`}
      role="dialog"
      aria-label={title}
      style={
        {
          "--rows": rows,
          "--cols": head?.length ?? items[0]?.cells?.length ?? 1,
          left: pos.x,
          top: pos.y,
          zIndex: z,
          ...(size ? { width: size.w, height: size.h } : {}),
        } as React.CSSProperties
      }
      onPointerDown={resizeDown}
      onPointerDownCapture={() => {
        if (z !== topZ) {
          setZ(++topZ);
        }
        onFocus?.();
      }}
    >
      <div className="listwin__bar" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <button type="button" className="listwin__close" aria-label={closeLabel} onClick={onClose} />
        <span className="listwin__title">{title}</span>
      </div>
      {head ? (
        <div className="listwin__grid">
          <AgGridReact<Row>
            modules={GRID_MODULES}
            gridOptions={TABLE_OPTIONS}
            theme={gridTheme} // a prop of its own: given through gridOptions the grid is drawn unstyled
            columnDefs={cols}
            rowData={items.map((it) => ({ key: it.key, cells: it.cells ?? [it.label] }))}
            rowClassRules={{ "is-selected": (p) => p.data?.key === lit }}
            initialState={gridState}
            onStateUpdated={(e) => id && saveState(id, e.state, userSized.current)}
            onColumnResized={(e) => {
              if (!e.finished || e.source !== "uiColumnResized" || !id) {
                return;
              }
              for (const c of e.columns ?? []) {
                userSized.current.add(c.getColId());
              }
              saveState(id, e.api.getState(), userSized.current);
            }}
            onColumnHeaderClicked={(e) => {
              const id = "getColId" in e.column ? e.column.getColId() : undefined;
              if (id) {
                onHead?.(id);
              }
            }}
            onRowClicked={(e) => {
              const k = e.data?.key;
              if (k === undefined) {
                return;
              }
              if (onSelect && k !== selected) {
                return onSelect(k);
              }
              setSel(k);
              onPick(k);
            }}
          />
        </div>
      ) : (
        <div className="listwin__list" role="listbox">
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="option"
              aria-selected={it.key === lit}
              className={`listwin__item${it.cells ? " is-row" : ""}${it.key === lit ? " is-selected" : ""}`}
              onMouseEnter={() => !onSelect && setSel(it.key)}
              onClick={() => {
                if (onSelect && it.key !== selected) {
                  return onSelect(it.key);
                }
                setSel(it.key);
                onPick(it.key);
              }}
            >
              {it.cells ? it.cells.map((c, i) => <span key={i}>{c}</span>) : it.label}
            </button>
          ))}
        </div>
      )}
      {footer}
    </div>
  );
};
