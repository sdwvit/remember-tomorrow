import { useState, type ReactNode } from "react";
import { ui, type Common } from "../common/common";

export type BtnState = { hover: boolean; down: boolean };
export const Button = ({
  onPress,
  onShiftPress,
  children,
  disabled,
  ...p
}: Common & {
  onPress?: () => void;
  onShiftPress?: () => void; // Shift+click: runs instead of onPress, also when the button is disabled
  disabled?: boolean; // greyed by the caller; no press, hover or down state
  children?: ReactNode | ((s: BtnState) => ReactNode);
}) => {
  const [hover, setHover] = useState(false);
  const [down, setDown] = useState(false);
  const u = ui(`button${disabled ? " is-disabled" : ""}`, p);
  return (
    <div
      {...u}
      onClick={(e) =>
        e.shiftKey && onShiftPress ? onShiftPress() : !disabled && onPress?.()
      }
      onPointerEnter={() => !disabled && setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        setDown(false);
      }}
      onPointerDown={() => !disabled && setDown(true)}
      onPointerUp={() => setDown(false)}
    >
      {typeof children === "function" ? children({ hover, down }) : children}
    </div>
  );
};
