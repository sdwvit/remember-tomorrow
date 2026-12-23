import { useEffect, useRef, useState, type CSSProperties } from "react";
import "./ProgressSlider.css";
import { Text } from "../Text/Text";

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
/** Track hue: blue (215) at 0 shifting to green (120) at 1. The fill is always green. */
export const sliderHue = (v: number) => Math.round(215 - 95 * clamp01(v));

// A native <input type="range"> (value 0..1 in `step` units), styled to the research-screen bar (ProgressSlider.css). Drag, keyboard, touch and screen
// readers are the browser's. `onChange` fires on every move (the React change event of the input), so what it drives follows the drag live; the caller keeps
// that cheap (store.ts throttles the engine commands, host.ts coalesces the autosave). While the thumb is held it shows the pointer's value; on release
// (the native `change` event) it goes back to the value it is given, so an engine that caps the move wins.
// Labels sit under the left and right ends and may show the split ("Fundamental 50%" / "Applied 50%").
export const ProgressSlider = ({
  value,
  onChange,
  left,
  right,
  step = 0.01,
  label,
  className = "",
  disabled = false,
  cap = 1,
  onReset,
}: {
  value: number;
  onChange?: (v: number) => void; // every move
  step?: number;
  left?: string;
  right?: string;
  label: string; // accessible name
  className?: string;
  disabled?: boolean; // not editable: the native input is disabled (no drag, no keys, no change event)
  cap?: number; // the most the value may reach (0..1); the thumb cannot pass it
  onReset?: () => void; // a double click on the slider sets it back to its default value
}) => {
  const max = Math.round(1 / step);
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current!;
    const done = () => setDraft(null); // released
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, [max]);
  const v = Math.min(draft ?? clamp01(value), clamp01(cap));
  const style = {
    "--v": `${v * 100}%`,
    "--hue": sliderHue(v),
  } as CSSProperties;
  return (
    <div className={`pslider ${className}`} style={style}>
      <input
        ref={ref}
        type="range"
        className="pslider__range"
        min={0}
        max={max}
        step={1}
        value={Math.round(v * max)}
        disabled={disabled}
        aria-disabled={disabled || undefined}
        aria-label={label}
        onDoubleClick={() => {
          if (!disabled) {
            onReset?.();
          }
        }}
        onChange={(e) => {
          if (disabled) {
            return;
          }
          const x = Math.min(clamp01(Number(e.currentTarget.value) / max), clamp01(cap));
          setDraft(x);
          onChange?.(x);
        }}
      />
      {(left || right) && (
        <div className="pslider__labels">
          <Text className="pslider__left">{left}</Text>
          <Text className="pslider__right">{right}</Text>
        </div>
      )}
    </div>
  );
};
