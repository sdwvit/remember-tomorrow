// Shapes for the `clip` prop. A polyshape is one outline made from several simple shapes.
export type Pt = [x: string, y: string]; // CSS lengths: "24px", "100%", "calc(100% - 24px)"

export const polyshape = (pts: Pt[]) =>
  `polygon(${pts.map(([x, y]) => `${x} ${y}`).join(", ")})`;

// Two trapezoids stacked: the upper one upside down (wider at its bottom), the lower one wider at its top.
// Their outline is a single six-sided shape that is widest at the join.
// `split` is the join height as a share of the whole shape (0.5 = equal halves; smaller = shorter top half).
export const doubleTrapezoid = (inset: number, split = 0.5) =>
  polyshape([
    [`${inset}px`, "0"],
    [`calc(100% - ${inset}px)`, "0"],
    ["100%", `${split * 100}%`],
    [`calc(100% - ${inset}px)`, "100%"],
    [`${inset}px`, "100%"],
    ["0", `${split * 100}%`],
  ]);
