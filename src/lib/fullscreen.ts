// Full screen setting <-> the browser's Fullscreen API. Entering must run inside the user's click, so game.setSetting calls this directly.
export const applyFullscreen = (on: boolean) => {
  if (typeof document === "undefined") return;
  const d = document;
  if (on && !d.fullscreenElement)
    d.documentElement
      .requestFullscreen?.()
      .catch((e) => console.warn("fullscreen", e));
  else if (!on && d.fullscreenElement)
    d.exitFullscreen?.().catch((e) => console.warn("fullscreen", e));
};

// The user can leave full screen with Esc or F11: keep the setting in step.
export const watchFullscreen = (onChange: (on: boolean) => void) =>
  typeof document !== "undefined" &&
  document.addEventListener("fullscreenchange", () =>
    onChange(!!document.fullscreenElement),
  );
