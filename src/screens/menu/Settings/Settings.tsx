import { useEffect, useState, type CSSProperties } from "react";
import "./Settings.css";
import { Text } from "../../../components/Text/Text";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../i18n/i18n";
import { MapPreview } from "../../starmap/MapPreview/MapPreview";
import { BattlePreview } from "../../battle/BattlePreview/BattlePreview";
import { NOTIFICATIONS } from "../../../game/engine/ai/messages";
import { useGame, game, BG_COUNT, type Settings as S } from "../../../app/state/store";

// Every F10 setting of the game, same four categories and rows as modules/options/options.c.
type Opt = { v: number | boolean; label: string };
type Row =
  | { key: keyof S; label: string; kind: "toggle"; tip?: string }
  | { key: keyof S; label: string; kind: "choice"; opts: Opt[] }
  | {
      key: keyof S;
      label: string;
      kind: "slider";
      min: number;
      max: number;
      step: number;
      unit?: string;
    };

const onOff = (key: keyof S, label: string, tip?: string): Row => ({
  key,
  label,
  kind: "toggle",
  tip,
});
const bg: Opt[] = [
  { v: -1, label: "Off" },
  { v: 0, label: "Auto" },
  ...Array.from({ length: BG_COUNT }, (_, i) => ({
    v: i + 1,
    label: `${i + 1}`,
  })),
];

const CATS: { name: string; rows: Row[] }[] = [
  {
    name: "Display",
    rows: [onOff("fullscreen", "Full screen"), onOff("doubleSize", "Double size (2x)")],
  },
  {
    name: "Map",
    rows: [
      {
        key: "depthShade",
        label: "Depth shade",
        kind: "slider",
        min: 0,
        max: 100,
        step: 5,
        unit: "%",
      },
      { key: "background", label: "Background", kind: "choice", opts: bg },
      {
        key: "mapContrast",
        label: "Map contrast",
        kind: "choice",
        opts: [
          { v: 0, label: "Off" },
          { v: 1, label: "Medium" },
          { v: 2, label: "High" },
        ],
      },
    ],
  },
  {
    name: "Sound",
    rows: [
      {
        key: "musicPercent",
        label: "Music volume",
        kind: "slider",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
      },
      {
        key: "soundPercent",
        label: "Sound volume",
        kind: "slider",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
      },
    ],
  },
  {
    name: "Gameplay",
    rows: [
      {
        key: "language",
        label: "Language",
        kind: "choice",
        opts: [
          { v: "en" as never, label: "English" },
          { v: "uk" as never, label: "Українська" },
        ],
      },
      onOff("attitudeRecovery", "Attitude recovery"),
      onOff(
        "scientificExchange",
        "New Scientific exchange",
        "Replaces the original joint-research bonus. Each scientific agreement swaps up to a tenth of the smaller race's scientists between the partners (at least one), and a scientist working abroad counts double. Gives up to +10% research per agreement; when a race runs out of scientists, the oldest agreements are served first.",
      ),
      onOff(
        "separateColonyFleets",
        "Separate Colonist ships on creation",
        "Every newly built ship with colony modules starts its own fleet instead of joining a resting fleet of the same design, so each colony ship can be sent to its own planet.",
      ),
      onOff("followClock", "Follow clock in planet/tech screens"),
    ],
  },
  { name: "Notifications", rows: [] },
  {
    name: "Battle",
    rows: [
      {
        key: "battleSpeed",
        label: "Battle speed",
        kind: "choice",
        opts: [
          { v: 1, label: "x1" },
          { v: 2, label: "x2" },
          { v: 4, label: "x4" },
          { v: 8, label: "x8" },
          { v: 16, label: "x16" },
        ],
      },
      {
        key: "battleZoom",
        label: "Default zoom",
        kind: "slider",
        min: 50,
        max: 2000,
        step: 25,
        unit: "%",
      },
      onOff("battleStartPaused", "Start battles paused"),
      onOff("battleShowProjectiles", "Show projectiles"),
      onOff("battleShowOrders", "Show move orders"),
    ],
  },
];

