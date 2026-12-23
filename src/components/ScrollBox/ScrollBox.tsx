import type { ReactNode } from "react";
import { ui, type Common } from "../common/common";

export const ScrollBox = ({
  children,
  ...p
}: Common & { children?: ReactNode }) => (
  <div {...ui("scrollbox", p)}>{children}</div>
);
