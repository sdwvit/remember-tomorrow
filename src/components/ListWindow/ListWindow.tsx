import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import "./ListWindow.css";

// A floating window widget: a title bar with a close box and a scrollable list of choices (native "Выбор Проекта" window of the economy screen).
// The parent centres it (grid/flex); dragging the title bar moves it from there (relative offset, kept inside the parent). The list scrolls when it has more rows than `rows`.
const KEY = "rt.listwin.";
const savedPos = (id?: string): { x: number; y: number } | null => {
  try {
    const v = id ? JSON.parse(localStorage.getItem(KEY + id) ?? "null") : null;
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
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
  layer,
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
  layer?: number; // stacking order among several windows
  rows?: number;
  closeLabel?: string;
}) => {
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
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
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
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    setPos({
      x: Math.min(d.maxX, Math.max(d.minX, d.x + e.clientX - d.px)),
      y: Math.min(d.maxY, Math.max(d.minY, d.y + e.clientY - d.py)),
    });
  };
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
          zIndex: layer,
        } as React.CSSProperties
      }
      onPointerDownCapture={onFocus}
    >
      <div className="listwin__bar" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <button type="button" className="listwin__close" aria-label={closeLabel} onClick={onClose} />
        <span className="listwin__title">{title}</span>
      </div>
      {head && (
        <div className="listwin__head">
          {head.map((h) => (
            <button key={h.key} type="button" className="listwin__headcell" onClick={() => onHead?.(h.key)}>
              {h.label}
            </button>
          ))}
        </div>
      )}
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
      {footer}
    </div>
  );
};
