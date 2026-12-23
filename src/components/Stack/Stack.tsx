import type { ReactNode } from "react";
import { ui, type Common } from "../common/common";

export const Stack = ({
  children,
  ...p
}: Common & { children?: ReactNode }) => (
  <div {...ui("stack", p)}>{children}</div>
);
