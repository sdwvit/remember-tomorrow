// Shared by all primitives: the basic styling props and how they reach the stylesheet (ui.css).
// Static looks are classes; a value that comes from a prop is passed as a custom property (--w, --pad, ...) and
// the flags (shrink, gray, outline, hidden) as classes.
import type { CSSProperties } from "react";
import "./ui.css";

export type Len = number | string; // px, or a percentage string like "50%"

// Basic styling every component accepts through props. Anything not listed here is not part of our UI language.
export type Common = {
  grow?: number;
  shrink?: boolean; // may get smaller than w/h when the parent is too small
  w?: Len;
  h?: Len;
  minW?: Len;
  maxW?: Len;
  minH?: Len;
  maxH?: Len;
  pad?: Len;
  margin?: Len;
  gap?: number;
  align?: CSSProperties["alignItems"]; // children across the axis
  justify?: CSSProperties["justifyContent"]; // children along the axis
  self?: CSSProperties["alignSelf"]; // this component across its parent's axis
  bg?: string;
  radius?: Len;
  outline?: string; // colour of a 1px line that follows the shape of a picture's opaque part (not its rectangle)
  border?: string; // e.g. "1px solid #2a8f84"
  opacity?: number;
  gray?: boolean; // black and white (CSS grayscale filter)
  clip?: string; // a CSS polygon, e.g. a trapezoid: "polygon(0 0, 100% 0, calc(100% - 20px) 100%, 20px 100%)"
  hidden?: boolean; // not drawn, takes no space
  className?: string; // extra classes; a class may set the custom properties (--w, --pad, ...) instead of props
};

const len = (v: Len) => (typeof v === "number" ? `${v}px` : v);
const VARS: [keyof Common, string, ((v: any) => string)?][] = [
  ["grow", "--grow", String],
  ["w", "--w", len],
  ["h", "--h", len],
  ["minW", "--min-w", len],
  ["maxW", "--max-w", len],
  ["minH", "--min-h", len],
  ["maxH", "--max-h", len],
  ["pad", "--pad", len],
  ["margin", "--margin", len],
  ["gap", "--gap", len],
  ["align", "--align"],
  ["justify", "--justify"],
  ["self", "--self"],
  ["bg", "--bg"],
  ["radius", "--radius", len],
  ["border", "--border"],
  ["opacity", "--opacity", String],
  ["clip", "--clip"],
  ["outline", "--outline"],
];

// className and the custom properties for one component; `base` are its own classes (row, text, ...).
export const ui = (base: string, p: Common = {}, extra?: Record<string, string>) => {
  const style: Record<string, string> = { ...extra };
  for (const [k, name, f] of VARS) {
    if (p[k] !== undefined) {
      style[name] = f ? f(p[k]) : String(p[k]);
    }
  }
  const className = [
    "ui",
    base,
    (p.grow || p.shrink) && "is-shrink",
    p.gray ? "is-gray" : p.outline && "has-outline",
    p.hidden && "is-hidden",
    p.className,
  ]
    .filter(Boolean)
    .join(" ");
  return { className, style: style as CSSProperties };
};
