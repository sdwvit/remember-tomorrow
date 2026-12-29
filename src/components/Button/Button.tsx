import { useState, type ReactNode } from "react";
import { ui, type Common } from "../common/common";

export type BtnState = { hover: boolean; down: boolean };
export const Button = ({
  onPress,
  ariaLabel,
  ariaPressed,
  onShiftPress,
  children,
  disabled,
  ...p
}: Common & {
  onPress?: () => void;
  ariaLabel?: string;
  ariaPressed?: boolean;
  onShiftPress?: () => void; // Shift+click: runs instead of onPress, also when the button is disabled
  disabled?: boolean; // greyed by the caller; no press, hover or down state
  children?: ReactNode | ((s: BtnState) => ReactNode);
}) => {
  const [hover, setHover] = useState(false);
  const [down, setDown] = useState(false);
  const trackPointer = typeof children === "function" && !disabled;
  const u = ui(`button${disabled ? " is-disabled" : ""}`, p);
  return (
    <div
      {...u}
      role={ariaLabel ? "button" : undefined}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      title={ariaLabel}
      tabIndex={ariaLabel && !disabled ? 0 : undefined}
      onKeyDown={(e) => {
        if (ariaLabel && !disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) {
            onPress?.();
          }
        }
      }}
      onClick={(e) =>
        e.shiftKey && onShiftPress ? onShiftPress() : !disabled && onPress?.()
      }
      onPointerEnter={() => trackPointer && setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        setDown(false);
      }}
      onPointerDown={() => trackPointer && setDown(true)}
      onPointerUp={() => setDown(false)}
    >
      {typeof children === "function" ? children({ hover, down }) : children}
    </div>
  );
};
