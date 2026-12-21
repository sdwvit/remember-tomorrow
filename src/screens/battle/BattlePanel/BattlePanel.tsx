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
const ROWS = ["QWERTY", "ASDFGH", "ZXCVBN"] as const;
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
  const [page, setPage] = useState<"main" | "group">("main"); // the command card: the main orders, or the group orders (formations, speed)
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
  type Cell = { label: string; run: () => void; disabled?: boolean; selected?: boolean } | null;
  const cmd = (label: string, c: BattleCommand, needsSel = true): Cell => ({
    label,
    run: () => send(c),
    disabled: needsSel && none,
  });
  const group = sel.length > 1;
  // 18 cells, row by row: Q W E R T Y / A S D F G H / Z X C V B N
  const cells: Cell[] =
    page === "group"
      ? [
          ...FORMATIONS.slice(0, 5).map(([f, label]) => cmd(label, { type: "formation", ships: sel, formation: f })),
          null,
          ...FORMATIONS.slice(5).map(([f, label]) => cmd(label, { type: "formation", ships: sel, formation: f })),
          null,
          null,
          null,
          null,
          cmd("Match speed", { type: "matchSpeed", ships: sel }),
          cmd("Normal speed", { type: "normalSpeed", ships: sel }),
          null,
          null,
          null,
          { label: "Back", run: () => setPage("main") },
        ]
      : [
          cmd("Hold", { type: "hold", ships: sel }),
          cmd("Wait", { type: "wait", ships: sel }),
          {
            label: "Escort", // fighters only (rt-w1)
            run: () => setArmed(armed === "escort" ? null : "escort"),
            selected: armed === "escort",
            disabled: !view.ships.some((x) => sel.includes(x.id) && x.hullClass === "fighter"),
          },
          cmd("To hangars", { type: "toHangars", ships: sel }),
          cmd("Launch fighters", { type: "launchFighters", ships: sel }, false),
          null,
          cmd("Act independently", { type: "autonomy", ships: sel, mode: "independent" }),
          cmd("Act on command", { type: "autonomy", ships: sel, mode: "on-command" }),
          cmd("Allow missiles", { type: "missiles", ships: sel, mode: "allow" }),
          cmd("Allow one missile", { type: "missiles", ships: sel, mode: "allow-one" }),
          cmd("Forbid missiles", { type: "missiles", ships: sel, mode: "forbid" }),
          null,
          cmd("Select all small", { type: "selectKind", kind: "fighters" }, false),
          cmd("Select all large", { type: "selectKind", kind: "large" }, false),
          { label: "Create group", run: () => setCreating(!creating), selected: creating, disabled: none },
          { label: "Group orders", run: () => setPage("group"), disabled: !group },
          null,
          null,
        ];
  return (
    <div className="battlepanel" data-testid="battle-panel">
      <div className="battlepanel__body">
        {/* the command card: three keyboard rows (QWERTY / ASDFGH / ZXCVBN), staggered like the keys; each cell shows its key */}
        <div className="battlepanel__card-grid">
          {ROWS.map((row, r) => (
            <div key={row} className="battlepanel__keyrow" style={{ "--row": r } as React.CSSProperties}>
              {[...row].map((k, i) => {
                const c = cells[r * 6 + i];
                return (
                  <button
                    key={k}
                    type="button"
                    className={`battlepanel__key${c?.selected ? " is-selected" : ""}`}
                    disabled={!c || c.disabled}
                    onClick={c?.run}
                    title={c ? t(c.label) : undefined}
                  >
                    <span className="battlepanel__keycap">{k}</span>
                    {c && <span className="battlepanel__keylabel">{t(c.label)}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="battlepanel__grid">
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
