import type { ReactNode } from "react";
import { ui, type Common } from "./common";

export const Layer = ({
  children,
  ...p
}: Common & { children?: ReactNode }) => (
  <div {...ui("layer", p)}>{children}</div>
);
