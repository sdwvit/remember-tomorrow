import type { ReactNode } from "react";
import { ui, type Common } from "../common/common";

export const Row = ({ children, ...p }: Common & { children?: ReactNode }) => (
  <div {...ui("row", p)}>{children}</div>
);
