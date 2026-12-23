import type { ReactNode } from "react";
import { Starfield } from "../Starfield/Starfield";
import { ui, type Common } from "../common/common";

// pad = space between the frame pieces and the content (so pad={0} puts content right inside the pieces).
export const Frame = ({
  children,
  pad,
  ...p
}: Common & { children?: ReactNode; pad: number }) => (
  <div {...ui("col frame", { ...p, pad: `calc(var(--edge) + ${pad}px)` })}>
    <Starfield />
    {/* the frame is plain CSS (ui.css): a teal band, a dark outer hairline, a lit inner edge and a rivet in each corner */}
    <div className="frame__edge" />
    {(["tl", "tr", "bl", "br"] as const).map((c) => (
      <div key={c} className={`frame__rivet frame__rivet--${c}`} />
    ))}
    {children}
  </div>
);
