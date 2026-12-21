import { useEffect, useRef, useState } from "react";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { Text } from "../../../ui/Text";
import { useT } from "../../../lib/i18n";
import type { BattleCommand, BattleFormation, BattleView, ShipId } from "../../../engine/battle/types";
import { frameFor, ownSelected, type Armed } from "../battleField";
import { nativeWidthOf, spriteOf } from "../../../lib/hullSprites";
import type { BattleShip } from "../../../engine/battle/types";
import "./BattlePanel.css";

// The command panel Escape opens on the right (native battle HUD, 0046b3b0): one plain flat list (the layout is the user's to redesign): selection, orders, group orders, groups, fleet cards, then the scale buttons. Key help is data in battleKeys.ts.
// Selection tab = the native entries: selection, orders, group orders (formations, speed), groups 4..10, launch fighters. Orders act on the selected ships.
const GROUPS = [4, 5, 6, 7, 8, 9, 10] as const; // 1-3 are the speed keys, so groups start at 4
const FORMATIONS: [BattleFormation, string][] = [
  ["front", "Front"],
  ["scatter", "Scatter"],
  ["phalanx", "Phalanx"],
  ["hammer", "Hammer"],
  ["wedge", "Wedge"],
  ["reinforcedPhalanx", "Reinforced phalanx"],
  ["tripleHammer", "Triple hammer"],
];
// The card picture: the ship's own isometric sprite (finest zoom column), nose to the right-down like the native card; drawn once the sheet has loaded.
/** width: the frame's drawn width in canvas pixels (the battle report draws every hull at its field size); absent = the frame fits the canvas. */
export const Thumb = ({
  ship,
  className = "battlepanel__thumb",
  width,
  canvasW = 96,
  canvasH = 72,
}: {
  ship: BattleShip;
  className?: string;
  width?: number;
  canvasW?: number;
  canvasH?: number;
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let id = 0,
      tries = 0;
    const draw = () => {
      const c = ref.current,
        g = c?.getContext("2d"),
        // the sheet nearest the drawn size: native units per canvas pixel, the field's finest frames being 0.5 (hullSprites setFor)
        sp = spriteOf(ship, width ? nativeWidthOf(ship) / width : 0.5);
      if (!c || !g) {
        return;
      }
      if (!sp) {
        if (tries++ < 40) {
          id = window.setTimeout(draw, 250);
        }
        return;
      }
      const f = frameFor(Math.PI / 4, sp.frames),
        // with a width: a whole number of canvas pixels per frame pixel, unsmoothed (crisp, as the field at a whole S), the nearest to the width
        // asked for (the sheet is the nearest zoom, so the drawn size is close to it)
        k = width ? Math.max(1, Math.round(width / sp.w)) : Math.min(c.width / sp.w, c.height / sp.h);
      g.clearRect(0, 0, c.width, c.height);
      g.imageSmoothingEnabled = !width;
      g.drawImage(
        sp.img,
        (f % sp.cols) * sp.w,
        Math.floor(f / sp.cols) * sp.h,
        sp.w,
        sp.h,
        (c.width - sp.w * k) / 2,
        (c.height - sp.h * k) / 2,
        sp.w * k,
        sp.h * k,
      );
    };
    draw();
    return () => clearTimeout(id);
  }, [ship.bodyId, ship.race, ship.hullClass, width, canvasW, canvasH]);
  return <canvas ref={ref} width={canvasW} height={canvasH} className={className} />;
};

