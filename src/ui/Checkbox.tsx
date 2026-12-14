import type { ChangeEvent } from "react";
import "./Checkbox.css";

// A real <input type="checkbox"> (keyboard, label, form semantics) drawn in the game palette; the box is the input itself (ui/Checkbox.css).
// `label` is the accessible name; `children`-less on purpose: put a visible caption next to it with a <label> or Text when one is needed.
export const Checkbox = ({
  checked,
  onChange,
  label,
  className = "",
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  className?: string;
}) => (
  <input
    type="checkbox"
    className={`checkbox ${className}`}
    aria-label={label}
    checked={checked}
    onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.checked)}
  />
);
