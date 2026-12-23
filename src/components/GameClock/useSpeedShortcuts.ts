import { useEffect } from "react";

// Indices in SPEED_FRAMES for 0.44, 1.64 and 9 months per second.
const presets = new Map([
  ["1", 0],
  ["2", 3],
  ["3", 7],
]);

export function useSpeedShortcuts(setSpeed: (step: number) => void) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const step = presets.get(e.key);
      if (
        step === undefined ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey
      ) {
        return;
      }
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) {
        return;
      }
      e.preventDefault();
      setSpeed(step);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setSpeed]);
}
