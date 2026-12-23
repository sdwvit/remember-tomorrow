import type { ReactNode } from "react";
import { ui, type Common, type Len } from "../common/common";

// color defaults to the inherited colour (the page's green, see app.css); className adds a component's own text look.
export const Text = ({
  children,
  color,
  size,
  bold,
  ...p
}: Common & {
  children?: ReactNode;
  color?: string;
  size?: Len;
  bold?: boolean;
}) => {
  const u = ui(`text${bold ? " is-bold" : ""}`, p, {
    ...(color !== undefined && { "--color": color }),
    ...(size !== undefined && {
      "--size": typeof size === "number" ? `${size}px` : size,
    }),
  });
  return <span {...u}>{children}</span>;
};
