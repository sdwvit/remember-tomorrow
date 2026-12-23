import type { ReactNode } from "react";
import { ui, type Common } from "../common/common";

export const Box = ({ children, ...p }: Common & { children?: ReactNode }) => (
  <div {...ui("col", p)}>{children}</div>
);
export const Col = Box; // wrapper: a column is the default Box
