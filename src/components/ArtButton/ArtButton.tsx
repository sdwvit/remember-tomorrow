import type { CSSProperties } from "react";
import { Button } from "../Button/Button";
import { Stack } from "../Stack/Stack";
import { Layer } from "../Layer/Layer";
import { Text } from "../Text/Text";
import { useGame, game, canPickSlot } from "../../app/state/store";
import { useT } from "../../i18n/i18n";
import "./ArtButton.css";
import { assetUrl } from "../../resources/assetUrl";

const photoState = (inert: boolean, active: boolean) => {
  if (inert) {
    return " is-inert";
  }
  return active ? " is-active" : "";
};
const slotCut = (n: number) => {
  if (n === 4) {
    return " slot--cut-br-100";
  }
  return n === 8 ? " slot--cut-bl-100" : "";
};
const slotState = (on: boolean, active: boolean) => {
  if (!on) {
    return " is-inert";
  }
  return active ? " is-active" : "";
};

// A race: its photo cropped to w x h, dim until hover or selected, an optional label on hover.
export const ArtButton = ({
  onPress,
  onContextMenu,
  selected,
  label,
  w,
  h,
  grow,
  of,
  disabled,
  inert,
  photo,
  flip,
  labelTop,
  className,
}: {
  onPress: () => void;
  onContextMenu?: React.MouseEventHandler<HTMLDivElement>;
  selected?: boolean;
  label?: string | null;
  w?: number;
  h?: number;
  grow?: number;
  disabled?: boolean;
  photo: string; // cropped to w x h, dim until hover or selected
  flip?: boolean; // mirror the photo horizontally
  labelTop?: boolean; // the name strip along the top edge instead of the bottom (for pictures with big cut bottom corners)
  inert?: boolean; // not playable: black and white, dim, no hover or press (same look as an inactive save slot)
  className?: string;
  of?: number; // the height of the container this button is a share of; the button then scales with it
}) => (
  <Button
    className={className}
    disabled={disabled || inert}
    onPress={onPress}
    onContextMenu={onContextMenu}
    w={w}
    grow={grow}
    shrink={of !== undefined}
    h={of ? `${((h ?? 100) / of) * 100}%` : undefined}
  >
    {(s) => (
      <Stack h={of ? "100%" : (h ?? 100)}>
        <Layer className="art__clip">
          <img
            src={photo}
            draggable={false}
            className={`art__photo${photoState(!!inert, selected || s.down || s.hover)}${flip ? " is-flip" : ""}`}
            style={{ "--w": `${w}px`, "--h": `${h}px` } as CSSProperties}
          />
        </Layer>
        {(s.hover || (selected && !inert)) && label && (
          <Layer justify={labelTop ? "flex-start" : "flex-end"}>
            <div className={`art__caption${selected && !inert ? " is-selected" : ""}`}>
              <Text className="art__caption-text">{label}</Text>
            </div>
          </Layer>
        )}
      </Stack>
    )}
  </Button>
);

// A save slot: concept art cropped to the slot box. Inert (dim, no hover, no date) until Load game is pressed.
export const SlotButton = ({ n, w, h }: { n: number; w: number; h: number }) => {
  const date = useGame((g) => g.slots[n - 1].date);
  const on = useGame((g) => canPickSlot(g, n));
  const t = useT();
  const saving = useGame((g) => g.slotsMode === "save" || g.slotsMode === "new"); // every slot shows its date or Empty
  return (
    <Button disabled={!on} onPress={() => game.pressSlot(n)} w={w} h={h}>
      {(s) => (
        <div
          data-slot={n}
          className={`slot${s.hover ? " is-hover" : ""}`}
          style={{ "--w": `${w}px`, "--h": `${h}px` } as CSSProperties}
        >
          <img
            src={assetUrl(`/ui/menu/slots/${n}.jpg`)}
            draggable={false}
            className={`slot__img art__clip${slotCut(n)}${slotState(on, s.down || s.hover)}`}
          />
          {on && (saving || (s.hover && date)) && (
            <div className="art__caption slot__date">
              <Text className="art__caption-text">{date ?? t("Empty")}</Text>
            </div>
          )}
        </div>
      )}
    </Button>
  );
};

const labelSide = (left?: string, right?: string): CSSProperties | undefined => {
  if (left) {
    return { left, transform: "none" };
  }
  return right ? { left: "auto", right, transform: "none" } : undefined;
};
const levelState = (inert: boolean, selected: boolean, hover: boolean) => {
  if (inert) {
    return " is-inert";
  }
  if (selected) {
    return " is-selected";
  }
  return hover ? " is-hover" : "";
};

// A difficulty: one picture (public/ui/menu/levels) with its label on it, in two lines: the first word, then the rest; indent sets each line in by that many characters. Inert (no scenario picked): grey and dim, no label.
// Enabled: full colour, grey label; hover: dark green label; selected: bright green label.
export const LevelButton = ({
  pic,
  label,
  indent = [0, 1],
  labelLeft,
  labelRight,
  w,
  h,
  of,
  selected,
  inert,
  disabled,
  onPress,
  onContextMenu,
}: {
  pic: string;
  label: string;
  indent?: [number, number];
  labelLeft?: string; // the label's gap to the left edge, instead of centred
  labelRight?: string; // the label's gap to the right edge, instead of centred
  w: number;
  h: number;
  of: number; // the height of the row this button is a share of
  selected?: boolean;
  inert?: boolean;
  disabled?: boolean;
  onPress: () => void;
  onContextMenu?: React.MouseEventHandler<HTMLDivElement>;
}) => (
  <Button
    disabled={disabled || inert}
    onPress={onPress}
    onContextMenu={onContextMenu}
    w={w}
    shrink
    h={`${(h / of) * 100}%`}
  >
    {(s) => (
      <div className={`level art__clip${levelState(!!inert, !!selected, s.hover || s.down)}`}>
        <img src={assetUrl(`/ui/menu/levels/${pic}.jpg`)} draggable={false} className="level__img" />
        {!inert && (
          <div
            className="level__label"
            style={labelSide(labelLeft, labelRight)}
          >
            <div style={{ paddingLeft: `${indent[0]}ch` }}>
              <Text className="level__line">{label.split(" ")[0]}</Text>
            </div>
            <div style={{ paddingLeft: `${indent[1]}ch` }}>
              <Text className="level__line">{label.split(" ").slice(1).join(" ")}</Text>
            </div>
          </div>
        )}
      </div>
    )}
  </Button>
);
