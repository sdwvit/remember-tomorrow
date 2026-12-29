import { useEffect, useState } from "react";
import type { Hull, HullAdjustment } from "../../../game/ships/hulls";

type Overrides = Record<string, HullAdjustment>;
const storageKey = "rt.hullAlignment.v1";
const keyFor = (id: number, layer: number) => `${id}/${layer}`;

export function adjustedHulls(hulls: Hull[], edits: Overrides) {
  return hulls.map((h) => {
    if (!h.pictures.some((_, i) => edits[keyFor(h.id, i)])) {
      return h;
    }
    const adjustments = h.pictures.map((_, i) => edits[keyFor(h.id, i)] ?? h.adjustments?.[i] ?? {});
    return { ...h, adjustments };
  });
}

export function useAlignment(hull: Hull | undefined, layer: number, cell: number) {
  const [enabled, setEnabled] = useState(false);
  const [edits, setEdits] = useState<Overrides>(() => {
    if (import.meta.env.DEV) {
      try {
        return JSON.parse(window.localStorage.getItem(storageKey) ?? "{}") ?? {};
      } catch {
        // Storage may be unavailable in a private window.
      }
    }
    return {};
  });
  const [stored, setStored] = useState(true);
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(edits));
      setStored(true);
    } catch {
      setStored(false);
    }
  }, [edits]);

  const active = enabled && !!hull;
  const key = keyFor(hull?.id ?? -1, layer);
  const base = hull?.adjustments?.[layer];
  const { x = 0, y = 0, scaleX = 1, scaleY = 1 } = edits[key] ?? base ?? {};
  const w = (hull?.gridW ?? 1) * cell;
  const h = (hull?.gridH ?? 1) * cell;
  useEffect(() => {
    if (!active) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]"))
      ) {
        return;
      }
      const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
      const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
      if (!dx && !dy && e.key.toLowerCase() !== "r") {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      setEdits((prev) => {
        const next = { ...(prev[key] ?? base) };
        if (!dx && !dy) {
          return { ...prev, [key]: {} };
        }
        if (e.shiftKey) {
          if (dx) {
            next.scaleX = Math.max(1, Math.round((next.scaleX ?? 1) * w) + dx) / w;
          }
          if (dy) {
            next.scaleY = Math.max(1, Math.round((next.scaleY ?? 1) * h) + dy) / h;
          }
        } else {
          if (dx) {
            next.x = (next.x ?? 0) + dx;
          }
          if (dy) {
            next.y = (next.y ?? 0) + dy;
          }
        }
        return { ...prev, [key]: next };
      });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, key, base, w, h]);
  return { active, setEnabled, edits, stored, x, y, width: Math.round(w * scaleX), height: Math.round(h * scaleY) };
}
