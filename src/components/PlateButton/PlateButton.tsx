import { Button } from "../../ui/Button";
import { Text } from "../../ui/Text";
import "../../app/plate.css";

// New art: the three plates of buttons-3states (normal grey, hover gold, pressed dark), nine-sliced (plate.css).
export const PlateButton = ({
  onPress,
  children,
  selected,
  disabled,
  grow,
  w,
  h = 52,
  className,
}: {
  onPress: () => void;
  children: string;
  selected?: boolean;
  disabled?: boolean;
  grow?: number;
  w?: number;
  h?: number;
  className?: string;
}) => (
  <Button
    className={className}
    onPress={onPress}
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
        <div className="plate" data-toggle={selected !== undefined ? "" : undefined}>
          <div className={`plate__face ${state}${selected || s.hover ? " is-lit" : ""}`}>
            <Text className="plate__label">{children}</Text>
          </div>
        </div>
      );
    }}
  </Button>
);