// Native Settings of the star map: per message kind, pause the game when one is posted (default on). Every message is logged in the journal anyway. Only while a game runs.
const NOTIFICATION_LABELS: Record<string, string> = {
  research: "New research",
  fleetUpkeepShort: "Not enough resources to keep the fleet",
  fleetLost: "Fleet destroyed for lack of resources",
  buildingBuilt: "Building built",
  fleetBuilt: "Fleet built",
  fleetArrived: "Fleet reached its destination",
  raceDestroyed: "Race destroyed",
  planetCaptured: "Planet captured",
  war: "War declared",
  alliance: "Alliance made",
  battle: "Battle started",
};
const NotificationRows = () => {
  const t = useT();
  const inGame = useGame((g) => g.inGame);
  const notes = useGame((g) => g.notifications);
  const prefs = useGame((g) => g.settings.pauseOn);
  return (
    <>
      <div className="settings__hint">
        <Text size={14}>{t("Pause the game on this notification")}</Text>
      </div>
      {NOTIFICATIONS.map((n) => {
        const on = (inGame ? notes[n.kind] : prefs[n.kind]) ?? !inGame;
        return (
          <div className="settings__row" key={n.kind}>
            <div className="settings__label">
              <Text size={16}>{t(NOTIFICATION_LABELS[n.name])}</Text>
            </div>
            <div className="settings__controls">
              <div className="settings__toggle">
                <PlateButton grow={1} h={34} selected={on} onPress={() => game.setNotification(n.kind, !on)}>
                  {t(on ? "On" : "Off")}
                </PlateButton>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
};

const RowView = ({ row }: { row: Row }) => {
  const t = useT();
  const cur = useGame((g) => g.settings[row.key]);
  const set = (v: S[keyof S]) => game.setSetting(row.key, v as never);
  return (
    <div className="settings__row">
      <div className="settings__label" title={row.kind === "toggle" && row.tip ? t(row.tip) : undefined}>
        <Text size={16}>{t(row.label)}</Text>
      </div>
      <div className="settings__controls">
        {row.kind === "toggle" && (
          <div className="settings__toggle">
            <PlateButton grow={1} h={34} selected={!!cur} onPress={() => set(!cur)}>
              {t(cur ? "On" : "Off")}
            </PlateButton>
          </div>
        )}
        {row.kind === "choice" &&
          row.opts.map((o) => (
            <div
              key={String(o.v)}
              className="settings__choice"
              style={{ "--chars": t(o.label).length } as CSSProperties}
            >
              <PlateButton grow={1} h={34} selected={cur === o.v} onPress={() => set(o.v as never)}>
                {t(o.label)}
              </PlateButton>
            </div>
          ))}
        {row.kind === "slider" && (
          <>
            <input
              type="range"
              min={row.min}
              max={row.max}
              step={row.step}
              value={cur as number}
              onChange={(e) => set(Number(e.target.value) as never)}
              className="settings__slider"
            />
            <Text size={16}>{`${cur}${row.unit ?? ""}`}</Text>
          </>
        )}
      </div>
    </div>
  );
};

export const Settings = () => {
  const open = useGame((g) => g.settingsOpen);
  const [cat, setCat] = useState(0);
  const t = useT();
  useEffect(() => {
    if (!open) {
      return;
    }
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        game.closeOptions();
      }
    }; // capture: the screen underneath never sees this Esc
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [open]);
  const screen = useGame((g) => g.screen);
  const battleOpen = useGame((g) => g.battle !== null);
  if (!open) {
    return null;
  }
  const mapPreview = CATS[cat].name === "Map" && screen !== "starmap"; // on the real map the effect is already visible behind the dialog
  const battlePreview = CATS[cat].name === "Battle" && !battleOpen; // an open battle already shows the effect
  const preview = mapPreview || battlePreview;
  return (
    <div onClick={game.closeOptions} className={`settings${preview ? " settings--preview" : ""}`}>
      {mapPreview && <MapPreview />}
      {battlePreview && <BattlePreview />}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`settings__panel${screen === "menu" && !preview ? " settings__panel--solid" : ""}`}
      >
        <Text size={22} bold>
          {t("Settings")}
        </Text>
        <div className="settings__tabs">
          {CATS.map((c, i) => (
            <PlateButton key={c.name} grow={1} h={40} selected={cat === i} onPress={() => setCat(i)}>
              {t(c.name)}
            </PlateButton>
          ))}
        </div>
        <div className="settings__rows">
          {CATS[cat].name === "Notifications" ? (
            <NotificationRows />
          ) : (
            CATS[cat].rows.map((r) => <RowView key={r.key} row={r} />)
          )}
        </div>
        <div className="settings__footer">
          <PlateButton grow={1} h={40} onPress={game.closeOptions}>
            {t("Close")}
          </PlateButton>
        </div>
      </div>
    </div>
  );
};