export const BattlePanel = ({
  view,
  send,
  armed,
  setArmed,
}: {
  view: BattleView;
  send: (c: BattleCommand) => void;
  armed: Armed;
  setArmed: (a: Armed) => void;
}) => {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const [fighter, setFighter] = useState<ShipId | null>(null); // deployment: the fighter waiting for a carrier card
  const sel = ownSelected(view), // orders go to the player's selected ships; a selection of enemy ships only shows them
    none = !sel.length,
    groups = view.groups ?? [],
    made = GROUPS.filter((n) => groups[n - 1]?.length);
  const btn = (label: string, onPress: () => void, opts: { selected?: boolean; disabled?: boolean } = {}) => (
    <PlateButton key={label} w={104} h={26} selected={opts.selected} disabled={opts.disabled} onPress={onPress}>
      {t(label)}
    </PlateButton>
  );
  const arm = (label: string, mode: Exclude<Armed, null>, needsSel = true) =>
    btn(label, () => setArmed(armed === mode ? null : mode), {
      selected: armed === mode,
      disabled: needsSel && none,
    });
  const act = (label: string, cmd: BattleCommand, needsSel = true) =>
    btn(label, () => send(cmd), { disabled: needsSel && none });
  const pickGroup = (n: number) => {
    if (creating) {
      send({ type: "createGroup", slot: n, ships: sel });
      setCreating(false);
    } else if (groups[n - 1]?.length) {
      send({ type: "selectGroup", slot: n });
    }
  };
  const mine = view.ships.filter((s) => s.side === "player" && s.action !== "destroyed");
  const cardClick = (id: ShipId, cls: string) => {
    if (view.deployment && fighter !== null && cls === "carrier") {
      send({ type: "assignHangar", fighter, carrier: id });
      setFighter(null);
      return;
    }
    if (view.deployment && cls === "fighter") {
      setFighter(id);
      return;
    }
    send({ type: "select", ships: [id] });
  };
  return (
    <div className="battlepanel" data-testid="battle-panel">
      <div className="battlepanel__body">
        <div className="battlepanel__grid">
          {btn("Deselect", () => send({ type: "select", ships: [] }), { disabled: !view.selected.length })}
          {act("Select all small", { type: "selectKind", kind: "fighters" }, false)}
          {act("Select all large", { type: "selectKind", kind: "large" }, false)}
          {act("Select all", { type: "selectKind", kind: "all" }, false)}
          {arm("Add to selection", "add", false)}
          <Text size={12} bold className="battlepanel__head">
            {t("Orders")}
          </Text>
          {arm("Move", "move")}
          {arm("Attack", "attack")}
          {act("To hangars", { type: "toHangars", ships: sel })}
          {btn("Escort", () => setArmed(armed === "escort" ? null : "escort"), {
            selected: armed === "escort",
            disabled: !view.ships.some((x) => sel.includes(x.id) && x.hullClass === "fighter"),
          })}{" "}
          {/* escort applies to fighters only (rt-w1) */}
          {act("Wait", { type: "wait", ships: sel })}
          {act("Hold", { type: "hold", ships: sel })}
          {act("Act independently", {
            type: "autonomy",
            ships: sel,
            mode: "independent",
          })}
          {act("Act on command", {
            type: "autonomy",
            ships: sel,
            mode: "on-command",
          })}
          {act("Allow missiles", {
            type: "missiles",
            ships: sel,
            mode: "allow",
          })}
          {act("Allow one missile", {
            type: "missiles",
            ships: sel,
            mode: "allow-one",
          })}
          {act("Forbid missiles", {
            type: "missiles",
            ships: sel,
            mode: "forbid",
          })}
          {act("Launch fighters", { type: "launchFighters", ships: sel }, false)}
          {sel.length > 1 && (
            <>
              <Text size={12} bold className="battlepanel__head">
                {t("Group orders")}
              </Text>
              {act("Match speed", { type: "matchSpeed", ships: sel })}
              {act("Normal speed", { type: "normalSpeed", ships: sel })}
              {FORMATIONS.map(([f, label]) => act(label, { type: "formation", ships: sel, formation: f }))}
            </>
          )}
          <Text size={12} bold className="battlepanel__head">
            {t("Groups")}
          </Text>
          {btn("Create group", () => setCreating(!creating), {
            selected: creating,
            disabled: none,
          })}
          {/* only the groups made so far; Create group shows every slot to pick one */}
          {(creating || made.length > 0) && (
            <div className="battlepanel__groups">
              {(creating ? GROUPS : made).map((n) => (
                <PlateButton
                  key={n}
                  grow={1}
                  h={26}
                  selected={!!groups[n - 1]?.length}
                  onPress={() => pickGroup(n)}
                >{`${n % 10}`}</PlateButton>
              ))}
            </div>
          )}
        </div>
        <ul className="battlepanel__cards">
          {mine.map((s) => (
            <li
              key={s.id}
              className={`battlepanel__card${sel.includes(s.id) || fighter === s.id ? " is-selected" : ""}`}
              onClick={() => cardClick(s.id, s.hullClass)}
            >
              <Thumb ship={s} />
              <div className="battlepanel__cardtext">
                <Text bold>
                  {s.name}
                  {s.docked ? ` (${t("In hangar")})` : ""}
                </Text>
                <Text size={12}>{`${t("Armor")}: ${Math.ceil(s.hp)} / ${s.maxHp}`}</Text>
                {/* Weapon names are shown as the engine gives them (native Russian names); no i18n lookup for equipment names exists yet, translation can come later. */}
                {s.weapons?.map((w) => (
                  <Text key={w.name} size={12}>{`${w.name} x${w.count}`}</Text>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
