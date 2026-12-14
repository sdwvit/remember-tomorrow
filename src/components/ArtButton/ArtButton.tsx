import type { CSSProperties } from "react";
import { Button } from "../../ui/Button";
import { Stack } from "../../ui/Stack";
import { Layer } from "../../ui/Layer";
import { Image } from "../../ui/Image";
import { Text } from "../../ui/Text";
import { useGame, game, canPickSlot } from "../../app/store";
import { useT } from "../../lib/i18n";
import "../../app/art.css";
import { assetUrl } from "../../lib/assetUrl";

const M = assetUrl("/ui/menu/images/");
type BS = { hover: boolean; down: boolean };
const pick = (base: string, s: BS, active = false) => {
  let n = "00";
  if (active) {
    n = "03";
  } else if (s.down) {
    n = "02";
  } else if (s.hover) {
    n = "01";
  }
  return `${M}${base}${n}.png`;
};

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

// Races are named by their art; the pictures are M<NAME>00..03 (*A.png are hit masks, never drawn).
// One component for race, save slot and difficulty: a picture with four states, an optional label on hover.
export const ArtButton = ({
  art,
  onPress,
  onShiftPress,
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
  art: string;
  onPress: () => void;
  onShiftPress?: () => void; // Shift+click: runs instead of onPress
  selected?: boolean;
  label?: string | null;
  w?: number;
  h?: number;
  grow?: number;
  disabled?: boolean;
  photo?: string; // a single picture instead of the four-state art: cropped to w x h, dim until hover or selected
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
    onShiftPress={onShiftPress}
    w={w}
    grow={grow}
    shrink={of !== undefined}
    h={of ? `${((h ?? 100) / of) * 100}%` : undefined}
  >
    {(s) => (
      <Stack h={of ? "100%" : (h ?? 100)}>
        <Layer className="art__clip">
          {photo ? (
            <img
              src={photo}
              draggable={false}
              className={`art__photo${photoState(!!inert, selected || s.down || s.hover)}${flip ? " is-flip" : ""}`}
              style={{ "--w": `${w}px`, "--h": `${h}px` } as CSSProperties}
            />
          ) : (
            <Image
              src={pick(art, s, selected && !inert)}
              w={w}
              h={of ? "100%" : h}
              gray={inert}
              opacity={inert ? 0.35 : undefined}
            />
          )}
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
  const saving = useGame((g) => g.slotsMode === "save");
  return (
    <Button disabled={!on} onPress={() => game.pressSlot(n)} onShiftPress={() => game.uploadSlot(n)} w={w} h={h}>
      {(s) => (
        <div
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
