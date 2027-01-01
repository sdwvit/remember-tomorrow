import { useCallback, useEffect, useState } from "react";
import type { Hull, HullAdjustment } from "../../../game/ships/hulls";

export const hullEditorEnabled = () => import.meta.env.DEV && import.meta.env.VITE_HULL_EDITOR === "1";

type Overrides = Record<string, HullAdjustment>;
const storageKey = "rt.hullAlignment.v1";
const keyFor = (id: number, layer: number) => `${id}/${layer}`;

// The design table is cached for the lifetime of the page, including between constructor visits.
const saved: Overrides = {};
let writes = Promise.resolve();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let revision = 0;

export function useAlignment(hull: Hull | undefined, layer: number, cell: number) {
  const [enabled, setEnabled] = useState(false);
  const [edits, setEdits] = useState<Overrides>(() => {
    if (hullEditorEnabled()) {
      try {
        return { ...saved, ...JSON.parse(window.localStorage.getItem(storageKey) ?? "{}") };
      } catch {
        // Storage may be unavailable in a private window.
      }
    }
    return {};
  });
  const [status, setStatus] = useState("Auto-save enabled");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!hullEditorEnabled()) {
      return;
    }
    const pending = Object.fromEntries(Object.entries(edits).filter(([key, value]) => saved[key] !== value));
    if (!Object.keys(pending).length) {
      return;
    }
    const backup = (value: Overrides) => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(value));
      } catch {
        // The dev server can still save when browser storage is unavailable.
      }
    };
    backup(pending);
    setStatus("Saving…");
    let current = true;
    // Let the final save finish even if the constructor closes during the debounce.
    const version = ++revision;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      writes = writes.then(async () => {
        try {
          const response = await fetch(import.meta.env.BASE_URL + "api/hull-alignment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(pending),
          });
          if (response.status !== 204) {
            throw Error("Save failed");
          }
          Object.assign(saved, pending);
          if (version === revision) {
            backup({});
          }
          if (current) {
            setStatus("Saved to cellinfo");
          }
        } catch {
          if (current) {
            setStatus("Save failed");
          }
        }
      });
    }, 350);
    return () => {
      current = false;
    };
  }, [edits, retry]);

  const active = hullEditorEnabled() && enabled && !!hull;
  const key = keyFor(hull?.id ?? -1, layer);
  const resetArtwork = useCallback(() => {
    setEdits((prev) => ({ ...prev, [key]: {} }));
  }, [key]);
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
      if (!dx && !dy && e.code !== "KeyR" && e.key.toLowerCase() !== "r") {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!dx && !dy) {
        resetArtwork();
        return;
      }
      setEdits((prev) => {
        const next = { ...(prev[key] ?? base) };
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
  }, [active, key, base, w, h, resetArtwork]);
  return {
    active,
    setEnabled,
    resetArtwork,
    setBounds(value: string) {
      const values = value.trim().split(/\s*[,×x]\s*|\s+/).map((part) => part ? Number(part) : NaN);
      const [x, y, width, height] = values;
      if (values.length !== 4 || !values.every(Number.isInteger) ||
          Math.abs(x) > 4096 || Math.abs(y) > 4096 ||
          width < 1 || width > 16 * w || height < 1 || height > 16 * h) {
        return false;
      }
      setEdits((prev) => ({ ...prev, [key]: { x, y, scaleX: width / w, scaleY: height / h } }));
      return true;
    },
    status,
    retrySave: () => setRetry((n) => n + 1),
    x,
    y,
    width: Math.round(w * scaleX),
    height: Math.round(h * scaleY),
  };
}
