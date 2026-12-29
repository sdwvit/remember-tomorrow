import { Button } from "../Button/Button";
import { Text } from "../Text/Text";
import "./PlateButton.css";

// New art: the three plates of buttons-3states (normal grey, hover gold, pressed dark), nine-sliced (plate.css).
export const PlateButton = ({
  onPress,
  ariaLabel,
  children,
  selected,
  disabled,
  grow,
  w,
  h = 52,
  className,
  hint,
}: {
  onPress: () => void;
  ariaLabel?: string;
  children: string;
  selected?: boolean;
  disabled?: boolean;
  grow?: number;
  w?: number;
  h?: number;
  className?: string;
  hint?: string; // a short explanation, shown by the screen's info line while the pointer is over the button (also when disabled)
}) => (
  <Button
    className={className}
    onPress={onPress}
    ariaLabel={ariaLabel}
    ariaPressed={ariaLabel ? selected : undefined}
    disabled={disabled}
    opacity={disabled ? 0.45 : undefined}
    grow={grow}
    shrink
    minW={w}
    self="stretch"
    h={h}
  >
    {(s) => {
      let state = "is-normal";
      if (s.down) {
        state = "is-pressed";
      } else if (s.hover || selected) {
        state = "is-hover";
      }
      // The corner width scales with the button's height (cqh = 1% of it), so a shrunk button keeps its proportions: --bw is set in plate.css.
      return (
        // The outer div is the size container the cqh units refer to; the button is as wide as its column (at least `w`).
        <div className="plate" data-hint={hint} data-toggle={selected !== undefined ? "" : undefined}>
          <div className={`plate__face ${state}${selected || s.hover ? " is-lit" : ""}`}>
            <Text className="plate__label">{children}</Text>
          </div>
        </div>
      );
    }}
  </Button>
);
