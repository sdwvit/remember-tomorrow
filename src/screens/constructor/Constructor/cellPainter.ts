import { useRef, useState, useSyncExternalStore } from "react";
import type { CellInfo } from "../../../game/ships/cellinfo";
import { cellCache } from "../../../game/ships/designData";

type Point = { x: number; y: number };
type Changes = Record<number, number>;
type Patch = { file: string; layer: number; changes: Changes };
type Stroke = { mask: Uint8Array; pointer: number; last: Point; value: number; before: Changes; patch: Patch };

export function brushRows(cx: number, cy: number, size: number, w: number, h: number) {
  const radius = (size - 1) / 2;
  const rows = [];
  for (let y = Math.max(0, cy - radius); y <= Math.min(h - 1, cy + radius); y++) {
    const span = Math.floor(Math.sqrt(radius ** 2 - (y - cy) ** 2));
    rows.push({ y, left: Math.max(0, cx - span), right: Math.min(w, cx + span + 1) });
  }
  return rows;
}

// Serialize strokes across deck changes. Retain failed writes in order for Retry.
const queue: Patch[] = [];
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
let status = "";
function report(message: string) {
  status = message;
  listeners.forEach((notify) => notify());
}
async function save() {
  if (status === "Saving…") {
    return;
  }
  report("Saving…");
  try {
    while (queue.length) {
      const response = await fetch(import.meta.env.BASE_URL + "api/hull-cells", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(queue[0]),
        keepalive: true,
      });
      if (response.status !== 204) {
        throw Error("Cell save failed");
      }
      queue.shift();
    }
    report("Saved");
  } catch {
    report("Save failed");
  }
}

export function useCellPainter(
  file: string | undefined,
  layer: number,
  cells: CellInfo | undefined,
  setCells: (cells: CellInfo) => void,
) {
  const [brush, setBrush] = useState(1);
  const [brushSize, setBrushSize] = useState(1);
  const stroke = useRef<Stroke | undefined>(undefined);
  const [history, setHistory] = useState<Patch[]>([]);
  const state = useSyncExternalStore(subscribe, () => status);
  const mask = cells?.cells[layer];
  const undoPatch = [...history].reverse().find((p) => p.file === file && p.layer === layer);
  function update(next: Uint8Array) {
    if (!file || !cells) {
      return;
    }
    const copy = { ...cells, cells: cells.cells.map((m, i) => (i === layer ? next : m)) };
    cellCache.set(file, Promise.resolve(copy));
    setCells(copy);
  }
  function finish() {
    const current = stroke.current;
    stroke.current = undefined;
    if (current && Object.keys(current.before).length) {
      setHistory((prev) => [...prev.slice(-99), { ...current.patch, changes: current.before }]);
      queue.push(current.patch);
      void save();
    }
  }
  function paint(e: React.PointerEvent, point: Point) {
    if (!cells || !mask || !file) {
      return;
    }
    const { w, h } = cells;
    if (point.x < 0 || point.y < 0 || point.x >= w || point.y >= h) {
      return;
    }
    if (e.type === "pointerdown" && (e.button === 0 || e.button === 2) && !stroke.current) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      stroke.current = {
        mask,
        pointer: e.pointerId,
        last: point,
        value: e.button === 2 ? 0 : brush,
        before: {},
        patch: { file, layer, changes: {} },
      };
    }
    const s = stroke.current;
    if (!s || s.pointer !== e.pointerId || s.patch.file !== file || s.patch.layer !== layer) {
      return;
    }
    const dx = point.x - s.last.x,
      dy = point.y - s.last.y;
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy));
    const next = s.mask.slice();
    let changed = false;
    for (let i = 1; i <= steps; i++) {
      const cx = Math.round(s.last.x + (dx * i) / steps);
      const cy = Math.round(s.last.y + (dy * i) / steps);
      for (const { y, left, right } of brushRows(cx, cy, brushSize, w, h)) {
        for (let x = left; x < right; x++) {
          const index = y * w + x;
          if (next[index] !== s.value) {
            changed = true;
            s.before[index] ??= next[index];
            s.patch.changes[index] = s.value;
            next[index] = s.value;
          }
        }
      }
    }
    s.last = point;
    if (changed) {
      s.mask = next;
      update(next);
    }
  }
  function undo() {
    const patch = undoPatch;
    if (!mask || !patch) {
      return;
    }
    const next = mask.slice();
    for (const [index, value] of Object.entries(patch.changes)) {
      next[Number(index)] = value;
    }
    update(next);
    setHistory(history.filter((p) => p !== patch));
    queue.push(patch);
    void save();
  }
  return {
    brush,
    setBrush,
    brushSize,
    setBrushSize,
    paint,
    finish,
    undo,
    canUndo: !!undoPatch,
    status: state,
    retry: save,
  };
}
